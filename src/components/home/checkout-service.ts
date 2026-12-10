import AsyncStorage from '@react-native-async-storage/async-storage';

import type { DeliverySelection } from '@/components/home/delivery-flow';
import type { PurchaseLine } from '@/components/home/product-detail';
import { supabase } from '@/lib/supabase';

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
  const attempts = await readJson<PaymentAttempt[]>(ATTEMPTS_KEY, []);
  const outstanding = [...attempts].reverse().find((item) => item.checkoutId === input.checkoutId && item.method === input.method && item.status === 'pending');
  if (outstanding) return outstanding;
  await AsyncStorage.setItem(ATTEMPTS_KEY, JSON.stringify([...attempts, attempt]));
  return attempt;
}

export async function findCheckoutAttempt(checkoutId: string) {
  if (!CHECKOUT_TEST_MODE) return null;
  const attempts = await readJson<PaymentAttempt[]>(ATTEMPTS_KEY, []);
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
  const attempts = await readJson<PaymentAttempt[]>(ATTEMPTS_KEY, []);
  const attempt = attempts.find((item) => item.id === attemptId);
  if (!attempt) throw new Error('This test payment attempt could not be found.');
  return attempt;
}

export async function resolveTestPayment(attemptId: string, status: Extract<PaymentStatus, 'approved' | 'declined'>) {
  if (!CHECKOUT_TEST_MODE) throw new Error('Simulated outcomes are available only in development test mode.');
  const attempts = await readJson<PaymentAttempt[]>(ATTEMPTS_KEY, []);
  const next = attempts.map((item) => item.id === attemptId ? { ...item, status } : item);
  if (!next.some((item) => item.id === attemptId)) throw new Error('This test payment attempt could not be found.');
  await AsyncStorage.setItem(ATTEMPTS_KEY, JSON.stringify(next));
}

export async function createOrderOnce(input: Omit<CheckoutOrder, 'id' | 'createdAt' | 'paymentStatus'> & { paymentStatus?: CheckoutOrder['paymentStatus'] }) {
  if (!CHECKOUT_TEST_MODE) {
    const { data, error } = await supabase.functions.invoke<CheckoutOrder>('checkout-payments', {
      body: { action: 'create-order', ...input },
    });
    if (error) throw new Error(error.message || 'Your order could not be recorded. Please retry.');
    if (!data?.id) throw new Error('The order service returned no order confirmation.');
    return data;
  }

  const orders = await readJson<CheckoutOrder[]>(ORDERS_KEY, []);
  const existing = orders.find((order) => order.checkoutId === input.checkoutId);
  if (existing) return existing;
  const order: CheckoutOrder = {
    ...input,
    id: newId('TK'),
    paymentStatus: input.paymentStatus ?? (input.paymentMethod === 'cash' ? 'due_on_delivery' : 'test_approved'),
    createdAt: new Date().toISOString(),
  };
  await AsyncStorage.setItem(ORDERS_KEY, JSON.stringify([...orders, order]));
  return order;
}

