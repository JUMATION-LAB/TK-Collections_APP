import Ionicons from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardEntryForm } from '@/components/home/card-entry-form';
import { CHECKOUT_TEST_MODE, clearCheckoutDataForShopper, getCurrentUserOrders } from '@/components/home/checkout-service';
import type { CheckoutOrder, PaymentMethod } from '@/components/home/checkout-service';
import { OrderDetailsScreen } from '@/components/home/checkout-flow';
import { clearShopperCart } from '@/components/home/cart-storage';
import { clearPaymentDataForShopper, getCurrentShopperId, getPaymentPreferences, removeSavedCard, setDefaultPaymentMethod } from '@/components/home/payment-methods';
import type { PaymentPreferences, SavedPaymentCard } from '@/components/home/payment-methods';
import { signInWithGoogle } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { disableDeviceNotifications, getDeviceNotificationsEnabled, registerDeviceNotifications } from '@/components/home/notifications-service';

type Layout = 'Grid' | 'Single column';
type ProfileRoute = 'profile' | 'orders' | 'account' | 'edit' | 'payments' | 'add-card' | 'settings' | 'delete' | 'order-details';
type EditField = 'username' | 'email' | 'password' | 'phone';
type Shopper = NonNullable<Awaited<ReturnType<typeof supabase.auth.getUser>>['data']['user']>;

const currencyUGX = (amount: number) => `UGX ${Math.round(amount).toLocaleString('en-UG')}`;
const initialsFor = (value: string) => value.trim().split(/[\s._@-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'TK';
const dateFor = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat('en-UG', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
};
const lineImage = (order: CheckoutOrder) => {
  const line = order.lines[0];
  return line?.product.variants.find((variant) => variant.color === line.color)?.images[0] ?? line?.product.image;
};
const orderPaymentLabel = (order: CheckoutOrder) => order.paymentStatus === 'due_on_delivery'
  ? 'Order confirmed · Pay on delivery'
  : order.paymentStatus === 'test_approved'
    ? 'Order confirmed · Test payment'
    : 'Order confirmed · Paid';
const paymentMethodLabel = (method: PaymentMethod) => method === 'cash' ? 'Cash on delivery' : method === 'mobile_money' ? 'Mobile money' : 'Card';
const profileCacheKey = (ownerId: string) => `tk.profile.user.v1.${ownerId}`;
const ordersCacheKey = (ownerId: string) => `tk.profile.orders.v1.${ownerId}`;

export async function clearShopperProfileCache(ownerId: string) {
  await Promise.all([AsyncStorage.removeItem(profileCacheKey(ownerId)), AsyncStorage.removeItem(ordersCacheKey(ownerId))]);
}

export function ProfileScreen({ layout, onChangeLayout, onBrowseHome, onSignOut, onSubpageChange, openAccountOnMount = false, onAccountOpenHandled }: {
  layout: Layout;
  onChangeLayout: (layout: Layout) => void;
  onBrowseHome: () => void;
  onSignOut: (localOnly?: boolean) => Promise<void>;
  onSubpageChange?: (isSubpage: boolean) => void;
  openAccountOnMount?: boolean;
  onAccountOpenHandled?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [route, setRoute] = useState<ProfileRoute>(openAccountOnMount ? 'account' : 'profile');
  const [user, setUser] = useState<Shopper | null>(null);
  const [orders, setOrders] = useState<CheckoutOrder[]>([]);
  const [ordersError, setOrdersError] = useState('');
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [hasCachedOrders, setHasCachedOrders] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<CheckoutOrder | null>(null);
  const [field, setField] = useState<EditField>('username');
  const [fieldValue, setFieldValue] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [accountPhone, setAccountPhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletePhrase, setDeletePhrase] = useState('');
  const [payments, setPayments] = useState<PaymentPreferences>({ cards: [], defaultCardId: null, preferredMethod: 'cash' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deviceNotificationsEnabled, setDeviceNotificationsEnabled] = useState(false);
  const ordersCacheHydrated = useRef(false);

  const loadUser = useCallback(async () => {
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!data.user) throw new Error('Your session has ended. Sign in to view your profile.');
    setUser(data.user);
    const metadata = data.user.user_metadata as Record<string, unknown>;
    setAccountPhone(typeof metadata.contact_phone === 'string' ? metadata.contact_phone : '');
    void AsyncStorage.setItem(profileCacheKey(data.user.id), JSON.stringify(data.user)).catch(() => undefined);
    return data.user;
  }, []);

  const loadOrders = useCallback(async () => {
    if (!ordersCacheHydrated.current) {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const sessionUser = session?.user;
        if (sessionUser) {
          const cached = await AsyncStorage.getItem(ordersCacheKey(sessionUser.id));
          if (cached !== null) {
            const parsed = JSON.parse(cached) as CheckoutOrder[];
            setOrders(Array.isArray(parsed) ? parsed : []);
            setHasCachedOrders(true);
            setOrdersLoading(false);
          } else setOrdersLoading(true);
        }
      } catch { setOrdersLoading(true); }
      ordersCacheHydrated.current = true;
    }
    setOrdersError('');
    try {
      const next = await getCurrentUserOrders();
      setOrders(next);
      setHasCachedOrders(true);
      const { data: { session } } = await supabase.auth.getSession();
      const sessionUser = session?.user;
      if (sessionUser) await AsyncStorage.setItem(ordersCacheKey(sessionUser.id), JSON.stringify(next));
    } catch (cause) {
      setOrdersError(cause instanceof Error ? cause.message : 'Order history could not be loaded.');
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const loadPayments = useCallback(async () => {
    try { setPayments(await getPaymentPreferences()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Payment methods could not be loaded.'); }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void supabase.auth.getSession().then(async ({ data }) => {
        const ownerId = data.session?.user.id;
        if (!ownerId) return;
        const cached = await AsyncStorage.getItem(profileCacheKey(ownerId));
        if (!cached) return;
        const cachedUser = JSON.parse(cached) as Shopper;
        setUser(cachedUser);
        const metadata = cachedUser.user_metadata as Record<string, unknown>;
        setAccountPhone(typeof metadata.contact_phone === 'string' ? metadata.contact_phone : '');
      }).catch(() => undefined);
      void loadUser().catch((cause) => setError(cause instanceof Error ? cause.message : 'Your profile could not be loaded.'));
      void loadOrders();
      void loadPayments();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadOrders, loadPayments, loadUser]);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (!active || !user) return;
      channel = supabase.channel(`profile-orders-${user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'commerce_orders', filter: `owner_id=eq.${user.id}` }, () => { void loadOrders(); })
        .subscribe();
    }).catch(() => undefined);
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, [loadOrders]);

  useEffect(() => { void getDeviceNotificationsEnabled().then(setDeviceNotificationsEnabled).catch(() => undefined); }, []);

  useEffect(() => {
    if (!openAccountOnMount) return;
    const timer = setTimeout(() => onAccountOpenHandled?.(), 0);
    return () => clearTimeout(timer);
  }, [onAccountOpenHandled, openAccountOnMount]);

  const enableDeviceNotifications = async () => {
    setError('');
    setMessage('');
    try {
      const result = await registerDeviceNotifications();
      setDeviceNotificationsEnabled(result.enabled);
      setMessage(result.enabled ? 'Device notifications are on.' : 'Permission was denied. The inbox will still work. You can enable alerts in system settings.');
      return result.enabled;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Device notifications could not be enabled.');
      return false;
    }
  };

  const disableDevicePush = async () => {
    setError('');
    setMessage('');
    try {
      await disableDeviceNotifications();
      setDeviceNotificationsEnabled(false);
      setMessage('Device notifications are off for this phone.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Device notifications could not be turned off.');
    }
  };

  const username = useMemo(() => {
    const metadata = user?.user_metadata as Record<string, unknown> | undefined;
    const saved = metadata?.username ?? metadata?.full_name ?? metadata?.name;
    return typeof saved === 'string' && saved.trim() ? saved.trim() : user?.email?.split('@')[0] ?? 'Shopper';
  }, [user]);
  const userEmail = user?.email ?? '';
  const emailVerified = !!user?.email_confirmed_at;
  const providers = useMemo(() => {
    const metadata = user?.app_metadata as Record<string, unknown> | undefined;
    const identities = user?.identities?.map((identity) => identity.provider) ?? [];
    const listed = Array.isArray(metadata?.providers) ? metadata.providers.filter((item): item is string => typeof item === 'string') : [];
    return new Set([...identities, ...listed, typeof metadata?.provider === 'string' ? metadata.provider : '']);
  }, [user]);
  const hasPassword = providers.has('email') || providers.has('password');

  const openEditor = (next: EditField) => {
    setField(next);
    setError('');
    setMessage('');
    if (next === 'username') setFieldValue(username);
    if (next === 'email') setFieldValue(userEmail);
    if (next === 'phone') setFieldValue(accountPhone.replace(/^\+256/, '').replace(/^0/, ''));
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setRoute('edit');
  };

  const saveAccountField = async () => {
    if (!user) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (field === 'username') {
        const value = fieldValue.trim();
        if (value.length < 2) throw new Error('Enter a username with at least 2 characters.');
        const { data, error: saveError } = await supabase.auth.updateUser({ data: { username: value } });
        if (saveError) throw saveError;
        if (data.user) { setUser(data.user); void AsyncStorage.setItem(profileCacheKey(data.user.id), JSON.stringify(data.user)).catch(() => undefined); }
      } else if (field === 'email') {
        const value = fieldValue.trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(value)) throw new Error('Enter a valid email address.');
        if (value === userEmail.toLowerCase()) { setRoute('account'); return; }
        const { error: saveError } = await supabase.auth.updateUser({ email: value });
        if (saveError) throw saveError;
        setPendingEmail(value);
        setMessage(`Check ${value} for the verification link. Your current verified email stays active until you confirm.`);
        setRoute('account');
        return;
      } else if (field === 'phone') {
        const digits = fieldValue.replace(/\D/g, '').replace(/^0/, '');
        if (digits.length !== 9) throw new Error('Enter 9 digits after the +256 country code.');
        const formatted = `+256${digits}`;
        const { data, error: saveError } = await supabase.auth.updateUser({ data: { contact_phone: formatted } });
        if (saveError) throw saveError;
        if (data.user) { setUser(data.user); void AsyncStorage.setItem(profileCacheKey(data.user.id), JSON.stringify(data.user)).catch(() => undefined); }
        setAccountPhone(formatted);
      } else {
        if (newPassword.length < 8) throw new Error('Use a password with at least 8 characters.');
        if (newPassword !== confirmPassword) throw new Error('The new passwords do not match.');
        const { data, error: saveError } = await supabase.auth.updateUser({ current_password: currentPassword, password: newPassword });
        if (saveError) throw saveError;
        if (data.user) { setUser(data.user); void AsyncStorage.setItem(profileCacheKey(data.user.id), JSON.stringify(data.user)).catch(() => undefined); }
      }
      setMessage('Saved successfully.');
      setRoute('account');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your changes could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const updatePaymentDefault = async (method: PaymentMethod, cardId?: string | null) => {
    setError('');
    try {
      await setDefaultPaymentMethod(method, cardId);
      await loadPayments();
      setMessage(`${paymentMethodLabel(method)} is now your checkout preference.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The checkout preference could not be saved.');
    }
  };

  const deleteAccount = async () => {
    if (deletePhrase !== 'DELETE') { setError('Type DELETE to confirm account removal.'); return; }
    if (!user) return;
    setBusy(true);
    setError('');
    try {
      const shopperId = await getCurrentShopperId();
      if (hasPassword) {
        if (!deletePassword) throw new Error('Enter your current password to confirm this request.');
        const { error: reauthError } = await supabase.auth.signInWithPassword({ email: userEmail, password: deletePassword });
        if (reauthError) throw new Error('Password verification failed. Check it and try again.');
      } else {
        const result = await signInWithGoogle({ recordSignIn: false });
        if (result.cancelled) throw new Error('Google confirmation was cancelled. Your account was not changed.');
      }
      const { error: deleteError } = await supabase.functions.invoke('delete-account', { body: { confirmation: 'DELETE' } });
      if (deleteError) throw new Error(deleteError.message || 'Account deletion could not be completed.');
      await Promise.all([clearCheckoutDataForShopper(shopperId), clearPaymentDataForShopper(shopperId), clearShopperCart(shopperId), clearShopperProfileCache(shopperId)]);
      setMessage('Your account and this device’s account data were deleted.');
      await onSignOut(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The account could not be deleted. No changes were confirmed.');
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    setError('');
    try { await onSignOut(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'You could not be signed out. Try again.'); }
    finally { setBusy(false); }
  };
  const confirmSignOut = () => Alert.alert('Sign out?', 'Your cart will be saved to this account.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Sign out', style: 'destructive', onPress: () => { void signOut(); } },
  ], { cancelable: true });

  const pageTitle = route === 'orders' ? 'My orders' : route === 'account' ? 'Account' : route === 'edit' ? field === 'password' ? 'Change password' : field === 'phone' ? 'Phone number' : field === 'email' ? 'Email address' : 'Username' : route === 'payments' ? 'Payments' : route === 'add-card' ? 'Add new card' : route === 'settings' ? 'App settings' : route === 'delete' ? 'Delete account and data' : 'Profile';
  const beginCardAdd = () => { setError(''); setMessage(''); setRoute('add-card'); };
  const goBack = useCallback(() => {
    setError('');
    setMessage('');
    if (route === 'order-details') setRoute('orders');
    else if (route === 'edit' || route === 'delete') setRoute('account');
    else if (route === 'add-card') setRoute('payments');
    else setRoute('profile');
  }, [route]);

  useEffect(() => {
    onSubpageChange?.(route !== 'profile');
    return () => onSubpageChange?.(false);
  }, [onSubpageChange, route]);

  useEffect(() => {
    if (route === 'profile') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { goBack(); return true; });
    return () => subscription.remove();
  }, [goBack, route]);

  if (route === 'order-details' && selectedOrder) return <OrderDetailsScreen order={selectedOrder} onBack={() => setRoute('orders')} />;

  return <SafeAreaView style={styles.safe} edges={['top']}>
    {route !== 'profile' && <View style={styles.pageHeader}><Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={styles.backButton}><Ionicons name="arrow-back" size={22} color="#171717" /></Pressable><Text style={styles.pageTitle}>{pageTitle}</Text><View style={styles.backButton} /></View>}
    {route === 'profile' ? <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.profileScroll, { paddingBottom: 124 + insets.bottom }]}>
      <Text style={styles.profileTitle}>Profile</Text>
      <View style={styles.identity}>
        <View style={styles.avatar}>{typeof (user?.user_metadata as Record<string, unknown> | undefined)?.avatar_url === 'string' ? <Image source={{ uri: (user?.user_metadata as Record<string, string>).avatar_url }} contentFit="cover" style={styles.avatarImage} /> : <Text style={styles.avatarText}>{initialsFor(username)}</Text>}</View>
        <View style={styles.identityCopy}><Text style={styles.username}>{username}</Text><Text style={styles.email}>{userEmail}</Text></View>
      </View>

      <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Order history</Text><Pressable accessibilityRole="button" onPress={() => setRoute('orders')}><Text style={styles.link}>View all</Text></Pressable></View>
      {ordersLoading && !hasCachedOrders ? <View style={styles.loadingCard}><ActivityIndicator color="#0067FF" /></View> : ordersError && !hasCachedOrders ? <View style={styles.noticeCard}><Text style={styles.secondary}>{ordersError}</Text><Pressable onPress={() => void loadOrders()}><Text style={styles.link}>Try again</Text></Pressable></View> : orders[0] ? <OrderCard order={orders[0]} onPress={() => { setSelectedOrder(orders[0]); setRoute('order-details'); }} /> : <View style={styles.emptyOrders}><Text style={styles.emptyTitle}>No orders yet</Text><Text style={styles.secondary}>Your order history will appear here.</Text><Pressable onPress={onBrowseHome} style={styles.browseButton}><Text style={styles.browseText}>Browse clothes</Text></Pressable></View>}

      <Text style={[styles.sectionTitle, styles.manageHeading]}>Manage</Text>
      <View style={styles.group}>
        <MenuRow icon="person-outline" label="Account" onPress={() => { setError(''); setMessage(''); setRoute('account'); }} />
        <View style={styles.separator} />
        <MenuRow icon="card-outline" label="Payments" onPress={() => { setError(''); setMessage(''); setRoute('payments'); }} />
        <View style={styles.separator} />
        <MenuRow icon="settings-outline" label="App settings" onPress={() => { setError(''); setMessage(''); setRoute('settings'); }} />
      </View>
      <Pressable accessibilityRole="button" disabled={busy} onPress={confirmSignOut} style={styles.signOutRow}><Ionicons name="log-out-outline" size={21} color="#171717" /><Text style={styles.signOutText}>{busy ? 'Signing out…' : 'Sign out'}</Text></Pressable>
      {error ? <InlineMessage tone="error" text={error} /> : null}
    </ScrollView> : route === 'orders' ? <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.pageContent, { paddingBottom: 124 + insets.bottom }]}>
      {ordersLoading ? <ActivityIndicator color="#0067FF" style={styles.pageLoader} /> : ordersError ? <InlineMessage tone="error" text={ordersError} /> : orders.length ? orders.map((order) => <OrderCard key={order.id} order={order} onPress={() => { setSelectedOrder(order); setRoute('order-details'); }} />) : <View style={styles.emptyOrders}><Text style={styles.emptyTitle}>No orders yet</Text><Text style={styles.secondary}>Your order history will appear here.</Text><Pressable onPress={onBrowseHome} style={styles.browseButton}><Text style={styles.browseText}>Browse clothes</Text></Pressable></View>}
      {message ? <InlineMessage text={message} /> : null}
    </ScrollView> : route === 'account' ? <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.pageContent, { paddingBottom: 124 + insets.bottom }]}>
      <View style={styles.group}>
        <AccountRow label="Username" value={username} onPress={() => openEditor('username')} />
        <View style={styles.separator} />
        <AccountRow label="Email address" value={userEmail} detail={emailVerified ? 'Verified sign-in email' : 'Email not verified'} onPress={() => openEditor('email')} />
        {pendingEmail ? <Text style={styles.pendingText}>Verification pending for {pendingEmail}. Current email: {userEmail}</Text> : null}
        <View style={styles.separator} />
        <AccountRow label="Change password" value={hasPassword ? 'Update your password' : 'Google sign-in'} onPress={() => openEditor('password')} />
        <View style={styles.separator} />
        <AccountRow label="Phone number" value={accountPhone || 'Add a contact number'} detail="Used for account contact only" onPress={() => openEditor('phone')} />
      </View>
      <Pressable accessibilityRole="button" onPress={() => { setDeletePhrase(''); setDeletePassword(''); setError(''); setRoute('delete'); }} style={styles.deleteRow}><Ionicons name="trash-outline" size={20} color="#A3332B" /><Text style={styles.deleteText}>Delete account and data</Text><Ionicons name="chevron-forward" size={19} color="#898B8F" /></Pressable>
      {message ? <InlineMessage text={message} /> : null}
      {error ? <InlineMessage tone="error" text={error} /> : null}
    </ScrollView> : route === 'edit' ? <EditAccountForm field={field} value={fieldValue} onChangeValue={setFieldValue} currentPassword={currentPassword} onChangeCurrentPassword={setCurrentPassword} newPassword={newPassword} onChangeNewPassword={setNewPassword} confirmPassword={confirmPassword} onChangeConfirmPassword={setConfirmPassword} phonePrefix={field === 'phone' ? '+256' : undefined} busy={busy} error={error} onSave={() => void saveAccountField()} onCancel={goBack} hasPassword={hasPassword} /> : route === 'payments' ? <PaymentsPage preferences={payments} error={error} message={message} onAddCard={beginCardAdd} onRemoveCard={async (card) => { await removeSavedCard(card.id); await loadPayments(); }} onSetDefault={(method, cardId) => void updatePaymentDefault(method, cardId)} /> : route === 'add-card' ? <CardEntryForm onBack={goBack} onSaved={async (card) => { await loadPayments(); setMessage(`${card.brand} •••• ${card.last4} added for test checkout.`); setRoute('payments'); }} /> : route === 'settings' ? <SettingsPage layout={layout} version={Constants.expoConfig?.version ?? '1.0.0'} onChangeLayout={onChangeLayout} notificationsEnabled={deviceNotificationsEnabled} onEnableNotifications={() => void (deviceNotificationsEnabled ? disableDevicePush() : enableDeviceNotifications())} message={message} error={error} /> : route === 'delete' ? <DeleteAccountForm hasPassword={hasPassword} email={userEmail} password={deletePassword} onPassword={setDeletePassword} phrase={deletePhrase} onPhrase={setDeletePhrase} busy={busy} error={error} onDelete={() => void deleteAccount()} /> : null}
  </SafeAreaView>;
}

function MenuRow({ icon, label, onPress }: { icon: 'person-outline' | 'card-outline' | 'settings-outline'; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.menuRow}><Ionicons name={icon} size={21} color="#55585C" /><Text style={styles.menuLabel}>{label}</Text><Ionicons name="chevron-forward" size={19} color="#898B8F" /></Pressable>;
}

function AccountRow({ label, value, detail, onPress }: { label: string; value: string; detail?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.accountRow}><View style={styles.accountCopy}><Text style={styles.accountLabel}>{label}</Text><Text style={styles.accountValue}>{value}</Text>{detail ? <Text style={styles.secondary}>{detail}</Text> : null}</View><Ionicons name="chevron-forward" size={19} color="#898B8F" /></Pressable>;
}

function OrderCard({ order, onPress }: { order: CheckoutOrder; onPress: () => void }) {
  const image = lineImage(order);
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.orderCard}>
    <View style={styles.orderTop}><Text style={styles.orderNumber}>Order {order.id}</Text><Ionicons name="chevron-forward" size={18} color="#777A7E" /></View>
    <View style={styles.orderBody}>
      <View style={styles.orderImageBox}>{image ? <Image source={image} contentFit="contain" style={styles.orderImage} /> : <Ionicons name="shirt-outline" size={26} color="#777A7E" />}</View>
      <View style={styles.orderCopy}>
        <Text numberOfLines={1} style={styles.orderName}>{order.lines[0]?.product.name ?? 'TK-Collections order'}</Text>
        <Text numberOfLines={2} style={styles.secondary}>{order.lines.map((line) => `${line.color} / ${line.size} · Qty ${line.quantity}`).join('  •  ')}</Text>
        <Text style={styles.secondary}>{dateFor(order.createdAt)}</Text>
      </View>
    </View>
    <View style={styles.orderBottom}><Text style={styles.orderStatus}>{orderPaymentLabel(order)}</Text><Text style={styles.orderTotal}>{currencyUGX(order.total)}</Text></View>
    {order.paymentStatus === 'test_approved' && <Text style={styles.testLabel}>TEST ORDER</Text>}
  </Pressable>;
}

function EditAccountForm({ field, value, onChangeValue, currentPassword, onChangeCurrentPassword, newPassword, onChangeNewPassword, confirmPassword, onChangeConfirmPassword, phonePrefix, busy, error, onSave, onCancel, hasPassword }: {
  field: EditField;
  value: string;
  onChangeValue: (value: string) => void;
  currentPassword: string;
  onChangeCurrentPassword: (value: string) => void;
  newPassword: string;
  onChangeNewPassword: (value: string) => void;
  confirmPassword: string;
  onChangeConfirmPassword: (value: string) => void;
  phonePrefix?: string;
  busy: boolean;
  error: string;
  onSave: () => void;
  onCancel: () => void;
  hasPassword: boolean;
}) {
  const title = field === 'username' ? 'Username' : field === 'email' ? 'Email address' : field === 'phone' ? 'Phone number' : 'Change password';
  return <KeyboardAvoidingView style={styles.formScreen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.formContent}>
      <Text style={styles.formHeading}>{title}</Text>
      {field === 'password' && !hasPassword ? <>
        <Text style={styles.secondary}>You sign in with Google. Reopen your Google account to manage its password; TK-Collections has no password to change for this sign-in.</Text>
        <Text style={styles.secondary}>You can still add an email password through your Google account’s security settings.</Text>
      </> : field === 'password' ? <>
        <TextInput accessibilityLabel="Current password" value={currentPassword} onChangeText={onChangeCurrentPassword} secureTextEntry placeholder="Current password" placeholderTextColor="#898B8F" style={styles.input} autoCapitalize="none" />
        <TextInput accessibilityLabel="New password" value={newPassword} onChangeText={onChangeNewPassword} secureTextEntry placeholder="New password" placeholderTextColor="#898B8F" style={styles.input} autoCapitalize="none" />
        <TextInput accessibilityLabel="Confirm new password" value={confirmPassword} onChangeText={onChangeConfirmPassword} secureTextEntry placeholder="Confirm new password" placeholderTextColor="#898B8F" style={styles.input} autoCapitalize="none" />
      </> : field === 'phone' ? <View style={styles.phoneLine}><View style={styles.prefix}><Text style={styles.prefixText}>{phonePrefix}</Text></View><TextInput accessibilityLabel="Account phone number" value={value} onChangeText={(next) => onChangeValue(next.replace(/\D/g, '').slice(0, 10))} keyboardType="phone-pad" placeholder="7XX XXX XXX" placeholderTextColor="#898B8F" style={[styles.input, styles.phoneInput]} maxLength={9} /></View> : <TextInput accessibilityLabel={title} value={value} onChangeText={onChangeValue} keyboardType={field === 'email' ? 'email-address' : 'default'} placeholder={title} placeholderTextColor="#898B8F" style={styles.input} autoCapitalize={field === 'email' ? 'none' : 'words'} autoComplete={field === 'email' ? 'email' : 'name'} />}
      {field === 'email' ? <Text style={styles.secondary}>Email changes remain pending until you confirm them. Your current verified address stays active meanwhile.</Text> : field === 'phone' ? <Text style={styles.secondary}>This account contact number is separate from your delivery recipient and mobile-money payer.</Text> : null}
      {error ? <InlineMessage tone="error" text={error} /> : null}
    </ScrollView>
    <View style={[styles.formFooter, { paddingBottom: Math.max(useSafeAreaInsets().bottom, 10) + 8 }]}>
      <Pressable accessibilityRole="button" disabled={busy || (field === 'password' && !hasPassword)} onPress={onSave} style={[styles.primaryButton, (busy || (field === 'password' && !hasPassword)) && styles.dim]}>{busy ? <ActivityIndicator color="#171717" /> : <Text style={styles.primaryText}>Save</Text>}</Pressable>
      <Pressable accessibilityRole="button" onPress={onCancel} style={styles.cancelButton}><Text style={styles.link}>Cancel</Text></Pressable>
    </View>
  </KeyboardAvoidingView>;
}

function PaymentsPage({ preferences, error, message, onAddCard, onRemoveCard, onSetDefault }: {
  preferences: PaymentPreferences;
  error: string;
  message: string;
  onAddCard: () => void;
  onRemoveCard: (card: SavedPaymentCard) => void;
  onSetDefault: (method: PaymentMethod, cardId?: string | null) => void;
}) {
  return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.pageContent}>
    <Text style={styles.sectionTitle}>Preferred checkout method</Text>
    <View style={styles.group}>
      {(['cash', 'mobile_money'] as const).map((method, index) => <View key={method}>
        {index > 0 && <View style={styles.separator} />}
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: preferences.preferredMethod === method }} onPress={() => onSetDefault(method)} style={styles.paymentPreference}><Ionicons name={method === 'cash' ? 'cash-outline' : 'phone-portrait-outline'} size={21} color="#55585C" /><View style={styles.preferenceCopy}><Text style={styles.preferenceTitle}>{paymentMethodLabel(method)}</Text>{method === 'mobile_money' ? <Text style={styles.secondary}>Uses your payment number at checkout</Text> : null}</View><Radio checked={preferences.preferredMethod === method} /></Pressable>
      </View>)}
      {preferences.cards.map((card) => <View key={card.id}>
        <View style={styles.separator} />
        <View style={styles.savedCardRow}>
          <View style={styles.cardIcon}><Ionicons name="card-outline" size={20} color="#171717" /></View>
          <View style={styles.preferenceCopy}><Text style={styles.preferenceTitle}>{card.brand} •••• {card.last4}</Text>{card.testMode ? <Text style={styles.testLabel}>TEST CARD</Text> : null}</View>
          <Radio checked={preferences.preferredMethod === 'card' && preferences.defaultCardId === card.id} />
        </View>
        <View style={styles.cardActions}>
          <Pressable accessibilityRole="button" onPress={() => onSetDefault('card', card.id)}><Text style={styles.link}>{preferences.preferredMethod === 'card' && preferences.defaultCardId === card.id ? 'Default' : 'Set as default'}</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => onRemoveCard(card)}><Text style={styles.removeLink}>Remove</Text></Pressable>
        </View>
      </View>)}
    </View>
    <Text style={styles.sectionTitle}>Saved cards</Text>
    {!preferences.cards.length ? <View style={styles.emptyOrders}><Text style={styles.emptyTitle}>No saved cards</Text><Text style={styles.secondary}>Add a card for a faster checkout. This won’t start a charge.</Text></View> : null}
    <Pressable accessibilityRole="button" disabled={!CHECKOUT_TEST_MODE} onPress={onAddCard} style={[styles.primaryButton, !CHECKOUT_TEST_MODE && styles.dim]}><Text style={styles.primaryText}>{CHECKOUT_TEST_MODE ? 'Add a card' : 'Card provider not configured'}</Text></Pressable>
    {CHECKOUT_TEST_MODE ? <Text style={styles.testFootnote}>TEST MODE · Test cards are saved on this device for this account only. No payment is initiated here.</Text> : <Text style={styles.secondary}>Card storage and management require the payment provider’s secure card service.</Text>}
    {message ? <InlineMessage text={message} /> : null}
    {error ? <InlineMessage tone="error" text={error} /> : null}
  </ScrollView>;
}

function Radio({ checked }: { checked: boolean }) {
  return <View style={[styles.radio, checked && styles.radioActive]}>{checked && <View style={styles.radioDot} />}</View>;
}

function SettingsPage({ layout, version, onChangeLayout, notificationsEnabled, onEnableNotifications, message, error }: { layout: Layout; version: string; onChangeLayout: (value: Layout) => void; notificationsEnabled: boolean; onEnableNotifications: () => void; message: string; error: string }) {
  return <ScrollView contentContainerStyle={styles.pageContent}>
    <Text style={styles.sectionTitle}>Home product layout</Text>
    <Text style={styles.secondary}>Choose how products appear on Home. This setting also syncs with Home filters.</Text>
    <View style={styles.optionRow}>{(['Grid', 'Single column'] as const).map((item) => <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: layout === item }} onPress={() => onChangeLayout(item)} style={[styles.layoutOption, layout === item && styles.layoutSelected]}><Text style={[styles.layoutText, layout === item && styles.layoutTextSelected]}>{item}</Text></Pressable>)}</View>
    <Text style={[styles.sectionTitle, { marginTop: 10 }]}>Device notifications</Text>
    <Text style={styles.secondary}>Get brief order and account alerts on this device. Your inbox works even if device alerts are off.</Text>
    <Pressable accessibilityRole="button" onPress={onEnableNotifications} style={[styles.notificationAction, notificationsEnabled && styles.notificationActionEnabled]}><Ionicons name={notificationsEnabled ? 'checkmark-circle' : 'notifications-outline'} size={20} color="#171717" /><Text style={styles.notificationActionText}>{notificationsEnabled ? 'Turn off device notifications' : 'Enable device notifications'}</Text></Pressable>
    {message ? <InlineMessage text={message} /> : null}
    {error ? <InlineMessage tone="error" text={error} /> : null}
    <View style={styles.version}><Text style={styles.secondary}>TK-Collections</Text><Text style={styles.secondary}>Version {version}</Text></View>
  </ScrollView>;
}

function DeleteAccountForm({ hasPassword, email, password, onPassword, phrase, onPhrase, busy, error, onDelete }: {
  hasPassword: boolean;
  email: string;
  password: string;
  onPassword: (value: string) => void;
  phrase: string;
  onPhrase: (value: string) => void;
  busy: boolean;
  error: string;
  onDelete: () => void;
}) {
  return <KeyboardAvoidingView style={styles.formScreen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.pageContent}>
      <View style={styles.warning}><Ionicons name="warning-outline" size={22} color="#A3332B" /><Text style={styles.warningText}>This permanently removes access to your TK-Collections account.</Text></View>
      <Text style={styles.secondary}>Account details and account-scoped test data on this device are removed after the server confirms deletion. Orders and payment records may be retained where accounting or legal requirements apply. No record is removed until you confirm with a recent sign-in.</Text>
      <Text style={styles.formLabel}>Signed in as</Text><Text style={styles.accountValue}>{email}</Text>
      {hasPassword ? <TextInput accessibilityLabel="Current password" value={password} onChangeText={onPassword} secureTextEntry placeholder="Current password" placeholderTextColor="#898B8F" style={styles.input} autoCapitalize="none" /> : <Text style={styles.secondary}>You’ll be asked to confirm again with Google before deletion.</Text>}
      <Text style={styles.formLabel}>Type DELETE to confirm</Text>
      <TextInput accessibilityLabel="Type DELETE to confirm account deletion" value={phrase} onChangeText={onPhrase} autoCapitalize="characters" placeholder="DELETE" placeholderTextColor="#898B8F" style={styles.input} />
      {error ? <InlineMessage tone="error" text={error} /> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={onDelete} style={[styles.deleteButton, busy && styles.dim]}>{busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.deleteButtonText}>Delete account and data</Text>}</Pressable>
    </ScrollView>
  </KeyboardAvoidingView>;
}

function InlineMessage({ text, tone = 'success' }: { text: string; tone?: 'success' | 'error' }) {
  return <Text accessibilityRole={tone === 'error' ? 'alert' : undefined} style={[styles.inlineMessage, tone === 'error' && styles.inlineError]}>{text}</Text>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  profileScroll: { paddingHorizontal: 19, paddingTop: 10, gap: 0 },
  profileTitle: { fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30, color: '#171717', marginBottom: 17 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 13, marginBottom: 27 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(189,255,95,0.38)', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { fontFamily: 'Inter_700Bold', fontSize: 18, color: '#171717' },
  identityCopy: { flex: 1, gap: 2 },
  username: { fontFamily: 'Inter_700Bold', fontSize: 18, lineHeight: 24, color: '#171717' },
  email: { flexShrink: 1, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#686B6F' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 11 },
  sectionTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, lineHeight: 24, color: '#171717' },
  link: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 21, color: '#0067FF' },
  loadingCard: { minHeight: 120, borderRadius: 18, backgroundColor: '#F7F6F3', alignItems: 'center', justifyContent: 'center' },
  noticeCard: { padding: 15, borderRadius: 18, backgroundColor: '#F7F6F3', gap: 8 },
  emptyOrders: { alignItems: 'flex-start', padding: 16, borderRadius: 17, backgroundColor: '#F8F7F4', gap: 7 },
  emptyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' },
  secondary: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#686B6F' },
  browseButton: { minHeight: 42, marginTop: 4, paddingHorizontal: 17, borderRadius: 22, backgroundColor: '#BDFF5F', alignItems: 'center', justifyContent: 'center' },
  browseText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#171717' },
  manageHeading: { marginTop: 26, marginBottom: 11 },
  group: { borderRadius: 17, borderWidth: 1, borderColor: '#ECEBE7', paddingHorizontal: 14, backgroundColor: '#FFFFFF' },
  menuRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 13 },
  menuLabel: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 16, lineHeight: 22, color: '#171717' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: '#E9E8E4' },
  signOutRow: { minHeight: 58, marginTop: 14, paddingHorizontal: 15, borderRadius: 16, borderWidth: 1, borderColor: '#E7E6E2', flexDirection: 'row', alignItems: 'center', gap: 12 },
  signOutText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' },
  pageHeader: { minHeight: 58, paddingHorizontal: 17, borderBottomWidth: 1, borderBottomColor: '#F0F0ED', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 42, height: 42, alignItems: 'flex-start', justifyContent: 'center' },
  pageTitle: { fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 28, color: '#171717' },
  pageContent: { padding: 19, gap: 15, paddingBottom: 124 },
  pageLoader: { marginTop: 24 },
  orderCard: { padding: 14, borderRadius: 18, backgroundColor: '#F7F6F3', gap: 11 },
  orderTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  orderNumber: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: '#686B6F' },
  orderBody: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  orderImageBox: { width: 68, height: 72, borderRadius: 13, backgroundColor: '#ECEAE5', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  orderImage: { width: '90%', height: '90%' },
  orderCopy: { flex: 1, gap: 3 },
  orderName: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' },
  orderBottom: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  orderStatus: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18, color: '#686B6F' },
  orderTotal: { fontFamily: 'Inter_700Bold', fontSize: 15, lineHeight: 21, color: '#171717' },
  testLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 10, letterSpacing: 0.7, lineHeight: 14, color: '#164DA0' },
  accountRow: { minHeight: 73, flexDirection: 'row', alignItems: 'center', gap: 10 },
  accountCopy: { flex: 1, gap: 2, paddingVertical: 9 },
  accountLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' },
  accountValue: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 21, color: '#4D5054' },
  pendingText: { paddingBottom: 12, fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 19, color: '#80571A' },
  deleteRow: { minHeight: 58, marginTop: 22, flexDirection: 'row', alignItems: 'center', gap: 10 },
  deleteText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 21, color: '#A3332B' },
  formScreen: { flex: 1 },
  formContent: { flexGrow: 1, padding: 19, gap: 14, paddingBottom: 28 },
  formHeading: { fontFamily: 'Inter_700Bold', fontSize: 20, lineHeight: 27, color: '#171717' },
  input: { minHeight: 54, paddingHorizontal: 14, borderWidth: 1, borderColor: '#DFE0DD', borderRadius: 13, color: '#171717', fontFamily: 'Inter_400Regular', fontSize: 16 },
  phoneLine: { flexDirection: 'row', gap: 9 },
  prefix: { minHeight: 54, width: 90, borderWidth: 1, borderColor: '#DFE0DD', borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  prefixText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#171717' },
  phoneInput: { flex: 1, minWidth: 0 },
  formFooter: { paddingHorizontal: 19, paddingTop: 9, gap: 5, borderTopWidth: 1, borderTopColor: '#F0F0ED', backgroundColor: '#FFFFFF' },
  primaryButton: { minHeight: 54, paddingHorizontal: 16, borderRadius: 28, backgroundColor: '#BDFF5F', alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717', textAlign: 'center' },
  cancelButton: { minHeight: 41, alignItems: 'center', justifyContent: 'center' },
  inlineMessage: { padding: 11, borderRadius: 12, backgroundColor: '#F0F8E4', fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, color: '#386C24' },
  inlineError: { backgroundColor: '#FFF3F0', color: '#A3332B' },
  paymentPreference: { minHeight: 61, flexDirection: 'row', alignItems: 'center', gap: 11 },
  preferenceCopy: { flex: 1, gap: 3 },
  preferenceTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 21, color: '#171717' },
  radio: { width: 21, height: 21, borderRadius: 11, borderWidth: 1.5, borderColor: '#8D9093', alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: '#0067FF' },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#0067FF' },
  savedCardRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 11 },
  cardIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F5F4F1', alignItems: 'center', justifyContent: 'center' },
  cardActions: { minHeight: 39, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 49 },
  removeLink: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#A3332B' },
  testFootnote: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 18, color: '#164DA0' },
  optionRow: { flexDirection: 'row', gap: 9 },
  layoutOption: { minHeight: 44, flex: 1, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderColor: '#DADDE2', alignItems: 'center', justifyContent: 'center' },
  layoutSelected: { borderColor: '#171717', backgroundColor: '#171717' },
  layoutText: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, color: '#34363A' },
  layoutTextSelected: { color: '#FFFFFF' },
  version: { marginTop: 17, paddingTop: 15, borderTopWidth: 1, borderTopColor: '#F0F0ED', gap: 4 },
  notificationAction: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: '#E7E6E2', backgroundColor: '#FFFFFF' },
  notificationActionEnabled: { backgroundColor: 'rgba(189,255,95,0.28)' },
  notificationActionText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 21, color: '#171717' },
  warning: { padding: 14, borderRadius: 14, backgroundColor: '#FFF3F0', flexDirection: 'row', alignItems: 'center', gap: 9 },
  warningText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 21, color: '#8F2E27' },
  formLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: '#171717' },
  deleteButton: { minHeight: 54, borderRadius: 28, backgroundColor: '#A3332B', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  deleteButtonText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#FFFFFF' },
  dim: { opacity: 0.52 },
});
