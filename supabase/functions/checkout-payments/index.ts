import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type DeliveryInput = {
  areaName?: string;
  isUnlisted?: boolean;
  coordinates?: { latitude?: number; longitude?: number } | null;
  addressLabel?: string;
  street?: string;
  recipientName?: string;
  recipientPhone?: string;
};

type OrderLineInput = {
  product?: { id?: string };
  color?: string;
  size?: string;
  quantity?: number;
};

type RequestBody = {
  action?: 'create-order' | 'list-orders';
  checkoutId?: string;
  paymentMethod?: string;
  paymentAttemptId?: string | null;
  lines?: OrderLineInput[];
  delivery?: DeliveryInput;
};

type ProductRow = {
  id: string;
  name: string;
  descriptor: string;
  category: string;
  collection: 'Men' | 'Women' | 'Unisex';
  price_ugx: number;
  sale_price_ugx: number | null;
  rating: number;
  reviews: number;
  variants: Array<{ color: string; swatch: string; stock: Record<string, number> }>;
};

type OrderRow = {
  order_number: string;
  checkout_id: string;
  payment_method: 'cash' | 'card' | 'mobile_money';
  payment_status: 'due_on_delivery' | 'paid' | 'test_approved';
  payment_attempt_id: string | null;
  lines: Array<{ product: Record<string, unknown>; color: string; size: string; quantity: number }>;
  delivery: Record<string, unknown>;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  total: number;
  currency: 'UGX';
  created_at: string;
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

function toClientOrder(row: OrderRow) {
  return {
    id: row.order_number,
    checkoutId: row.checkout_id,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentAttemptId: row.payment_attempt_id,
    lines: row.lines,
    delivery: row.delivery,
    subtotal: row.subtotal,
    discount: row.discount,
    deliveryFee: row.delivery_fee,
    total: row.total,
    currency: row.currency,
    createdAt: row.created_at,
  };
}

function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function validateDelivery(value: DeliveryInput | undefined) {
  const coordinates = value?.coordinates;
  if (!value || value.isUnlisted || !coordinates
    || !Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude)
    || coordinates.latitude! < -90 || coordinates.latitude! > 90
    || coordinates.longitude! < -180 || coordinates.longitude! > 180) {
    throw new Error('Choose a confirmed delivery location before placing this order.');
  }
  const addressLabel = value.addressLabel?.trim();
  if (!addressLabel || addressLabel.length > 300) throw new Error('A readable confirmed delivery address is required.');
  if ((value.street?.length ?? 0) > 300 || (value.areaName?.length ?? 0) > 200) throw new Error('Delivery address details are too long.');
  if ((value.recipientName?.length ?? 0) > 120 || (value.recipientPhone?.length ?? 0) > 32) throw new Error('Recipient details are too long.');
  return {
    areaName: value.areaName?.trim() ?? '',
    isUnlisted: false,
    coordinates: { latitude: coordinates.latitude!, longitude: coordinates.longitude! },
    addressLabel,
    street: value.street?.trim() ?? '',
    recipientName: value.recipientName?.trim() ?? '',
    recipientPhone: value.recipientPhone?.trim() ?? '',
  };
}

function itemSummary(lines: OrderRow['lines']) {
  const names = [...new Set(lines.map((line) => String(line.product.name)))];
  const first = names[0] ?? 'Your items';
  const otherItems = lines.length - 1;
  return otherItems > 0 ? `${first} + ${otherItems} other ${otherItems === 1 ? 'item' : 'items'}` : first;
}

async function recordSavedOrderNotification(
  supabaseUrl: string,
  serviceKey: string,
  ownerId: string,
  order: OrderRow,
) {
  const response = await fetch(`${supabaseUrl}/functions/v1/record-notification-event`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ownerId,
      eventKey: `order-confirmed:${order.order_number}`,
      eventType: 'order_confirmed',
      title: `Order #${order.order_number} confirmed`,
      message: `${itemSummary(order.lines)}. Payment is due on delivery.`,
      orderId: order.order_number,
    }),
  });
  if (!response.ok) throw new Error('The order was saved, but its inbox update could not be confirmed. Retry to finish safely.');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  const projectUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!projectUrl || !anonKey || !serviceKey) return json({ error: 'The order service is not configured.' }, 503);

  let body: RequestBody;
  try { body = await request.json(); } catch { return json({ error: 'A JSON request body is required.' }, 400); }
  const accessToken = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return json({ error: 'Sign in before accessing orders.' }, 401);

  const shopper = createClient( projectUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  
  const { data: authData, error: authError } = await shopper.auth.getUser(accessToken);
  if (authError || !authData.user) return json({ error: 'Your session has expired. Sign in again.' }, 401);

  const admin = createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  if (body.action === 'list-orders') {
    const { data, error } = await admin.from('commerce_orders').select('*').eq('owner_id', authData.user.id).order('created_at', { ascending: false });
    if (error) return json({ error: 'Order history could not be loaded.' }, 500);
    return json({ orders: (data as OrderRow[]).map(toClientOrder) });
  }
  if (body.action !== 'create-order') return json({ error: 'Unsupported order action.' }, 400);

  const checkoutId = body.checkoutId?.trim();
  if (!checkoutId || checkoutId.length > 128) return json({ error: 'A valid checkout id is required.' }, 400);
  if (body.paymentMethod !== 'cash') return json({ error: 'Only cash on delivery is connected to hosted orders so far.' }, 422);

  const { data: priorOrder, error: priorError } = await admin.from('commerce_orders').select('*')
    .eq('owner_id', authData.user.id).eq('checkout_id', checkoutId).maybeSingle();
  if (priorError) return json({ error: 'The existing checkout could not be checked safely.' }, 500);
  if (priorOrder) {
    try {
      await recordSavedOrderNotification(projectUrl, serviceKey, authData.user.id, priorOrder as OrderRow);
      return json(toClientOrder(priorOrder as OrderRow));
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'The saved order notification could not be confirmed.' }, 503);
    }
  }

  const rawLines = body.lines;
  if (!Array.isArray(rawLines) || rawLines.length === 0 || rawLines.length > 40) return json({ error: 'Add at least one item to the cart.' }, 400);
  const productIds = [...new Set(rawLines.map((line) => line.product?.id).filter((id): id is string => typeof id === 'string'))];
  if (productIds.length === 0 || productIds.length !== new Set(rawLines.map((line) => line.product?.id)).size) return json({ error: 'The cart contains an invalid product.' }, 400);

  const { data: products, error: productsError } = await admin.from('commerce_products').select('*').in('id', productIds).eq('active', true);
  if (productsError) return json({ error: 'The product list could not be verified.' }, 503);
  const productById = new Map((products as ProductRow[]).map((product) => [product.id, product]));
  const orderLines: OrderRow['lines'] = [];
  let subtotal = 0;
  let discount = 0;

  for (const input of rawLines) {
    const productId = input.product?.id;
    const color = input.color?.trim();
    const size = input.size?.trim();
    const quantity = input.quantity;
    if (!productId || !color || !size || !Number.isInteger(quantity) || quantity! < 1 || quantity! > 99) {
      return json({ error: 'A cart item has an invalid color, size, or quantity.' }, 400);
    }
    const product = productById.get(productId);
    const variant = product?.variants.find((item) => item.color === color);
    const stock = variant?.stock[size] ?? 0;
    if (!product || !variant || stock < quantity!) return json({ error: `The selected ${color} / ${size} option is no longer available in the requested quantity.` }, 409);

    const unitPrice = product.price_ugx;
    const salePrice = product.sale_price_ugx ?? unitPrice;
    subtotal += unitPrice * quantity!;
    discount += (unitPrice - salePrice) * quantity!;
    orderLines.push({
      product: {
        id: product.id,
        name: product.name,
        descriptor: product.descriptor,
        category: product.category,
        collection: product.collection,
        price: unitPrice,
        salePrice: product.sale_price_ugx,
        rating: Number(product.rating),
        reviews: product.reviews,
        variants: product.variants,
      },
      color,
      size,
      quantity: quantity!,
    });
  }

  let delivery: ReturnType<typeof validateDelivery>;
  try { delivery = validateDelivery(body.delivery); } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Confirm a delivery address.' }, 400);
  }
  const { data: pricing, error: pricingError } = await admin.from('delivery_pricing_config').select('*').eq('id', 1).single();
  if (pricingError || !pricing) return json({ error: 'Delivery pricing is not configured. Contact TK-Collections before ordering.' }, 503);
  const distance = distanceMeters(delivery.coordinates, { latitude: pricing.origin_latitude, longitude: pricing.origin_longitude });
  const feeBand = (pricing.fee_bands as Array<{ throughMeters: number; feeUgx: number }>).find((band) => distance <= band.throughMeters + 1e-6);
  if (!feeBand) return json({ error: 'Delivery fee: Quote required. Contact TK-Collections to confirm the delivery price.' }, 422);
  const total = subtotal - discount + feeBand.feeUgx;

  const insertValues = {
    owner_id: authData.user.id,
    checkout_id: checkoutId,
    order_status: 'confirmed',
    payment_method: 'cash',
    payment_status: 'due_on_delivery',
    payment_attempt_id: null,
    lines: orderLines,
    delivery,
    subtotal,
    discount,
    delivery_fee: feeBand.feeUgx,
    total,
    currency: 'UGX',
  };
  let { data: savedOrder, error: insertError } = await admin.from('commerce_orders').insert(insertValues).select('*').single();
  if (insertError?.code === '23505') {
    const result = await admin.from('commerce_orders').select('*').eq('owner_id', authData.user.id).eq('checkout_id', checkoutId).single();
    savedOrder = result.data;
    insertError = result.error;
  }
  if (insertError || !savedOrder) return json({ error: 'Your order could not be recorded. Please retry.' }, 500);

  try {
    await recordSavedOrderNotification(projectUrl, serviceKey, authData.user.id, savedOrder as OrderRow);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'The order was saved, but its inbox update could not be confirmed. Retry safely.' }, 503);
  }
  return json(toClientOrder(savedOrder as OrderRow));
});
