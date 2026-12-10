import Ionicons from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DeliverySelection } from '@/components/home/delivery-flow';
import type { PurchaseLine } from '@/components/home/product-detail';
import { CHECKOUT_TEST_MODE, createOrderOnce, findCheckoutAttempt, getPayerNumberPrefill, getPaymentAttempt, resolveTestPayment, startPaymentAttempt } from '@/components/home/checkout-service';
import type { CheckoutOrder, PaymentAttempt, PaymentMethod } from '@/components/home/checkout-service';

type CheckoutTotals = { currency: 'UGX'; subtotal: number; discount: number; deliveryFee: number; total: number };
type CheckoutFlowProps = {
  lines: PurchaseLine[];
  delivery: DeliverySelection;
  checkoutId: string;
  totals: CheckoutTotals;
  onBack: () => void;
  onOrderCreated: (order: CheckoutOrder) => void;
  onContinueShopping: () => void;
};

type SavedTestCard = { brand: 'Visa'; last4: string; reference: string; cardholder: string };
const currencyUGX = (value: number) => `UGX ${Math.round(value).toLocaleString('en-UG')}`;
const lineImage = (line: PurchaseLine) => line.product.variants.find((variant) => variant.color === line.color)?.images[0] ?? line.product.image;
const isValidVisaCardNumber = (digits: string) => {
  if (!digits.startsWith('4') || ![13, 16, 19].includes(digits.length)) return false;

  let sum = 0;
  let doubleDigit = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
};
const formatCardNumber = (digits: string) => digits.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim();

export function CheckoutFlow({ lines, delivery, checkoutId, totals, onBack, onOrderCreated, onContinueShopping }: CheckoutFlowProps) {
  const insets = useSafeAreaInsets();
  const stableCheckoutId = useRef(checkoutId);
  const actionLock = useRef(false);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [draftMethod, setDraftMethod] = useState<PaymentMethod>('cash');
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [screen, setScreen] = useState<'method' | 'mobile' | 'card-entry' | 'card-waiting' | 'mobile-waiting' | 'success' | 'details'>('method');
  const [payerNumber, setPayerNumber] = useState('');
  const [cardholder, setCardholder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [securityCode, setSecurityCode] = useState('');
  const [savedCard, setSavedCard] = useState<SavedTestCard | null>(null);
  const [attempt, setAttempt] = useState<PaymentAttempt | null>(null);
  const [order, setOrder] = useState<CheckoutOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [declined, setDeclined] = useState(false);

  useEffect(() => {
    let active = true;
    void getPayerNumberPrefill().then((value) => { if (active && value) setPayerNumber((current) => current || value); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const paymentTitle = method === 'cash' ? 'Pay with cash' : method === 'mobile_money' ? 'Mobile money' : savedCard ? `${savedCard.brand} ending in ${savedCard.last4}` : 'Add new card';
  const paymentIcon = method === 'cash' ? 'cash-outline' : method === 'mobile_money' ? 'phone-portrait-outline' : 'card-outline';

  const finishOrder = async (paymentMethod: PaymentMethod, paymentAttemptId: string | null) => {
    if (actionLock.current || order) return;
    actionLock.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await createOrderOnce({
        checkoutId: stableCheckoutId.current,
        paymentMethod,
        paymentAttemptId,
        lines,
        delivery,
        subtotal: totals.subtotal,
        discount: totals.discount,
        deliveryFee: totals.deliveryFee,
        total: totals.total,
        currency: 'UGX',
      });
      setOrder(saved);
      setScreen('success');
      onOrderCreated(saved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your order could not be recorded. Please retry.');
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  };

  const payWithCash = () => { void finishOrder('cash', null); };

  const beginMobilePayment = async () => {
    if (actionLock.current || payerNumber.replace(/\D/g, '').length < 9) {
      setError('Enter a valid mobile money number, including the local digits after +256.');
      return;
    }
    actionLock.current = true;
    setBusy(true);
    setError('');
    try {
      const fullNumber = `+256${payerNumber.replace(/\D/g, '').replace(/^0/, '')}`;
      const created = await startPaymentAttempt({ checkoutId: stableCheckoutId.current, method: 'mobile_money', maskedNumber: `+256 ••• ••${fullNumber.slice(-2)}` });
      setAttempt(created);
      setDeclined(false);
      setScreen('mobile-waiting');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start the mobile money request.');
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  };

  const beginCardPayment = async () => {
    if (!savedCard || actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError('');
    try {
      const created = await startPaymentAttempt({ checkoutId: stableCheckoutId.current, method: 'card' });
      setAttempt(created);
      setDeclined(false);
      setScreen('card-waiting');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start card verification.');
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  };

  const checkPayment = async () => {
    if (!attempt || actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError('');
    let approvedAttempt: PaymentAttempt | null = null;
    try {
      const latest = await getPaymentAttempt(attempt.id);
      setAttempt(latest);
      if (latest.status === 'approved') approvedAttempt = latest;
      else if (latest.status === 'declined') setDeclined(true);
      else setError('Payment is still pending. Approve the request on your phone, then check again.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Payment status is not available yet.');
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
    if (approvedAttempt) await finishOrder(approvedAttempt.method, approvedAttempt.id);
  };

  const simulateResult = async (result: 'approved' | 'declined') => {
    if (!attempt || actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError('');
    let approvedAttempt: PaymentAttempt | null = null;
    try {
      await resolveTestPayment(attempt.id, result);
      if (result === 'approved') {
        approvedAttempt = { ...attempt, status: 'approved' };
        setAttempt(approvedAttempt);
      } else {
        setAttempt({ ...attempt, status: 'declined' });
        setDeclined(true);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The test outcome could not be recorded.');
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
    if (approvedAttempt) await finishOrder(approvedAttempt.method, approvedAttempt.id);
  };

  const addSandboxCard = () => {
    const digits = cardNumber.replace(/\D/g, '');
    if (!isValidVisaCardNumber(digits)) {
      setError('Enter a valid Visa card number. Check the digits and try again.');
      return;
    }
    if (!cardholder.trim() || digits !== '4242424242424242' || !/^\d{2}\/\d{2}$/.test(expiry) || !/^\d{3,4}$/.test(securityCode)) {
      setError('Test mode accepts the sample Visa 4242 4242 4242 4242, a future MM/YY, and a 3-digit test code.');
      return;
    }
    setSavedCard({ brand: 'Visa', last4: '4242', reference: `testcard_${Date.now().toString(36)}`, cardholder: cardholder.trim() });
    setCardNumber('');
    setExpiry('');
    setSecurityCode('');
    setError('');
    setDraftMethod('card');
    setScreen('method');
    setSelectorOpen(true);
  };

  const updateCardNumber = (value: string) => {
    const previousDigits = cardNumber.replace(/\D/g, '');
    const digits = value.replace(/\D/g, '').slice(0, 19);
    setCardNumber(formatCardNumber(digits));

    if ([13, 16, 19].includes(digits.length) && digits.length > previousDigits.length && !isValidVisaCardNumber(digits)) {
      setError('Invalid Visa number. Check the final digit and try again.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    } else if (error.startsWith('Invalid Visa number.')) {
      setError('');
    }
  };

  const closeSelector = () => setSelectorOpen(false);
  const chooseDraftMethod = (next: PaymentMethod) => {
    if (next === 'card' && !savedCard) {
      if (!CHECKOUT_TEST_MODE) {
        setError('Card payments are unavailable until TK-Collections configures a payment provider.');
        return;
      }
      setDraftMethod('card');
      setSelectorOpen(false);
      setError('');
      setScreen('card-entry');
      return;
    }
    setDraftMethod(next);
  };
  const confirmMethod = () => {
    setMethod(draftMethod);
    closeSelector();
  };

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectorOpen) { closeSelector(); return true; }
      if (screen === 'method') { onBack(); return true; }
      if (screen === 'mobile' || screen === 'card-waiting' || screen === 'mobile-waiting') { setScreen('method'); return true; }
      if (screen === 'card-entry') { setScreen('method'); setSelectorOpen(true); return true; }
      if (screen === 'details') { setScreen('success'); return true; }
      if (screen === 'success') { onContinueShopping(); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [screen, selectorOpen, onBack, onContinueShopping]);

  useEffect(() => {
    if (!attempt || (screen !== 'mobile-waiting' && screen !== 'card-waiting')) return;
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state !== 'active' || actionLock.current || order) return;
      actionLock.current = true;
      setBusy(true);
      try {
        const latest = await getPaymentAttempt(attempt.id);
        setAttempt(latest);
        if (latest.status === 'declined') setDeclined(true);
        if (latest.status === 'pending') setError('Payment is still pending. Approve the request, then check again.');
        actionLock.current = false;
        setBusy(false);
        if (latest.status === 'approved') {
          actionLock.current = true;
          setBusy(true);
          try {
            const saved = await createOrderOnce({ checkoutId: stableCheckoutId.current, paymentMethod: latest.method, paymentAttemptId: latest.id, lines, delivery, subtotal: totals.subtotal, discount: totals.discount, deliveryFee: totals.deliveryFee, total: totals.total, currency: 'UGX' });
            setOrder(saved);
            setScreen('success');
            onOrderCreated(saved);
          } finally {
            actionLock.current = false;
            setBusy(false);
          }
        }
      } catch (cause) {
        actionLock.current = false;
        setBusy(false);
        setError(cause instanceof Error ? cause.message : 'Payment status could not be refreshed.');
      }
    });
    return () => subscription.remove();
  }, [attempt, screen, order, lines, delivery, totals, onOrderCreated]);

  useEffect(() => {
    let active = true;
    void findCheckoutAttempt(stableCheckoutId.current).then((found) => {
      if (!active || !found) return;
      setAttempt(found);
      setScreen(found.method === 'mobile_money' ? 'mobile-waiting' : 'card-waiting');
      if (found.status === 'declined') setDeclined(true);
    });
    return () => { active = false; };
  }, []);

  if (screen === 'success' && order) {
    return <SuccessScreen order={order} onDetails={() => setScreen('details')} onContinue={onContinueShopping} />;
  }
  if (screen === 'details' && order) {
    return <OrderDetailsScreen order={order} onBack={() => setScreen('success')} />;
  }

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => {
          if (screen === 'method') onBack();
          else if (screen === 'mobile') setScreen('method');
          else if (screen === 'card-entry') { setError(''); setScreen('method'); setSelectorOpen(true); setDraftMethod('card'); }
          else if (screen === 'mobile-waiting' || screen === 'card-waiting') { setError(''); setScreen('method'); }
        }} style={s.back}><Ionicons name="arrow-back" size={22} color="#171717" /></Pressable>
        <Text style={s.headerTitle}>{screen === 'card-entry' ? 'Add new card' : screen === 'mobile' ? 'Mobile money' : screen === 'mobile-waiting' || screen === 'card-waiting' ? 'Confirm payment' : 'Checkout'}</Text>
        <View style={s.back} />
      </View>

      {screen === 'method' && <>
        <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          {CHECKOUT_TEST_MODE && <View style={s.testBanner}><Ionicons name="flask-outline" size={17} color="#0067FF" /><Text style={s.testBannerText}>TEST MODE · simulated payments and local test orders</Text></View>}
          <Text style={s.sectionTitle}>Payment method</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Payment method, ${paymentTitle}`} onPress={() => { setDraftMethod(method); setSelectorOpen(true); }} style={s.methodButton}>
            <View style={s.methodIcon}><Ionicons name={paymentIcon} size={21} color="#171717" /></View>
            <Text style={s.methodTitle}>{paymentTitle}</Text>
            <Ionicons name="chevron-down" size={19} color="#686B6F" />
          </Pressable>
          <View style={s.summary}>
            <Text style={s.summaryTitle}>Summary</Text>
            <SummaryLine label="Products" value={currencyUGX(totals.subtotal)} />
            {totals.discount > 0 && <SummaryLine label="Discount" value={`−${currencyUGX(totals.discount)}`} green />}
            <SummaryLine label="Delivery" value={currencyUGX(totals.deliveryFee)} />
            <View style={s.divider} />
            <SummaryLine label="Total to pay" value={currencyUGX(totals.total)} bold />
          </View>
          <View style={s.deliverySummary}>
            <Ionicons name="location-outline" size={18} color="#0067FF" />
            <Text style={s.deliveryText}>{delivery.addressLabel}{delivery.street ? ` · ${delivery.street}` : ''}</Text>
          </View>
          <View style={s.linesPreview}>
            {lines.map((line) => <Text key={`${line.product.id}-${line.color}-${line.size}`} style={s.previewLine}>{line.quantity} × {line.product.name} · {line.color} / {line.size}</Text>)}
            {(delivery.recipientName || delivery.recipientPhone) ? <Text style={s.previewLine}>Recipient: {delivery.recipientName || delivery.recipientPhone}</Text> : null}
          </View>
        </ScrollView>
        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 10) + 8 }]}>
          {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
          <Pressable accessibilityRole="button" disabled={busy || lines.length === 0} onPress={() => {
            if (method === 'cash') payWithCash();
            else if (method === 'mobile_money') setScreen('mobile');
            else if (!savedCard) { setDraftMethod('card'); setSelectorOpen(true); }
            else void beginCardPayment();
          }} style={[s.primaryButton, (busy || lines.length === 0) && s.disabled]}>
            {busy ? <ActivityIndicator color="#171717" /> : <Text style={s.primaryText}>Pay to order · {currencyUGX(totals.total)}</Text>}
          </Pressable>
        </View>
      </>}

      {screen === 'mobile' && <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 58}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.formBody}>
          <Text style={s.formTitle}>Pay with Mobile Money</Text>
          <Text style={s.formCaption}>The payment request goes to your phone. It is separate from the delivery recipient’s number.</Text>
          <View style={s.phoneRow}>
            <View style={s.countryCode}><Text style={s.countryFlag}>🇺🇬</Text><Text style={s.countryText}>+256</Text></View>
            <TextInput accessibilityLabel="Mobile money payment number" keyboardType="phone-pad" value={payerNumber} onChangeText={setPayerNumber} placeholder="7XX XXX XXX" placeholderTextColor="#898B8F" style={s.phoneInput} maxLength={13} />
          </View>
          <View style={s.summary}><Text style={s.summaryTitle}>Amount to approve</Text><SummaryLine label="Total" value={currencyUGX(totals.total)} bold /></View>
          {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void beginMobilePayment()} style={[s.primaryButton, busy && s.disabled]}>{busy ? <ActivityIndicator color="#171717" /> : <Text style={s.primaryText}>Pay {currencyUGX(totals.total)}</Text>}</Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setError(''); setScreen('method'); }} style={s.textButton}><Text style={s.linkText}>Back to checkout</Text></Pressable>
        </ScrollView>
      </KeyboardAvoidingView>}

      {screen === 'card-entry' && <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 58}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.formBody}>
          <Text style={s.formTitle}>Add new card</Text>
          {CHECKOUT_TEST_MODE ? <Text style={s.testNotice}>TEST CARD ONLY · Card details stay in this screen and are discarded after adding. Do not enter a real card.</Text> : <Text style={s.testNotice}>Secure card entry is provided by the configured payment service.</Text>}
          <View style={s.cardPreview}>
            <View style={s.cardPreviewTop}><Ionicons name="card" size={23} color="#BDFF5F" /><Text style={s.cardPreviewBrand}>VISA</Text></View>
            <Text style={s.cardPreviewNumber}>{cardNumber || '••••  ••••  ••••  ••••'}</Text>
            <View style={s.cardPreviewBottom}>
              <View style={s.cardPreviewHolder}><Text style={s.cardPreviewCaption}>CARDHOLDER</Text><Text numberOfLines={1} style={s.cardPreviewValue}>{cardholder.trim() || 'YOUR NAME'}</Text></View>
              <View><Text style={s.cardPreviewCaption}>VALID THRU</Text><Text style={s.cardPreviewValue}>{expiry || 'MM/YY'}</Text></View>
            </View>
          </View>
          <TextInput accessibilityLabel="Cardholder name" value={cardholder} onChangeText={setCardholder} placeholder="Cardholder name" placeholderTextColor="#898B8F" style={s.input} autoCapitalize="words" />
          <TextInput accessibilityLabel="Card number" value={cardNumber} onChangeText={updateCardNumber} placeholder="Card number" placeholderTextColor="#898B8F" keyboardType="number-pad" style={s.input} maxLength={23} />
          <View style={s.phoneRow}><TextInput accessibilityLabel="Expiry date" value={expiry} onChangeText={(value) => { const digits = value.replace(/\D/g, '').slice(0, 4); setExpiry(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits); }} placeholder="MM/YY" placeholderTextColor="#898B8F" style={[s.input, s.halfInput]} maxLength={5} /><TextInput accessibilityLabel="Security code" value={securityCode} onChangeText={(value) => setSecurityCode(value.replace(/\D/g, '').slice(0, 4))} placeholder="CVC" placeholderTextColor="#898B8F" keyboardType="number-pad" style={[s.input, s.halfInput]} maxLength={4} /></View>
          {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={s.error}>{error}</Text> : null}
          <Pressable accessibilityRole="button" onPress={addSandboxCard} style={s.primaryButton}><Text style={s.primaryText}>Add card</Text></Pressable>
        </ScrollView>
      </KeyboardAvoidingView>}

      {(screen === 'mobile-waiting' || screen === 'card-waiting') && <ScrollView contentContainerStyle={s.waitingBody}>
        <View style={s.waitIcon}><Ionicons name={declined ? 'close' : 'phone-portrait-outline'} size={35} color={declined ? '#A14A22' : '#171717'} /></View>
        <Text style={s.formTitle}>{declined ? 'Payment not approved' : screen === 'mobile-waiting' ? 'Check your phone to approve the payment' : 'Verify your card payment'}</Text>
        <Text style={s.formCaption}>{screen === 'mobile-waiting' ? `Request sent to ${attempt?.maskedNumber ?? 'your number'}. Approve it in your mobile money app.` : `Complete your card provider verification for ${savedCard?.brand ?? 'your card'}.`}</Text>
        <Text style={s.waitAmount}>{currencyUGX(totals.total)}</Text>
        {CHECKOUT_TEST_MODE && !declined && <Text style={s.testNotice}>TEST MODE · Choose a simulated outcome below. No money is collected.</Text>}
        {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
        {declined ? <>
          <Text style={s.error}>The provider declined or cancelled this attempt. Your cart is unchanged.</Text>
          <Pressable accessibilityRole="button" onPress={() => { setDeclined(false); setAttempt(null); setError(''); setScreen(screen === 'mobile-waiting' ? 'mobile' : 'method'); }} style={s.primaryButton}><Text style={s.primaryText}>Try again</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setError(''); setScreen('method'); }} style={s.textButton}><Text style={s.linkText}>Choose another method</Text></Pressable>
        </> : attempt?.status === 'approved' ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void checkPayment()} style={s.primaryButton}>{busy ? <ActivityIndicator color="#171717" /> : <Text style={s.primaryText}>Complete verified order</Text>}</Pressable> : CHECKOUT_TEST_MODE ? <>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void simulateResult('approved')} style={s.primaryButton}><Text style={s.primaryText}>Approve test payment</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void simulateResult('declined')} style={s.secondaryButton}><Text style={s.secondaryText}>Decline test payment</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void checkPayment()} style={s.textButton}><Text style={s.linkText}>Check payment status</Text></Pressable>
        </> : <Pressable accessibilityRole="button" disabled={busy} onPress={() => void checkPayment()} style={s.primaryButton}>{busy ? <ActivityIndicator color="#171717" /> : <Text style={s.primaryText}>Check payment status</Text>}</Pressable>}
        {busy && <ActivityIndicator style={s.spinner} color="#0067FF" />}
      </ScrollView>}

      <Modal visible={selectorOpen} transparent animationType="slide" onRequestClose={closeSelector}>
        <Pressable accessibilityLabel="Close payment method selection" onPress={closeSelector} style={s.scrim} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>
          <View style={s.sheetTop}><View style={s.handle} /><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={closeSelector} style={s.closeButton}><Ionicons name="close" size={20} color="#171717" /></Pressable></View>
          <Text style={s.sheetTitle}>Select your payment method</Text>
          <PaymentOption icon="phone-portrait-outline" title="Mobile money" subtitle={CHECKOUT_TEST_MODE ? 'MTN MoMo · Airtel Money · simulated' : 'Provider setup required'} selected={draftMethod === 'mobile_money'} onPress={() => chooseDraftMethod('mobile_money')} />
          <PaymentOption icon="cash-outline" title="Cash" subtitle="Pay with cash on delivery" selected={draftMethod === 'cash'} onPress={() => chooseDraftMethod('cash')} />
          <PaymentOption icon="card-outline" title={savedCard ? `${savedCard.brand} •••• ${savedCard.last4}` : 'Add new card'} subtitle={savedCard ? 'Saved for this session' : ''} selected={draftMethod === 'card' && !!savedCard} chevron={!savedCard} onPress={() => chooseDraftMethod('card')} />
          <Pressable accessibilityRole="button" onPress={confirmMethod} style={s.primaryButton}><Text style={s.primaryText}>Confirm payment method</Text></Pressable>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function SummaryLine({ label, value, bold, green }: { label: string; value: string; bold?: boolean; green?: boolean }) {
  return <View style={s.summaryLine}><Text style={[s.summaryLabel, bold && s.bold]}>{label}</Text><Text style={[s.summaryValue, bold && s.bold, green && s.greenText]}>{value}</Text></View>;
}

function PaymentOption({ icon, title, subtitle, selected, chevron, onPress }: { icon: 'phone-portrait-outline' | 'cash-outline' | 'card-outline'; title: string; subtitle: string; selected: boolean; chevron?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={s.optionRow}>
    <View style={s.optionIcon}><Ionicons name={icon} size={21} color="#171717" /></View>
    <View style={s.optionCopy}><Text style={s.optionTitle}>{title}</Text>{subtitle ? <Text style={s.optionSubtitle}>{subtitle}</Text> : null}</View>
    {chevron ? <Ionicons name="chevron-forward" size={19} color="#777A7E" /> : <View style={[s.radio, selected && s.radioSelected]}>{selected && <View style={s.radioDot} />}</View>}
  </Pressable>;
}

function SuccessScreen({ order, onDetails, onContinue }: { order: CheckoutOrder; onDetails: () => void; onContinue: () => void }) {
  return <SafeAreaView style={s.safe} edges={['top']}>
    <ScrollView contentContainerStyle={s.successBody}>
      <View style={s.successCheck}><Ionicons name="checkmark" size={54} color="#171717" /></View>
      <Text style={s.successTitle}>Order Confirmed!</Text>
      <Text style={s.successMessage}>{CHECKOUT_TEST_MODE ? (order.paymentMethod === 'cash' ? `Test order placed. In a live order, pay ${currencyUGX(order.total)} on delivery.` : 'Test payment approved. No money was collected.') : order.paymentMethod === 'cash' ? `Your order is placed. Pay ${currencyUGX(order.total)} on delivery.` : 'Payment received. Your order is confirmed.'}</Text>
      {CHECKOUT_TEST_MODE && <Text style={s.testNotice}>TEST MODE · This confirmation is simulated and is not a live order.</Text>}
      <View style={s.orderCard}>
        <Text style={s.orderNumber}>Order {order.id}</Text>
        {order.lines.map((line) => <View key={`${line.product.id}-${line.color}-${line.size}`} style={s.orderProduct}><View style={s.orderImageWrap}><Image source={lineImage(line)} contentFit="contain" style={s.orderImage} /></View><View style={s.orderCopy}><Text style={s.optionTitle}>{line.product.name}</Text><Text style={s.optionSubtitle}>{line.color} · Size {line.size} · Qty {line.quantity}</Text><Text style={s.summaryValue}>{currencyUGX((line.product.salePrice ?? line.product.price) * line.quantity)}</Text></View></View>)}
        <View style={s.divider} /><SummaryLine label="Total" value={currencyUGX(order.total)} bold />
        <Pressable accessibilityRole="button" onPress={onDetails} style={s.detailsLink}><Text style={s.linkText}>View details</Text><Ionicons name="arrow-forward" size={17} color="#0067FF" /></Pressable>
      </View>
      <Pressable accessibilityRole="button" onPress={onContinue} style={s.primaryButton}><Text style={s.primaryText}>Continue Shopping</Text></Pressable>
    </ScrollView>
  </SafeAreaView>;
}

function OrderDetailsScreen({ order, onBack }: { order: CheckoutOrder; onBack: () => void }) {
  return <SafeAreaView style={s.safe} edges={['top']}>
    <View style={s.header}><Pressable accessibilityRole="button" onPress={onBack} style={s.back}><Ionicons name="arrow-back" size={22} color="#171717" /></Pressable><Text style={s.headerTitle}>Order details</Text><View style={s.back} /></View>
    <ScrollView contentContainerStyle={s.body}>
      <Text style={s.successTitle}>Order {order.id}</Text>
      {order.lines.map((line) => <View key={`${line.product.id}-${line.color}-${line.size}`} style={s.orderProduct}><View style={s.orderImageWrap}><Image source={lineImage(line)} contentFit="contain" style={s.orderImage} /></View><View style={s.orderCopy}><Text style={s.optionTitle}>{line.product.name}</Text><Text style={s.optionSubtitle}>{line.color} · Size {line.size} · Qty {line.quantity}</Text><Text style={s.summaryValue}>{currencyUGX((line.product.salePrice ?? line.product.price) * line.quantity)}</Text></View></View>)}
      <View style={s.summary}><Text style={s.summaryTitle}>Delivery</Text><Text style={s.optionTitle}>{order.delivery.addressLabel}</Text>{order.delivery.street ? <Text style={s.optionSubtitle}>{order.delivery.street}</Text> : null}{order.delivery.recipientName ? <Text style={s.optionSubtitle}>Recipient: {order.delivery.recipientName} · {order.delivery.recipientPhone}</Text> : null}<View style={s.divider} /><SummaryLine label="Products" value={currencyUGX(order.subtotal)} />{order.discount > 0 && <SummaryLine label="Discount" value={`−${currencyUGX(order.discount)}`} green />}<SummaryLine label="Delivery" value={currencyUGX(order.deliveryFee)} bold /><SummaryLine label="Total" value={currencyUGX(order.total)} bold /><Text style={s.optionSubtitle}>{order.paymentStatus === 'due_on_delivery' ? 'Payment due on delivery' : order.paymentStatus === 'test_approved' ? 'Simulated test approval · no money collected' : 'Payment received'}</Text></View>
    </ScrollView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' }, fill: { flex: 1 }, header: { height: 58, paddingHorizontal: 17, borderBottomWidth: 1, borderBottomColor: '#F0F0ED', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, back: { width: 42, height: 42, alignItems: 'flex-start', justifyContent: 'center' }, headerTitle: { fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 28, color: '#171717' },
  body: { padding: 18, gap: 15, paddingBottom: 26 }, testBanner: { minHeight: 39, paddingHorizontal: 11, borderRadius: 11, backgroundColor: '#EEF5FF', flexDirection: 'row', alignItems: 'center', gap: 8 }, testBannerText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 17, color: '#164DA0' }, sectionTitle: { marginTop: 5, fontFamily: 'Inter_700Bold', fontSize: 18, lineHeight: 24, color: '#171717' }, methodButton: { minHeight: 66, paddingHorizontal: 13, borderRadius: 15, borderWidth: 1, borderColor: '#E5E5E1', flexDirection: 'row', alignItems: 'center', gap: 11 }, methodIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F4F3F0', alignItems: 'center', justifyContent: 'center' }, methodTitle: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' },
  summary: { padding: 15, borderRadius: 17, backgroundColor: '#F7F8F3', gap: 12 }, summaryTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, lineHeight: 24, color: '#171717', marginBottom: 2 }, summaryLine: { minHeight: 24, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }, summaryLabel: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 21, color: '#55585C' }, summaryValue: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 21, color: '#171717' }, bold: { fontFamily: 'Inter_700Bold', fontSize: 16, lineHeight: 22, color: '#171717' }, greenText: { color: '#358047' }, divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#DCDDD7', marginVertical: 1 }, deliverySummary: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, deliveryText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#55585C' }, linesPreview: { gap: 5 }, previewLine: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: '#777A7E' },
  footer: { paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F0F0ED', backgroundColor: '#FFFFFF', gap: 8 }, primaryButton: { minHeight: 54, paddingHorizontal: 16, borderRadius: 28, backgroundColor: '#BDFF5F', alignItems: 'center', justifyContent: 'center' }, primaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717', textAlign: 'center' }, disabled: { opacity: 0.55 }, secondaryButton: { minHeight: 50, borderRadius: 26, borderWidth: 1, borderColor: '#DADDE2', alignItems: 'center', justifyContent: 'center' }, secondaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 21, color: '#171717' }, error: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, color: '#A14A22' },
  formBody: { flexGrow: 1, padding: 19, gap: 14, paddingBottom: 28 }, formTitle: { fontFamily: 'Inter_700Bold', fontSize: 23, lineHeight: 30, color: '#171717', textAlign: 'center', marginTop: 12 }, formCaption: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: '#686B6F', textAlign: 'center', marginBottom: 9 }, phoneRow: { flexDirection: 'row', gap: 10 }, countryCode: { minHeight: 55, width: 112, borderWidth: 1, borderColor: '#DFE0DD', borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, countryFlag: { fontSize: 19 }, countryText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#171717' }, phoneInput: { flex: 1, minHeight: 55, paddingHorizontal: 14, borderWidth: 1, borderColor: '#DFE0DD', borderRadius: 13, color: '#171717', fontFamily: 'Inter_400Regular', fontSize: 16 }, textButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center' }, linkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 21, color: '#0067FF' },
  testNotice: { padding: 11, borderRadius: 12, backgroundColor: '#FFF7E7', fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 19, color: '#7B4B10' }, cardPreview: { minHeight: 164, padding: 17, borderRadius: 18, backgroundColor: '#20242A', justifyContent: 'space-between' }, cardPreviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, cardPreviewNumber: { fontFamily: 'Inter_600SemiBold', fontSize: 17, letterSpacing: 1, color: '#FFFFFF' }, cardPreviewBrand: { fontFamily: 'Inter_700Bold', fontSize: 18, color: '#FFFFFF', fontStyle: 'italic' }, cardPreviewBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }, cardPreviewHolder: { flex: 1 }, cardPreviewCaption: { fontFamily: 'Inter_500Medium', fontSize: 9, letterSpacing: 0.8, color: '#B9BEC3', marginBottom: 3 }, cardPreviewValue: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#FFFFFF', letterSpacing: 0.3 }, input: { flex: 1, minHeight: 54, paddingHorizontal: 14, borderWidth: 1, borderColor: '#DFE0DD', borderRadius: 13, color: '#171717', fontFamily: 'Inter_400Regular', fontSize: 16 }, halfInput: { minWidth: 0 },
  waitingBody: { flexGrow: 1, padding: 21, paddingTop: 60, gap: 17, alignItems: 'stretch' }, waitIcon: { width: 74, height: 74, borderRadius: 38, backgroundColor: '#F0F8E4', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 5 }, waitAmount: { fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30, color: '#171717', textAlign: 'center' }, spinner: { marginTop: 10 },
  scrim: { flex: 1, backgroundColor: 'rgba(20,22,24,0.35)' }, sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 11, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: '#FFFFFF', gap: 10 }, sheetTop: { height: 30, alignItems: 'center', justifyContent: 'center' }, handle: { width: 39, height: 4, borderRadius: 3, backgroundColor: '#D7D7D3' }, closeButton: { position: 'absolute', right: 0, width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }, sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, lineHeight: 27, color: '#171717', marginBottom: 3 }, optionRow: { minHeight: 66, paddingHorizontal: 11, borderWidth: 1, borderColor: '#E6E6E2', borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 11 }, optionIcon: { width: 41, height: 41, borderRadius: 21, backgroundColor: '#F5F4F1', alignItems: 'center', justifyContent: 'center' }, optionCopy: { flex: 1, gap: 2 }, optionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 21, color: '#171717' }, optionSubtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: '#777A7E' }, radio: { width: 21, height: 21, borderRadius: 11, borderWidth: 1.5, borderColor: '#8D9093', alignItems: 'center', justifyContent: 'center' }, radioSelected: { borderColor: '#0067FF' }, radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#0067FF' },
  successBody: { flexGrow: 1, paddingHorizontal: 21, paddingTop: 45, paddingBottom: 30, alignItems: 'stretch', gap: 16 }, successCheck: { width: 94, height: 94, borderRadius: 48, backgroundColor: '#BDFF5F', alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }, successTitle: { fontFamily: 'Inter_700Bold', fontSize: 25, lineHeight: 32, color: '#171717', textAlign: 'center' }, successMessage: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: '#686B6F', textAlign: 'center', marginBottom: 4 }, orderCard: { padding: 15, borderRadius: 18, backgroundColor: '#F7F6F3', gap: 12 }, orderNumber: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#777A7E' }, orderProduct: { flexDirection: 'row', alignItems: 'center', gap: 11 }, orderImageWrap: { width: 68, height: 73, borderRadius: 12, backgroundColor: '#ECEAE5', alignItems: 'center', justifyContent: 'center' }, orderImage: { width: '90%', height: '90%' }, orderCopy: { flex: 1, gap: 3 }, detailsLink: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
});

