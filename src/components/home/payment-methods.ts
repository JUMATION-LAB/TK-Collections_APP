import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PaymentMethod } from '@/components/home/checkout-service';
import { supabase } from '@/lib/supabase';

export type SavedPaymentCard = {
  id: string;
  brand: 'Visa' | 'Mastercard' | 'American Express' | 'Discover' | 'Card';
  last4: string;
  reference: string;
  cardholder: string;
  testMode: boolean;
};

export type PaymentPreferences = {
  cards: SavedPaymentCard[];
  defaultCardId: string | null;
  preferredMethod: PaymentMethod;
};

const KEY_PREFIX = 'tk.payment-preferences.v1';
const empty: PaymentPreferences = { cards: [], defaultCardId: null, preferredMethod: 'cash' };

export async function getCurrentShopperId() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sign in to access your account details.');
  return data.user.id;
}

const storageKey = (shopperId: string) => `${KEY_PREFIX}.${shopperId}`;

export async function getPaymentPreferences(): Promise<PaymentPreferences> {
  const key = storageKey(await getCurrentShopperId());
  try {
    const stored = await AsyncStorage.getItem(key);
    if (!stored) return empty;
    const value = JSON.parse(stored) as Partial<PaymentPreferences>;
    return {
      cards: Array.isArray(value.cards) ? value.cards : [],
      defaultCardId: value.defaultCardId ?? null,
      preferredMethod: value.preferredMethod === 'card' || value.preferredMethod === 'mobile_money' ? value.preferredMethod : 'cash',
    };
  } catch {
    return empty;
  }
}

async function savePaymentPreferences(value: PaymentPreferences) {
  await AsyncStorage.setItem(storageKey(await getCurrentShopperId()), JSON.stringify(value));
}

export async function saveTestCard(card: Omit<SavedPaymentCard, 'testMode'>) {
  const current = await getPaymentPreferences();
  const nextCard: SavedPaymentCard = { ...card, testMode: __DEV__ };
  const cards = [...current.cards.filter((item) => item.id !== card.id), nextCard];
  await savePaymentPreferences({ ...current, cards, defaultCardId: nextCard.id, preferredMethod: 'card' });
  return nextCard;
}

export async function removeSavedCard(cardId: string) {
  const current = await getPaymentPreferences();
  const cards = current.cards.filter((card) => card.id !== cardId);
  const defaultCardId = current.defaultCardId === cardId ? cards[0]?.id ?? null : current.defaultCardId;
  const preferredMethod = cards.length ? current.preferredMethod : current.preferredMethod === 'card' ? 'cash' : current.preferredMethod;
  await savePaymentPreferences({ ...current, cards, defaultCardId, preferredMethod });
}

export async function setDefaultPaymentMethod(method: PaymentMethod, cardId?: string | null) {
  const current = await getPaymentPreferences();
  if (method === 'card' && !current.cards.length) throw new Error('Add a card before setting it as your checkout default.');
  await savePaymentPreferences({
    ...current,
    preferredMethod: method,
    defaultCardId: method === 'card' ? cardId ?? current.defaultCardId ?? current.cards[0]?.id ?? null : current.defaultCardId,
  });
}

export async function clearCurrentUserPaymentData() {
  const userId = await getCurrentShopperId();
  await clearPaymentDataForShopper(userId);
}

export async function clearPaymentDataForShopper(userId: string) {
  await AsyncStorage.removeItem(storageKey(userId));
}
