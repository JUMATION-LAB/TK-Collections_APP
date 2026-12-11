import AsyncStorage from '@react-native-async-storage/async-storage';

import type { DeliverySelection } from '@/components/home/delivery-flow';
import type { PurchaseLine } from '@/components/home/product-detail';
import { supabase } from '@/lib/supabase';
import { createTestOrderNotification } from '@/components/home/notifications-service';
import { catalog, type Product } from '@/data/catalog';

export type PaymentMethod = 'cash' | 'card' | 'mobile_money';
export type PaymentStatus = 'pending' | 'approved' | 'declined';

export type CheckoutOrder = {
  id: string;
  checkoutId: string;
  paymentMethod: PaymentMethod;
  paymentStatus: 'due_on_delivery' | 'paid' | 'test_approved';
  paymentAttemptId: string | null;
  lines: PurchaseLine[];
  delivery: DeliverySelection;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  currency: 'UGX';
  createdAt: string;
  ownerId?: string;
};

export type PaymentAttempt = {
  id: string;
  checkoutId: string;
  method: Exclude<PaymentMethod, 'cash'>;
  status: PaymentStatus;
  maskedNumber?: string;
};

export const CHECKOUT_TEST_MODE = __DEV__;
const ORDERS_KEY = 'tk.checkout.test.orders.v1';
const ATTEMPTS_KEY = 'tk.checkout.test.attempts.v1';
const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
const scopedKey = (base: string, ownerId: string) => `${base}.${ownerId}`;

function hydrateOrder(order: CheckoutOrder): CheckoutOrder {
  return {
    ...order,
    lines: order.lines.map((line) => {
      const snapshot = line.product as Product;
      const localProduct = catalog.find((item) => item.id === snapshot.id);
      const product: Product = {
        ...(localProduct ?? snapshot),
        ...snapshot,
        image: localProduct?.image ?? (typeof snapshot.image === 'number' ? snapshot.image : 0),
        variants: localProduct?.variants ?? snapshot.variants.map((variant) => ({ ...variant, images: [] })),
      };
      return { ...line, product };
    }),
  };
}

async function currentOwnerId() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sign in to view or create account orders.');
  return data.user.id;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const value = await AsyncStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

export async function startPaymentAttempt(input: Omit<PaymentAttempt, 'id' | 'status'>) {
  if (!CHECKOUT_TEST_MODE) {
    const { data, error } = await supabase.functions.invoke<PaymentAttempt>('checkout-payments', {
      body: { action: 'start', ...input },
    });
    if (error) throw new Error(error.message || 'The payment provider could not start this payment.');
    if (!data?.id) throw new Error('The payment provider returned no payment attempt.');
    return data;
  }

  const attempt: PaymentAttempt = { ...input, id: newId('testpay'), status: 'pending' };
  const attemptsKey = scopedKey(ATTEMPTS_KEY, await currentOwnerId());
  const attempts = await readJson<PaymentAttempt[]>(attemptsKey, []);
  const outstanding = [...attempts].reverse().find((item) => item.checkoutId === input.checkoutId && item.method === input.method && item.status === 'pending');
  if (outstanding) return outstanding;
  await AsyncStorage.setItem(attemptsKey, JSON.stringify([...attempts, attempt]));
  return attempt;
}

export async function findCheckoutAttempt(checkoutId: string) {
  if (!CHECKOUT_TEST_MODE) return null;
  const attempts = await readJson<PaymentAttempt[]>(scopedKey(ATTEMPTS_KEY, await currentOwnerId()), []);
  return [...attempts].reverse().find((item) => item.checkoutId === checkoutId) ?? null;
}

export async function getPayerNumberPrefill() {
  const { data } = await supabase.auth.getUser();
  const metadata = data.user?.user_metadata as Record<string, unknown> | undefined;
  const candidate = data.user?.phone || (typeof metadata?.phone_number === 'string' ? metadata.phone_number : '');
  if (!candidate) return '';
  return candidate.replace(/^\+256/, '').replace(/^0/, '').replace(/\D/g, '').slice(-9);
}

export async function getPaymentAttempt(attemptId: string) {
  if (!CHECKOUT_TEST_MODE) {
    const { data, error } = await supabase.functions.invoke<PaymentAttempt>('checkout-payments', {
      body: { action: 'status', attemptId },
    });
    if (error) throw new Error(error.message || 'Payment status could not be checked.');
    if (!data) throw new Error('The payment provider returned no payment status.');
    return data;
  }
  const attemptsKey = scopedKey(ATTEMPTS_KEY, await currentOwnerId());
  const attempts = await readJson<PaymentAttempt[]>(attemptsKey, []);
  const attempt = attempts.find((item) => item.id === attemptId);
  if (!attempt) throw new Error('This test payment attempt could not be found.');
  return attempt;
}

export async function resolveTestPayment(attemptId: string, status: Extract<PaymentStatus, 'approved' | 'declined'>) {
  if (!CHECKOUT_TEST_MODE) throw new Error('Simulated outcomes are available only in development test mode.');
  const attemptsKey = scopedKey(ATTEMPTS_KEY, await currentOwnerId());
  const attempts = await readJson<PaymentAttempt[]>(attemptsKey, []);
  const next = attempts.map((item) => item.id === attemptId ? { ...item, status } : item);
  if (!next.some((item) => item.id === attemptId)) throw new Error('This test payment attempt could not be found.');
  await AsyncStorage.setItem(attemptsKey, JSON.stringify(next));
}

export async function getCurrentUserOrders() {
  const ownerId = await currentOwnerId();
  const { data, error } = await supabase.functions.invoke<{ orders: CheckoutOrder[] }>('checkout-payments', { body: { action: 'list-orders' } });
  if (error) throw new Error(error.message || 'Order history is not available right now.');
  const hostedOrders = (data?.orders ?? []).map(hydrateOrder);
  if (!CHECKOUT_TEST_MODE) return hostedOrders.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const localOrders = await readJson<CheckoutOrder[]>(scopedKey(ORDERS_KEY, ownerId), []);
  return [...hostedOrders, ...localOrders.filter((order) => !order.ownerId || order.ownerId === ownerId)]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function clearCurrentUserCheckoutData() {
  const ownerId = await currentOwnerId();
  await clearCheckoutDataForShopper(ownerId);
}

export async function clearCheckoutDataForShopper(ownerId: string) {
  await Promise.all([
    AsyncStorage.removeItem(scopedKey(ORDERS_KEY, ownerId)),
    AsyncStorage.removeItem(scopedKey(ATTEMPTS_KEY, ownerId)),
  ]);
}

export async function createOrderOnce(input: Omit<CheckoutOrder, 'id' | 'createdAt' | 'paymentStatus'> & { paymentStatus?: CheckoutOrder['paymentStatus'] }) {
  if (input.paymentMethod === 'cash' || !CHECKOUT_TEST_MODE) {
    if (input.paymentMethod !== 'cash') throw new Error('Only cash on delivery is connected to hosted orders so far.');
    const { data, error } = await supabase.functions.invoke<CheckoutOrder>('checkout-payments', {
      body: { action: 'create-order', ...input },
    });
    if (error) throw new Error(error.message || 'Your order could not be recorded. Please retry.');
    if (!data?.id) throw new Error('The order service returned no order confirmation.');
    return hydrateOrder(data);
  }

  const ownerId = await currentOwnerId();
  const ordersKey = scopedKey(ORDERS_KEY, ownerId);
  const orders = await readJson<CheckoutOrder[]>(ordersKey, []);
  const existing = orders.find((order) => order.checkoutId === input.checkoutId);
  if (existing) {
    void createTestOrderNotification(existing).catch((cause) => console.warn('Test-order notification was not recorded.', cause instanceof Error ? cause.message : 'Unknown error'));
    return existing;
  }
  const order: CheckoutOrder = {
    ...input,
    ownerId,
    id: newId('TK'),
    paymentStatus: input.paymentStatus ?? 'test_approved',
    createdAt: new Date().toISOString(),
  };
  await AsyncStorage.setItem(ordersKey, JSON.stringify([...orders, order]));
  void createTestOrderNotification(order).catch((cause) => console.warn('Test-order notification was not recorded.', cause instanceof Error ? cause.message : 'Unknown error'));
  return order;
}

