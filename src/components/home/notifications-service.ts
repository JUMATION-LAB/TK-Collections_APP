import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

export type ShopperNotification = {
  id: string;
  owner_id: string;
  event_key: string;
  event_type: string;
  title: string;
  message: string;
  order_id: string | null;
  created_at: string;
  read_at: string | null;
  deleted_at: string | null;
};

const PUSH_ENABLED_KEY = 'tk.notifications.push.enabled.v1';
const PUSH_TOKEN_KEY = 'tk.notifications.push.token.v1';

export async function getNotificationOwner() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('Sign in to view notifications.');
  return data.user;
}

export async function listNotifications() {
  const user = await getNotificationOwner();
  const { data, error } = await supabase.from('notifications').select('*').eq('owner_id', user.id).is('deleted_at', null).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ShopperNotification[];
}

export async function getUnreadNotificationCount() {
  const user = await getNotificationOwner();
  const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('owner_id', user.id).is('read_at', null).is('deleted_at', null);
  if (error) throw error;
  return count ?? 0;
}

export function subscribeToShopperNotifications(ownerId: string, onChange: () => void) {
  const channel = supabase.channel(`shopper-notifications-${ownerId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `owner_id=eq.${ownerId}` }, onChange)
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}

export async function createSignInNotification() {
  const user = await getNotificationOwner();
  const { data: sessionData } = await supabase.auth.getSession();
  const sessionExpiry = sessionData.session?.expires_at ?? Math.floor(Date.now() / 1000);
  const platform = Platform.OS === 'ios' ? 'iPhone' : Platform.OS === 'android' ? 'Android' : 'web';
  const { error } = await supabase.functions.invoke('record-notification-event', {
    body: {
      ownerId: user.id,
      eventKey: `sign-in:${user.id}:${sessionExpiry}`,
      eventType: 'sign_in',
      title: `You signed in on ${platform}`,
      message: 'Your TK-Collections account is ready to use.',
    },
  });
  if (error) throw error;
}

export async function createTestOrderNotification(order: {
  id: string;
  checkoutId: string;
  paymentMethod: string;
  paymentStatus: string;
  lines: { product: { name: string }; quantity: number }[];
}) {
  const user = await getNotificationOwner();
  const names = order.lines.map((line) => line.product.name);
  const summary = names.length > 1 ? `${names[0]} + ${names.length - 1} other ${names.length === 2 ? 'item' : 'items'}` : names[0] ?? 'Your items';
  const isCash = order.paymentMethod === 'cash';
  const { error } = await supabase.from('notifications').upsert({
    owner_id: user.id,
    event_key: `test-order:${order.checkoutId}`,
    event_type: 'test_order_confirmed',
    title: isCash ? `Order #${order.id} confirmed · TEST` : `Payment test approved for #${order.id}`,
    message: `${summary}. ${isCash ? 'Payment is due on delivery.' : 'This is a simulated development payment.'}`,
    order_id: order.id,
  }, { onConflict: 'owner_id,event_key', ignoreDuplicates: true });
  if (error) throw error;
}

export async function setNotificationRead(id: string, read: boolean) {
  const user = await getNotificationOwner();
  const { error } = await supabase.from('notifications').update({ read_at: read ? new Date().toISOString() : null }).eq('id', id).eq('owner_id', user.id).is('deleted_at', null);
  if (error) throw error;
}

export async function markAllNotificationsRead() {
  const user = await getNotificationOwner();
  const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('owner_id', user.id).is('read_at', null).is('deleted_at', null);
  if (error) throw error;
}

export async function softDeleteNotification(id: string) {
  const user = await getNotificationOwner();
  const { error } = await supabase.from('notifications').update({ deleted_at: new Date().toISOString() }).eq('id', id).eq('owner_id', user.id).is('deleted_at', null);
  if (error) throw error;
}

export async function undoDeleteNotification(id: string) {
  const user = await getNotificationOwner();
  const { error } = await supabase.from('notifications').update({ deleted_at: null }).eq('id', id).eq('owner_id', user.id);
  if (error) throw error;
}

export async function registerDeviceNotifications() {
  if (Platform.OS === 'web') {
    throw new Error('Device push alerts are available in the Android and iOS apps. The web inbox is separate.');
  }
  if (Platform.OS === 'android' && Constants.expoVersion) {
    throw new Error('Android push alerts need a TK-Collections development build. The notification inbox remains available in Expo Go.');
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('orders', {
      name: 'Orders and account updates',
      importance: AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200],
      lightColor: '#0067FF',
    });
  }
  let permissions = await Notifications.getPermissionsAsync();
  if (permissions.status !== 'granted') permissions = await Notifications.requestPermissionsAsync();
  if (permissions.status !== 'granted') return { enabled: false as const, reason: 'denied' as const };
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('Push notifications are not configured for this Expo project.');
  const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
  const user = await getNotificationOwner();
  const { error } = await supabase.from('device_push_tokens').upsert({
    owner_id: user.id,
    expo_push_token: tokenResult.data,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    updated_at: new Date().toISOString(),
  }, { onConflict: 'owner_id,expo_push_token' });
  if (error) throw error;
  await AsyncStorage.setItem(PUSH_ENABLED_KEY, 'true');
  await AsyncStorage.setItem(PUSH_TOKEN_KEY, tokenResult.data);
  return { enabled: true as const };
}

export async function getDeviceNotificationsEnabled() {
  return (await AsyncStorage.getItem(PUSH_ENABLED_KEY)) === 'true';
}

export async function detachDeviceNotifications(ownerId: string) {
  const [enabled, token] = await Promise.all([AsyncStorage.getItem(PUSH_ENABLED_KEY), AsyncStorage.getItem(PUSH_TOKEN_KEY)]);
  if (enabled === 'true' && token) {
    const { error } = await supabase.from('device_push_tokens').delete().eq('owner_id', ownerId).eq('expo_push_token', token);
    if (error) throw error;
  }
  await Promise.all([AsyncStorage.removeItem(PUSH_ENABLED_KEY), AsyncStorage.removeItem(PUSH_TOKEN_KEY)]);
}

export async function disableDeviceNotifications() {
  const user = await getNotificationOwner();
  await detachDeviceNotifications(user.id);
}

export async function removeShopperInboxCache() {
  // Inbox records are always fetched from the authenticated account; this key is reserved for derived UI state.
  await AsyncStorage.removeItem('tk.notifications.cache.v1');
}
