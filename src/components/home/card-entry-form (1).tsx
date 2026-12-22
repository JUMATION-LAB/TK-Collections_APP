import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { CHECKOUT_TEST_MODE } from '@/components/home/checkout-service';
import { saveTestCard, type SavedPaymentCard } from '@/components/home/payment-methods';
import Ionicons from '@react-native-vector-icons/ionicons';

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

export function CardEntryForm({ onBack, onSaved }: { onBack: () => void; onSaved: (card: SavedPaymentCard) => void }) {
  const [cardholder, setCardholder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [securityCode, setSecurityCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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

  const addCard = async () => {
    if (!CHECKOUT_TEST_MODE) {
      setError('Card saving is unavailable until TK-Collections configures a secure payment provider.');
      return;
    }
    const digits = cardNumber.replace(/\D/g, '');
    if (!isValidVisaCardNumber(digits)) {
      setError('Enter a valid Visa card number. Check the digits and try again.');
      return;
    }
    if (!cardholder.trim() || digits !== '4242424242424242' || !/^\d{2}\/\d{2}$/.test(expiry) || !/^\d{3,4}$/.test(securityCode)) {
      setError('Test mode accepts the sample Visa 4242 4242 4242 4242, a future MM/YY, and a 3-digit test code.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const saved = await saveTestCard({ id: `testcard_${Date.now().toString(36)}`, brand: 'Visa', last4: digits.slice(-4), reference: `testcard_${Date.now().toString(36)}`, cardholder: cardholder.trim() });
      setCardNumber('');
      setExpiry('');
      setSecurityCode('');
      onSaved(saved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The test card could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Text style={styles.title}>Add new card</Text>
      {CHECKOUT_TEST_MODE ? <Text style={styles.notice}>TEST CARD ONLY · Card details stay in this screen and are discarded after adding. Do not enter a real card.</Text> : <Text style={styles.notice}>Secure card entry is provided by the configured payment service.</Text>}
      <View style={styles.cardPreview}>
        <View style={styles.cardTop}><Ionicons name="card" size={23} color="#BDFF5F" /><Text style={styles.brand}>VISA</Text></View>
        <Text style={styles.number}>{cardNumber || '••••  ••••  ••••  ••••'}</Text>
        <View style={styles.cardBottom}>
          <View style={styles.holder}><Text style={styles.caption}>CARDHOLDER</Text><Text numberOfLines={1} style={styles.value}>{cardholder.trim() || 'YOUR NAME'}</Text></View>
          <View><Text style={styles.caption}>VALID THRU</Text><Text style={styles.value}>{expiry || 'MM/YY'}</Text></View>
        </View>
      </View>
      <TextInput accessibilityLabel="Cardholder name" value={cardholder} onChangeText={setCardholder} placeholder="Cardholder name" placeholderTextColor="#898B8F" style={styles.input} autoCapitalize="words" />
      <TextInput accessibilityLabel="Card number" value={cardNumber} onChangeText={updateCardNumber} placeholder="Card number" placeholderTextColor="#898B8F" keyboardType="number-pad" style={styles.input} maxLength={23} />
      <View style={styles.row}>
        <TextInput accessibilityLabel="Expiry date" value={expiry} onChangeText={(value) => { const digits = value.replace(/\D/g, '').slice(0, 4); setExpiry(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits); }} placeholder="MM/YY" placeholderTextColor="#898B8F" style={[styles.input, styles.half]} maxLength={5} />
        <TextInput accessibilityLabel="Security code" value={securityCode} onChangeText={(value) => setSecurityCode(value.replace(/\D/g, '').slice(0, 4))} placeholder="CVC" placeholderTextColor="#898B8F" keyboardType="number-pad" style={[styles.input, styles.half]} maxLength={4} />
      </View>
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void addCard()} style={[styles.primary, busy && styles.dim]}>{busy ? <ActivityIndicator color="#171717" /> : <Text style={styles.primaryText}>Add card</Text>}</Pressable>
      <Pressable accessibilityRole="button" onPress={onBack} style={styles.backButton}><Text style={styles.backText}>Back</Text></Pressable>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, padding: 19, gap: 14, paddingBottom: 30 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 23, lineHeight: 30, color: '#171717', textAlign: 'center', marginTop: 10 },
  notice: { padding: 11, borderRadius: 12, backgroundColor: '#FFF7E7', fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 19, color: '#7B4B10' },
  cardPreview: { minHeight: 164, padding: 17, borderRadius: 18, backgroundColor: '#20242A', justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontFamily: 'Inter_700Bold', fontSize: 18, color: '#FFFFFF', fontStyle: 'italic' },
  number: { fontFamily: 'Inter_600SemiBold', fontSize: 17, letterSpacing: 1, color: '#FFFFFF' },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 },
  holder: { flex: 1 },
  caption: { fontFamily: 'Inter_500Medium', fontSize: 9, letterSpacing: 0.8, color: '#B9BEC3', marginBottom: 3 },
  value: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#FFFFFF', letterSpacing: 0.3 },
  input: { flex: 1, minHeight: 54, paddingHorizontal: 14, borderWidth: 1, borderColor: '#DFE0DD', borderRadius: 13, color: '#171717', fontFamily: 'Inter_400Regular', fontSize: 16 },
  row: { flexDirection: 'row', gap: 10 },
  half: { minWidth: 0 },
  error: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, color: '#A14A22' },
  primary: { minHeight: 54, paddingHorizontal: 16, borderRadius: 28, backgroundColor: '#BDFF5F', alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717', textAlign: 'center' },
  dim: { opacity: 0.55 },
  backButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  backText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#0067FF' },
});
