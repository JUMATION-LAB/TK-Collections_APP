import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PurchaseLine } from '@/components/home/product-detail';
import { catalog as bundledCatalog, type Product } from '@/data/catalog';
import { supabase } from '@/lib/supabase';

const cartKey = (ownerId: string) => `tk.cart.v1.${ownerId}`;
const migratedKey = (ownerId: string) => `tk.cart.remote-ready.v1.${ownerId}`;
let writeQueue: Promise<void> = Promise.resolve();

function normalizeCart(saved: unknown, catalog: Product[] = bundledCatalog): PurchaseLine[] {
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((line: { product?: { id?: string }; product_id?: string; color?: string; size?: string; quantity?: number }) => {
    const productId = line.product?.id ?? line.product_id;
    const product = catalog.find((item) => item.id === productId);
    if (!product || typeof line.color !== 'string' || typeof line.size !== 'string'
      || !product.variants.some((variant) => variant.color === line.color)
      || !Number.isInteger(line.quantity) || (line.quantity ?? 0) < 1) return [];
    return [{ product, color: line.color, size: line.size, quantity: line.quantity! }];
  });
}

async function readLocalCart(ownerId: string, catalog: Product[] = bundledCatalog) {
  const raw = await AsyncStorage.getItem(cartKey(ownerId));
  if (!raw) return [];
  try { return normalizeCart(JSON.parse(raw), catalog); } catch { return []; }
}

async function writeLocalCart(ownerId: string, cart: PurchaseLine[]) {
  await AsyncStorage.setItem(cartKey(ownerId), JSON.stringify(cart));
}

async function replaceRemoteCart(ownerId: string, cart: PurchaseLine[], previousCart: PurchaseLine[] = []) {
  const retained = new Set(cart.map((line) => `${line.product.id}\u0000${line.color}\u0000${line.size}`));
  if (cart.length) {
    const { error } = await supabase.from('shopper_cart_items').upsert(cart.map((line) => ({
      owner_id: ownerId,
      product_id: line.product.id,
      color: line.color,
      size: line.size,
      quantity: line.quantity,
      updated_at: new Date().toISOString(),
    })), { onConflict: 'owner_id,product_id,color,size' });
    if (error) throw error;
  }
  for (const line of previousCart) {
    if (retained.has(`${line.product.id}\u0000${line.color}\u0000${line.size}`)) continue;
    const { error } = await supabase.from('shopper_cart_items').update({ quantity: 0, updated_at: new Date().toISOString() }).eq('owner_id', ownerId).eq('product_id', line.product.id).eq('color', line.color).eq('size', line.size);
    if (error) throw error;
  }
  await AsyncStorage.setItem(migratedKey(ownerId), 'true');
}
 
export async function loadRemoteShopperCart(ownerId: string, catalog: Product[] = bundledCatalog): Promise<PurchaseLine[]> {
  const { data, error } = await supabase.from('shopper_cart_items').select('product_id,color,size,quantity').eq('owner_id', ownerId);
  if (error) throw error;
  const remoteRows = (data ?? []).filter((line) => line.quantity > 0);
  const remote = normalizeCart(remoteRows, catalog);
  if ((data ?? []).length) {
    await writeLocalCart(ownerId, remote);
    await AsyncStorage.setItem(migratedKey(ownerId), 'true');
    return remote;
  }

  // Import this device's pre-sync cart once, but do not resurrect a cart that was later emptied remotely.
  const alreadySynced = (await AsyncStorage.getItem(migratedKey(ownerId))) === 'true';
  if (!alreadySynced) {
    const local = await readLocalCart(ownerId, catalog);
    if (local.length) await replaceRemoteCart(ownerId, local);
    else await AsyncStorage.setItem(migratedKey(ownerId), 'true');
    return local;
  }
  await writeLocalCart(ownerId, []);
  return [];
}

export async function loadShopperCart(ownerId: string, catalog: Product[] = bundledCatalog): Promise<PurchaseLine[]> {
  try { return await loadRemoteShopperCart(ownerId, catalog); }
  catch { return readLocalCart(ownerId, catalog); }
}

export async function saveShopperCart(ownerId: string, cart: PurchaseLine[]) {
  const value = JSON.stringify(cart);
  writeQueue = writeQueue.catch(() => undefined).then(async () => {
    const previous = await readLocalCart(ownerId);
    await AsyncStorage.setItem(cartKey(ownerId), value);
    await replaceRemoteCart(ownerId, cart, previous);
  });
  await writeQueue;
}

export function subscribeToShopperCart(ownerId: string, onChange: () => void) {
  const channel = supabase.channel(`shopper-cart-${ownerId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shopper_cart_items', filter: `owner_id=eq.${ownerId}` }, onChange)
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}

export async function clearShopperCart(ownerId: string) {
  await writeQueue.catch(() => undefined);
  await Promise.all([AsyncStorage.removeItem(cartKey(ownerId)), AsyncStorage.removeItem(migratedKey(ownerId))]);
}
