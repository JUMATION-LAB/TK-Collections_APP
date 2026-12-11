import Ionicons from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { sellerContact as fallbackSellerContact } from '@/data/seller-contact';
import type { SellerContact } from '@/data/storefront-settings';
import { calculateDeliveryPricing, type DeliveryCoordinates } from '@/data/delivery-zones';
import type { Product } from '@/data/catalog';
import type { PurchaseLine } from '@/components/home/product-detail';
import { LOCATION_FALLBACK_LABEL, LocationPicker, type ConfirmedDeliveryPoint } from '@/components/home/location-picker';
import { usePlaceSearch } from '@/hooks/use-place-search';

export type DeliverySelection = {
  areaName: string;
  isUnlisted: boolean;
  coordinates: DeliveryCoordinates | null;
  addressLabel: string;
  street: string;
  recipientName: string;
  recipientPhone: string;
};

type DeliveryDetailsProps = {
  mode: 'product' | 'cart';
  productLine: PurchaseLine | null;
  cart: PurchaseLine[];
  delivery: DeliverySelection | null;
  sellerContact?: SellerContact;
  onBack: () => void;
  onContinue: (selection: DeliverySelection) => void;
};

const currencyUGX = (value: number) => `UGX ${value.toLocaleString('en-UG')}`;
const lineImage = (line: PurchaseLine) => line.product.variants.find((variant) => variant.color === line.color)?.images[0] ?? line.product.image;

export function DeliveryDetailsScreen({ mode, productLine, cart, delivery, sellerContact = fallbackSellerContact, onBack, onContinue }: DeliveryDetailsProps) {
  const [recipientOpen, setRecipientOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [street, setStreet] = useState(delivery?.street ?? '');
  const [confirmedPoint, setConfirmedPoint] = useState<ConfirmedDeliveryPoint | null>(() => delivery?.coordinates && delivery.addressLabel ? { coordinates: delivery.coordinates, addressLabel: delivery.addressLabel, areaName: delivery.areaName } : null);
  const [locationUnlisted, setLocationUnlisted] = useState(delivery?.isUnlisted ?? false);
  const [savedPoint, setSavedPoint] = useState<ConfirmedDeliveryPoint | null>(confirmedPoint);
  const placeSearch = usePlaceSearch();
  const [recipientName, setRecipientName] = useState(delivery?.recipientName ?? '');
  const [recipientPhone, setRecipientPhone] = useState(delivery?.recipientPhone ?? '');
  const [saving, setSaving] = useState(false);
  const submitLock = useRef(false);
  const pricing = confirmedPoint ? calculateDeliveryPricing(confirmedPoint.coordinates) : null;
  const quoted = locationUnlisted || !!pricing?.quoteRequired;
  const usesLandmarkNote = confirmedPoint?.addressLabel === LOCATION_FALLBACK_LABEL;
  const displayAddress = usesLandmarkNote && street.trim() ? street.trim() : confirmedPoint?.addressLabel;
  const areaName = confirmedPoint?.areaName || displayAddress || (locationUnlisted ? street.trim() || 'Location unlisted' : '');
  const selectPlace = (place: { coordinates: DeliveryCoordinates; label: string; areaName: string }) => {
    setConfirmedPoint({ coordinates: place.coordinates, addressLabel: place.label, areaName: place.areaName });
    setSavedPoint({ coordinates: place.coordinates, addressLabel: place.label, areaName: place.areaName });
    setLocationUnlisted(false);
    setStreet('');
    placeSearch.clear();
  };
  const selectProductSummary = (line: PurchaseLine) => (
    <View key={`${line.product.id}-${line.color}-${line.size}`} style={styles.summaryLine}>
      <Image source={lineImage(line)} contentFit="contain" style={styles.summaryImage} />
      <View style={styles.summaryCopy}>
        <Text numberOfLines={1} style={styles.summaryName}>{line.product.name}</Text>
        <Text style={styles.muted}>{line.color} · {line.size} · Qty {line.quantity}</Text>
      </View>
      <Text style={styles.summaryPrice}>{currencyUGX((line.product.salePrice ?? line.product.price) * line.quantity)}</Text>
    </View>
  );

  const continueToCart = () => {
    if (submitLock.current || (!confirmedPoint && !locationUnlisted)) return;
    submitLock.current = true;
    setSaving(true);
    onContinue({ areaName: areaName.trim(), isUnlisted: locationUnlisted, coordinates: confirmedPoint?.coordinates ?? null, addressLabel: displayAddress ?? (street.trim() || 'Location unlisted'), street: street.trim(), recipientName: recipientName.trim(), recipientPhone: recipientPhone.trim() });
  };
  const saveRecipient = () => setRecipientOpen(false);
  const whatsappUrl = `https://wa.me/${sellerContact.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi TK-Collections, I need a delivery quote for ${areaName || 'my area'}.`)}`;

  if (pickerOpen) return <LocationPicker initialPoint={confirmedPoint ?? savedPoint} sellerContact={sellerContact} onClose={() => setPickerOpen(false)} onConfirm={(point) => { setConfirmedPoint(point); setSavedPoint(point); setLocationUnlisted(false); setStreet(''); placeSearch.clear(); setPickerOpen(false); }} />;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={recipientOpen ? () => setRecipientOpen(false) : onBack} style={styles.back}><Ionicons name="arrow-back" size={22} color="#171717" /></Pressable>
          <Text style={styles.headerTitle}>{recipientOpen ? 'Add a recipient' : 'Delivery details'}</Text>
          <View style={styles.back} />
        </View>

        {recipientOpen ? (
          <View style={styles.recipientPage}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.recipientBody}>
              <View style={styles.inputWrap}><Ionicons name="person-outline" size={20} color="#6E7175" /><TextInput accessibilityLabel="Recipient name" value={recipientName} onChangeText={setRecipientName} placeholder="Recipient name" placeholderTextColor="#999B9F" style={styles.input} autoComplete="name" returnKeyType="next" /></View>
              <View style={styles.phoneRow}><View style={styles.countryPrefix}><Text style={styles.flag}>🇺🇬</Text><Text style={styles.prefixText}>+256</Text></View><TextInput accessibilityLabel="Recipient phone number" value={recipientPhone} onChangeText={(value) => setRecipientPhone(value.replace(/\D/g, '').slice(0, 9))} placeholder="Phone number" placeholderTextColor="#999B9F" style={[styles.input, styles.phoneInput]} keyboardType="phone-pad" autoComplete="tel" returnKeyType="done" /></View>
              <Text style={styles.privacyNote}>Recipient details are optional and will only be used to coordinate delivery.</Text>
            </ScrollView>
            <View style={styles.footer}><Pressable accessibilityRole="button" onPress={saveRecipient} style={styles.primaryButton}><Text style={styles.primaryText}>Save</Text></Pressable></View>
          </View>
        ) : (
          <>
            <ScrollView keyboardShouldPersistTaps="always" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'} showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
              <View style={styles.orderSummary}>
                <View style={styles.summaryHeading}><Text style={styles.deliverySectionTitle}>Your order</Text><Text style={styles.deliverySecondary}>{mode === 'product' ? 'Selected item' : `${cart.reduce((sum, line) => sum + line.quantity, 0)} item${cart.reduce((sum, line) => sum + line.quantity, 0) === 1 ? '' : 's'} in your cart`}</Text></View>
                {productLine ? selectProductSummary(productLine) : cart.length > 0 ? cart.map(selectProductSummary) : <Text style={styles.muted}>Choose a delivery area for your cart.</Text>}
              </View>

              <View style={styles.section}>
                <Text style={styles.deliverySectionTitle}>Delivery address</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Choose delivery location on map" onPress={() => setPickerOpen(true)} style={styles.fieldWrap}>
                  <View style={styles.addressCopy}><Text style={styles.addressPrimary}>{displayAddress ?? 'Choose your delivery location'}</Text><Text style={styles.addressSecondary}>{confirmedPoint ? (confirmedPoint.areaName || 'Delivery pin confirmed') : 'Tap the pin to select an address'}</Text></View>
                  <Ionicons name="location-outline" size={21} color="#171717" />
                </Pressable>
                {(confirmedPoint || locationUnlisted) && <View style={styles.deliveryFee}><Text style={styles.feeLabel}>{quoted ? 'Delivery fee: Quote required' : 'Delivery fee'}</Text>{pricing?.feeUgx !== null && pricing?.feeUgx !== undefined ? <Text style={styles.feeValue}>{currencyUGX(pricing.feeUgx)}</Text> : null}</View>}
                {quoted && <View style={styles.quoteBox}>
                  <Text style={styles.quoteMessage}>Contact TK-Collections for a delivery quote</Text>
                  <View style={styles.contactActions}>
                    <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(whatsappUrl); }} style={styles.contactButton}><Ionicons name="logo-whatsapp" size={17} color="#171717" /><Text style={styles.contactText}>WhatsApp</Text></Pressable>
                    <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(`tel:${sellerContact.phone}`); }} style={styles.contactButton}><Ionicons name="call-outline" size={17} color="#171717" /><Text style={styles.contactText}>Call</Text></Pressable>
                  </View>
                  <Text style={styles.quoteFootnote}>Payment is held until your delivery fee is confirmed.</Text>
                </View>}
                <TextInput accessibilityLabel={usesLandmarkNote ? 'Landmark note' : 'Street, building, or nearby landmark'} value={usesLandmarkNote ? street : placeSearch.query || street} onChangeText={(value) => { setStreet(value); if (!usesLandmarkNote) { setLocationUnlisted(false); placeSearch.setQuery(value); } }} placeholder={usesLandmarkNote ? 'Add a nearby landmark note' : 'Street, building, or nearby landmark'} placeholderTextColor="#999B9F" style={[styles.textField, styles.addressInput]} returnKeyType={usesLandmarkNote ? 'done' : 'search'} />
                {!usesLandmarkNote && placeSearch.query.trim().length >= 3 && <View style={styles.areaList}>
                  {placeSearch.loading && <Text style={styles.searchStatus}>Searching nearby places…</Text>}
                  {!placeSearch.loading && placeSearch.error && <View style={styles.searchRetryRow}><Text style={styles.searchStatus}>Could not reach address search.</Text><Pressable accessibilityRole="button" onPress={placeSearch.retry}><Text style={styles.retryLabel}>Retry</Text></Pressable></View>}
                  {!placeSearch.loading && !placeSearch.error && placeSearch.results.length === 0 && <View style={styles.searchRetryRow}><Text style={styles.searchStatus}>No matching places found.</Text><Pressable accessibilityRole="button" onPress={placeSearch.retry}><Text style={styles.retryLabel}>Retry</Text></Pressable></View>}
                  <ScrollView keyboardShouldPersistTaps="always" nestedScrollEnabled style={styles.areaScroll}>
                    {placeSearch.results.map((place) => <Pressable key={place.id} onPress={() => selectPlace(place)} style={styles.areaOption}><View style={styles.suggestionCopy}><Text style={styles.areaName}>{place.primary}</Text><Text style={styles.addressSecondary}>{place.secondary}</Text></View><Ionicons name="location-outline" size={17} color="#55585C" /></Pressable>)}
                  </ScrollView>
                  <Text style={styles.attribution}>Geoapify · © OpenStreetMap contributors</Text>
                </View>}
                <Pressable accessibilityRole="button" onPress={() => { setLocationUnlisted(true); setConfirmedPoint(null); placeSearch.clear(); }} style={styles.unlistedLink}><Text style={styles.unlistedLinkText}>Location unlisted? Contact TK-Collections</Text><Ionicons name="chevron-forward" size={16} color="#171717" /></Pressable>
              </View>

              <Pressable accessibilityRole="button" onPress={() => setRecipientOpen(true)} style={styles.recipientLink}>
                <View style={styles.recipientIcon}><Ionicons name="gift-outline" size={19} color="#171717" /></View>
                <View style={styles.recipientCopy}><Text style={styles.recipientTitle}>{recipientName ? `Sending to ${recipientName}` : 'Sending to someone else?'}</Text><Text style={styles.deliverySecondary}>{recipientName ? `${recipientPhone ? `+256 ${recipientPhone}` : 'Recipient details saved'}` : 'Add their details for the rider'}</Text></View>
                <Ionicons name="chevron-forward" size={18} color="#777A7E" />
              </Pressable>
            </ScrollView>
            <View style={styles.footer}><Pressable accessibilityRole="button" disabled={(!confirmedPoint && !locationUnlisted) || saving} onPress={continueToCart} style={[styles.primaryButton, ((!confirmedPoint && !locationUnlisted) || saving) && styles.disabled]}><Text style={styles.primaryText}>{saving ? 'Continuing…' : 'Continue to Cart'}</Text></Pressable></View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type CartScreenProps = {
  cart: PurchaseLine[];
  delivery: DeliverySelection | null;
  onChooseDelivery: () => void;
  onCheckout: () => void;
  onSetQuantity: (line: PurchaseLine, quantity: number) => void;
  onOpenProduct: (product: Product) => void;
  sellerContact?: SellerContact;
};

export function CartScreen({ cart, delivery, sellerContact = fallbackSellerContact, onChooseDelivery, onCheckout, onSetQuantity, onOpenProduct }: CartScreenProps) {
  const discount = cart.reduce((sum, line) => sum + Math.max(0, line.product.price - (line.product.salePrice ?? line.product.price)) * line.quantity, 0);
  const subtotal = cart.reduce((sum, line) => sum + (line.product.salePrice ?? line.product.price) * line.quantity, 0);
  const pricing = delivery?.coordinates ? calculateDeliveryPricing(delivery.coordinates) : null;
  const quoteRequired = !!delivery && (delivery.isUnlisted || !pricing || pricing.quoteRequired);
  const whatsappUrl = `https://wa.me/${sellerContact.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi TK-Collections, please quote delivery to ${delivery?.addressLabel || delivery?.areaName || 'my location'}.`)}`;
  return (
    <SafeAreaView style={styles.cartScreen} edges={['top']}>
      <View style={styles.cartHeader}><Text style={styles.cartTitle}>Your Cart</Text><Text style={styles.muted}>{cart.reduce((sum, line) => sum + line.quantity, 0)} items</Text></View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.cartBody}>
        {cart.length ? cart.map((line) => (
          <View key={`${line.product.id}-${line.color}-${line.size}`} style={styles.cartItem}>
            <Pressable accessibilityRole="button" onPress={() => onOpenProduct(line.product)} style={styles.cartImageWrap}><Image source={lineImage(line)} contentFit="contain" style={styles.cartImage} /></Pressable>
            <View style={styles.cartItemCopy}>
              <Pressable accessibilityRole="button" onPress={() => onOpenProduct(line.product)}><Text numberOfLines={1} style={styles.cartItemName}>{line.product.name}</Text></Pressable>
              <Text style={styles.muted}>{line.color} · Size {line.size}</Text>
              <Text style={styles.cartLinePrice}>{currencyUGX((line.product.salePrice ?? line.product.price) * line.quantity)}</Text>
              <View style={styles.cartStepper}><Pressable accessibilityLabel={`Remove one ${line.product.name}`} onPress={() => onSetQuantity(line, line.quantity - 1)} style={styles.stepButton}><Text style={styles.stepText}>−</Text></Pressable><Text style={styles.stepCount}>{line.quantity}</Text><Pressable accessibilityLabel={`Add one ${line.product.name}`} onPress={() => onSetQuantity(line, line.quantity + 1)} style={styles.stepButton}><Text style={styles.stepText}>+</Text></Pressable></View>
            </View>
          </View>
        )) : <View style={styles.emptyCart}><Ionicons name="bag-outline" size={34} color="#777A7E" /><Text style={styles.emptyTitle}>Your cart is empty</Text><Text style={styles.muted}>Your next favorite is waiting.</Text></View>}
 
        {cart.length > 0 && <View style={styles.totals}>
          <Text style={styles.sectionTitle}>Order summary</Text>
          <View style={styles.totalLine}><Text style={styles.totalLabel}>Products</Text><Text style={styles.totalValue}>{currencyUGX(subtotal + discount)}</Text></View>
          {discount > 0 && <View style={styles.totalLine}><Text style={styles.discountLabel}>Discount</Text><Text style={styles.discountLabel}>−{currencyUGX(discount)}</Text></View>}
          <View style={styles.totalLine}>{quoteRequired ? <View style={styles.totalDeliveryCopy}><Text style={styles.quoteValue}>Delivery fee: Quote required</Text><Text style={styles.muted}>{delivery?.addressLabel || delivery?.areaName || 'Location unlisted'}</Text></View> : <><Text style={styles.totalLabel}>Delivery · {delivery?.addressLabel || delivery?.areaName || 'Choose an area'}</Text><Text style={styles.totalValue}>{pricing?.feeUgx !== null && pricing?.feeUgx !== undefined ? currencyUGX(pricing.feeUgx) : 'Not selected'}</Text></>}</View>
          {quoteRequired && <View style={styles.quoteBox}><Text style={styles.quoteFootnote}>Contact TK-Collections for a delivery quote. Payment is held until your delivery fee is confirmed.</Text><View style={styles.contactActions}><Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(whatsappUrl); }} style={styles.contactButton}><Ionicons name="logo-whatsapp" size={17} color="#171717" /><Text style={styles.contactText}>WhatsApp</Text></Pressable><Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(`tel:${sellerContact.phone}`); }} style={styles.contactButton}><Ionicons name="call-outline" size={17} color="#171717" /><Text style={styles.contactText}>Call</Text></Pressable></View></View>}
          <Pressable accessibilityRole="button" onPress={onChooseDelivery} style={styles.changeDelivery}><Ionicons name="location-outline" size={18} color="#171717" /><Text style={styles.changeDeliveryLabel}>{delivery ? 'Change delivery details' : 'Choose delivery area'}</Text><Ionicons name="chevron-forward" size={17} color="#777A7E" /></Pressable>
          <View style={[styles.totalLine, styles.merchandiseTotal]}><Text style={styles.grandLabel}>Order total</Text><Text style={styles.grandValue}>{!delivery ? 'Choose delivery' : quoteRequired || pricing?.feeUgx == null ? 'Pending quote' : currencyUGX(subtotal + pricing.feeUgx)}</Text></View>
          {!quoteRequired && pricing?.feeUgx != null && <Pressable accessibilityRole="button" onPress={onCheckout} style={styles.checkoutButton}><Text style={styles.checkoutText}>Checkout</Text><Ionicons name="arrow-forward" size={18} color="#171717" /></Pressable>}
          {!delivery && <Pressable accessibilityRole="button" onPress={onCheckout} style={styles.checkoutButton}><Text style={styles.checkoutText}>Checkout</Text><Ionicons name="arrow-forward" size={18} color="#171717" /></Pressable>}
          {quoteRequired && <View style={[styles.checkoutButton, styles.checkoutDisabled]}><Text style={styles.checkoutText}>Checkout after delivery quote</Text></View>}
        </View>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' }, fill: { flex: 1 },
  header: { minHeight: 58, paddingHorizontal: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#F0F0ED' },
  back: { width: 42, height: 42, justifyContent: 'center' }, headerTitle: { fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 28, color: '#171717' },
  body: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 18, gap: 16 },
  orderSummary: { padding: 13, borderRadius: 17, backgroundColor: '#F7F6F3', gap: 9 }, summaryHeading: { gap: 2 },
  sectionTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, lineHeight: 22, color: '#171717' }, deliverySectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 24, color: '#171717' }, deliverySecondary: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#777A7E' }, muted: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17, color: '#777A7E' },
  summaryLine: { flexDirection: 'row', alignItems: 'center', gap: 10 }, summaryImage: { width: 48, height: 48, borderRadius: 10, backgroundColor: '#ECEAE5' }, summaryCopy: { flex: 1, gap: 2 }, summaryName: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#171717' }, summaryPrice: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#171717' },
  section: { gap: 9 }, fieldWrap: { minHeight: 55, paddingVertical: 10, borderWidth: 1, borderColor: '#E1E1DE', borderRadius: 13, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9 }, addressCopy: { flex: 1, gap: 3 }, addressPrimary: { fontFamily: 'Inter_500Medium', fontSize: 16, lineHeight: 22, color: '#171717' }, addressSecondary: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#777A7E' },
  areaList: { borderWidth: 1, borderColor: '#E4E4E0', borderRadius: 13, overflow: 'hidden', backgroundColor: '#FFFFFF' }, areaScroll: { maxHeight: 184 }, areaOption: { minHeight: 45, paddingVertical: 8, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EAEAE7' }, suggestionCopy: { flex: 1, gap: 2 }, areaName: { fontFamily: 'Inter_500Medium', fontSize: 16, lineHeight: 22, color: '#171717' }, searchRetryRow: { minHeight: 38, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, searchStatus: { flex: 1, paddingVertical: 8, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#777A7E' }, retryLabel: { paddingHorizontal: 8, paddingVertical: 7, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: '#0067FF' }, attribution: { paddingHorizontal: 12, paddingVertical: 6, fontFamily: 'Inter_400Regular', fontSize: 9, color: '#85878B' }, unlistedLink: { minHeight: 46, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#E7E6E2', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 3, marginTop: 2 }, unlistedLinkText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: '#171717' },
  deliveryFee: { minHeight: 44, paddingHorizontal: 3, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, feeLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#55585C' }, feeValue: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' }, quoteValue: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#A14A22' },
  textField: { minWidth: 0, minHeight: 54, flexShrink: 1, paddingHorizontal: 13, paddingVertical: 12, borderWidth: 1, borderColor: '#E1E1DE', borderRadius: 13, color: '#171717', fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22 }, addressInput: { marginTop: 1 }, quoteBox: { padding: 12, gap: 9, borderRadius: 14, backgroundColor: '#FFF8ED' }, quoteMessage: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: '#171717' }, contactActions: { flexDirection: 'row', gap: 9 }, contactButton: { minHeight: 42, paddingHorizontal: 12, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E0D6', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, contactText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: '#171717' }, quoteFootnote: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#777A7E' },
  recipientLink: { minHeight: 60, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }, recipientIcon: { width: 38, height: 38, borderRadius: 20, backgroundColor: '#F5F4F1', alignItems: 'center', justifyContent: 'center' }, recipientCopy: { flex: 1, gap: 2 }, recipientTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' },
  footer: { paddingHorizontal: 18, paddingTop: 9, paddingBottom: 10, borderTopWidth: 1, borderTopColor: '#F0F0ED', backgroundColor: '#FFFFFF' }, primaryButton: { minHeight: 54, borderRadius: 27, backgroundColor: '#BDFF5F', alignItems: 'center', justifyContent: 'center' }, primaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' }, disabled: { opacity: 0.45 },
  recipientPage: { flex: 1 }, recipientBody: { paddingHorizontal: 20, paddingTop: 23, gap: 14 }, inputWrap: { minHeight: 56, borderWidth: 1, borderColor: '#D9D9D5', borderRadius: 13, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }, input: { flex: 1, minHeight: 52, fontFamily: 'Inter_400Regular', fontSize: 15, color: '#171717' }, phoneRow: { flexDirection: 'row', gap: 9 }, countryPrefix: { minHeight: 53, width: 104, borderRadius: 12, borderWidth: 1, borderColor: '#D9D9D5', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, flag: { fontSize: 19 }, prefixText: { fontFamily: 'Inter_500Medium', fontSize: 14, color: '#171717' }, phoneInput: { minHeight: 53, paddingHorizontal: 13, borderRadius: 12, borderWidth: 1, borderColor: '#D9D9D5' }, privacyNote: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18, color: '#777A7E' },
  cartScreen: { flex: 1, backgroundColor: '#FFFFFF' }, cartHeader: { paddingHorizontal: 19, paddingTop: 8, paddingBottom: 12, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }, cartTitle: { fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30, color: '#171717' }, cartBody: { paddingHorizontal: 18, paddingBottom: 110, gap: 13 }, cartItem: { flexDirection: 'row', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#EFEFEB' }, cartImageWrap: { width: 104, height: 112, borderRadius: 15, backgroundColor: '#F6F4F0', alignItems: 'center', justifyContent: 'center' }, cartImage: { width: '90%', height: '90%' }, cartItemCopy: { flex: 1, justifyContent: 'center', gap: 4 }, cartItemName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#171717' }, cartLinePrice: { fontFamily: 'Inter_700Bold', fontSize: 15, color: '#171717' }, cartStepper: { alignSelf: 'flex-start', minHeight: 32, paddingHorizontal: 4, borderWidth: 1, borderColor: '#E2E2DE', borderRadius: 17, flexDirection: 'row', alignItems: 'center', gap: 9 }, stepButton: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }, stepText: { fontFamily: 'Inter_500Medium', fontSize: 18, color: '#171717' }, stepCount: { minWidth: 12, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#171717' },
  totals: { marginTop: 9, padding: 15, borderRadius: 17, backgroundColor: '#F7F6F3', gap: 12 }, totalLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, totalDeliveryCopy: { flex: 1, gap: 3 }, totalLabel: { fontFamily: 'Inter_400Regular', fontSize: 13, color: '#55585C', flex: 1 }, totalValue: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#171717' }, discountLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, color: '#358047' }, changeDelivery: { minHeight: 44, borderTopWidth: 1, borderTopColor: '#E5E4DF', borderBottomWidth: 1, borderBottomColor: '#E5E4DF', flexDirection: 'row', alignItems: 'center', gap: 8 }, changeDeliveryLabel: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#171717' }, merchandiseTotal: { paddingTop: 1 }, grandLabel: { fontFamily: 'Inter_700Bold', fontSize: 14, color: '#171717' }, grandValue: { fontFamily: 'Inter_700Bold', fontSize: 15, color: '#171717' }, currencyNote: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 16, color: '#777A7E' }, checkoutButton: { minHeight: 52, marginTop: 2, borderRadius: 27, backgroundColor: '#BDFF5F', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }, checkoutText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' }, checkoutDisabled: { backgroundColor: '#EEEDEA', opacity: 0.8 },
  emptyCart: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: 8 }, emptyTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, color: '#171717' },
});
