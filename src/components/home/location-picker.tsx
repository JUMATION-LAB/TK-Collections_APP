import Ionicons from '@react-native-vector-icons/ionicons';
import * as Location from 'expo-location';
import MapView, { type Region } from 'react-native-maps';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { calculateDeliveryPricing, type DeliveryCoordinates } from '@/data/delivery-zones';
import { sellerContact as fallbackSellerContact } from '@/data/seller-contact';
import type { SellerContact } from '@/data/storefront-settings';
import { reverseGeocode, type PlaceResult } from '@/lib/places';
import { usePlaceSearch } from '@/hooks/use-place-search';

export type ConfirmedDeliveryPoint = {
  coordinates: DeliveryCoordinates;
  addressLabel: string;
  areaName: string;
};

export const LOCATION_FALLBACK_LABEL = 'Selected point on map';

// Map camera seed for the city only. Delivery rates use the separately configured seller origin.
const KAMPALA_MAP_START: DeliveryCoordinates = { latitude: 0.3476, longitude: 32.5825 };
const DEFAULT_MAP_DELTA = { latitudeDelta: 0.018, longitudeDelta: 0.018 };

type LocationPickerProps = {
  initialPoint: ConfirmedDeliveryPoint | null;
  sellerContact?: SellerContact;
  onClose: () => void;
  onConfirm: (point: ConfirmedDeliveryPoint) => void;
};

function coordinateLabelFallback() {
  return LOCATION_FALLBACK_LABEL;
}

function locationFixAge(timestamp: number) {
  return Math.max(0, Date.now() - timestamp);
}

export function LocationPicker({ initialPoint, sellerContact = fallbackSellerContact, onClose, onConfirm }: LocationPickerProps) {
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const mapRef = useRef<MapView>(null);
  const reverseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reverseController = useRef<AbortController | null>(null);
  const reverseRequest = useRef(0);
  const programmaticPoint = useRef<DeliveryCoordinates | null>(null);
  const manualMapGesture = useRef(false);
  const initialCoordinates = initialPoint?.coordinates ?? KAMPALA_MAP_START;
  const [candidate, setCandidate] = useState<ConfirmedDeliveryPoint>(() => initialPoint ?? {
    coordinates: KAMPALA_MAP_START,
    addressLabel: coordinateLabelFallback(),
    areaName: '',
  });
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupFailed, setLookupFailed] = useState(false);
  const [locating, setLocating] = useState(false);
  const [showUserLocation, setShowUserLocation] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const placeSearch = usePlaceSearch();
  const pricing = calculateDeliveryPricing(candidate.coordinates);
  const whatsappUrl = `https://wa.me/${sellerContact.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi TK-Collections, please quote delivery to ${candidate.addressLabel}.`)}`;

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const change = Keyboard.addListener('keyboardWillChangeFrame', (event) => {
      setKeyboardHeight(Math.max(0, screenHeight - event.endCoordinates.screenY));
    });
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardHeight(0));
    return () => { change.remove(); hide.remove(); };
  }, [screenHeight]);

  useEffect(() => () => {
    if (reverseTimer.current) clearTimeout(reverseTimer.current);
    reverseController.current?.abort();
    reverseRequest.current += 1;
  }, []);

  const resolveCoordinates = (coordinates: DeliveryCoordinates) => {
    manualMapGesture.current = false;
    setCandidate((current) => ({ ...current, coordinates, addressLabel: coordinateLabelFallback(), areaName: '' }));
    setLookingUp(true);
    setLookupFailed(false);
    if (reverseTimer.current) clearTimeout(reverseTimer.current);
    reverseController.current?.abort();
    const currentRequest = ++reverseRequest.current;
    reverseTimer.current = setTimeout(() => {
      const controller = new AbortController();
      reverseController.current = controller;
      void reverseGeocode(coordinates, controller.signal)
        .then((place) => {
          if (!controller.signal.aborted && reverseRequest.current === currentRequest) {
            setCandidate({ coordinates, addressLabel: place?.label || coordinateLabelFallback(), areaName: place?.areaName ?? '' });
          setLookupFailed(!place?.label);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted && reverseRequest.current === currentRequest) {
            setCandidate({ coordinates, addressLabel: coordinateLabelFallback(), areaName: '' });
            setLookupFailed(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted && reverseRequest.current === currentRequest) setLookingUp(false);
        });
    }, 250);
  };

  const updateAfterMapSettles = (region: Region) => {
    const coordinates = { latitude: region.latitude, longitude: region.longitude };
    const programmatic = programmaticPoint.current;
    if (programmatic && Math.abs(programmatic.latitude - coordinates.latitude) < 0.00001 && Math.abs(programmatic.longitude - coordinates.longitude) < 0.00001) {
      programmaticPoint.current = null;
      return;
    }
    if (programmatic && !manualMapGesture.current) return;
    programmaticPoint.current = null;
    resolveCoordinates(coordinates);
  };

  const moveTo = (coordinates: DeliveryCoordinates, place?: PlaceResult) => {
    if (reverseTimer.current) clearTimeout(reverseTimer.current);
    reverseController.current?.abort();
    reverseRequest.current += 1;
    manualMapGesture.current = false;
    setLocationMessage('');
    placeSearch.clear();
    if (place) {
      setLookupFailed(false);
      setCandidate({ coordinates, addressLabel: place.label || coordinateLabelFallback(), areaName: place.areaName });
      setLookingUp(false);
    } else {
      resolveCoordinates(coordinates);
    }
    programmaticPoint.current = coordinates;
    mapRef.current?.animateToRegion({ ...coordinates, ...DEFAULT_MAP_DELTA }, 450);
  };

  const requestCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    setLocationMessage('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setLocationMessage('Location access was denied. You can still move the map or search for an address.');
        return;
      }
      const permissionAccuracy = Platform.OS === 'android' ? permission.android?.accuracy : permission.ios?.accuracy;
      setShowUserLocation(true);
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const ageMs = locationFixAge(current.timestamp);
      const accuracyM = current.coords.accuracy;
      if (__DEV__) console.info(`[delivery-location] current-fix permission=${permissionAccuracy ?? 'unknown'} accuracy_m=${accuracyM === null ? 'unknown' : Math.round(accuracyM)} age_ms=${Math.round(ageMs)}`);
      moveTo({ latitude: current.coords.latitude, longitude: current.coords.longitude });
      if (permissionAccuracy === 'coarse' || permissionAccuracy === 'reduced' || (accuracyM !== null && accuracyM > 100)) {
        setLocationMessage('Your phone provided an approximate location. You can fine-tune the pin before confirming.');
      }
    } catch {
      setLocationMessage('Could not get your location. You can still move the map or search for an address.');
    } finally {
      setLocating(false);
    }
  };

  const availableHeight = Math.max(250, screenHeight - keyboardHeight - insets.top - 12);
  const sheetHeight = Math.min(screenHeight * (keyboardHeight > 0 ? 0.45 : 0.52), availableHeight);
  const visibleMapHeight = screenHeight - keyboardHeight - sheetHeight;
  const pinTop = Math.max(8, visibleMapHeight / 2 - 44);
  const addressLabelTop = Math.max(insets.top + 8, visibleMapHeight / 2 - 104);
  const pinAddressLabel = candidate.areaName || candidate.addressLabel.split(',')[0];

  return (
    <View style={styles.root}>
      <MapView
        ref={mapRef}
        initialRegion={{ ...initialCoordinates, ...DEFAULT_MAP_DELTA }}
        onRegionChangeComplete={updateAfterMapSettles}
        onPanDrag={() => { manualMapGesture.current = true; }}
        showsCompass
        showsScale
        showsUserLocation={showUserLocation}
        style={[styles.map, { height: visibleMapHeight }]}
      />
      <Pressable accessibilityRole="button" accessibilityLabel="Close location picker" onPress={() => { Keyboard.dismiss(); onClose(); }} style={[styles.closeButton, { top: insets.top + 10 }]}><Ionicons name="close" size={22} color="#171717" /></Pressable>
      <View pointerEvents="none" style={[styles.addressPill, { top: addressLabelTop, opacity: keyboardHeight > 0 ? 0 : 1 }]}><Ionicons name="location-outline" size={18} color="#171717" /><Text numberOfLines={1} ellipsizeMode="tail" style={styles.addressPillText}>{lookingUp ? 'Finding this address…' : pinAddressLabel}</Text></View>
      <View pointerEvents="none" style={[styles.fixedPin, { top: pinTop }]}><View style={styles.pinTip} /><View style={styles.pinHead}><Ionicons name="location-sharp" size={20} color="#FFFFFF" /></View></View>

      <View style={[styles.sheet, { height: sheetHeight, bottom: keyboardHeight, paddingBottom: keyboardHeight > 0 ? 10 : Math.max(insets.bottom, 10) }]}>
        <View style={styles.handle} />
        <Text style={styles.title}>Where should we deliver?</Text>
        <View style={styles.searchWrap}><Ionicons name="search-outline" size={18} color="#777A7E" /><TextInput accessibilityLabel="Search for a place on the map" value={placeSearch.query} onChangeText={placeSearch.setQuery} placeholder="Search streets, buildings, or areas" placeholderTextColor="#888B90" style={styles.searchInput} returnKeyType="search" autoCorrect={false} /><Pressable accessibilityLabel="Clear place search" onPress={placeSearch.clear}><Ionicons name="close-circle" size={17} color="#999B9F" /></Pressable></View>
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} keyboardShouldPersistTaps="always" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} nestedScrollEnabled>
          {placeSearch.query.trim().length >= 3 && <View style={styles.resultsBox}>
            {placeSearch.loading && <View style={styles.loadingRow}><ActivityIndicator size="small" color="#0067FF" /><Text style={styles.secondary}>Searching Kampala…</Text></View>}
            {!placeSearch.loading && placeSearch.error && <View style={styles.searchStatusRow}><Text style={styles.noResults}>Could not reach address search.</Text><Pressable accessibilityRole="button" onPress={placeSearch.retry}><Text style={styles.retryText}>Retry</Text></Pressable></View>}
            {!placeSearch.loading && !placeSearch.error && placeSearch.results.length === 0 && <View style={styles.searchStatusRow}><Text style={styles.noResults}>No places found.</Text><Pressable accessibilityRole="button" onPress={placeSearch.retry}><Text style={styles.retryText}>Retry</Text></Pressable></View>}
            {placeSearch.results.map((place) => <Pressable key={place.id} onPress={() => { Keyboard.dismiss(); moveTo(place.coordinates, place); }} style={styles.resultRow}><Ionicons name="location-outline" size={17} color="#51545A" style={styles.resultIcon} /><View style={styles.resultCopy}><Text style={styles.resultPrimary}>{place.primary}</Text><Text style={styles.secondary}>{place.secondary}</Text></View></Pressable>)}
            <Text style={styles.attribution}>Geoapify · © OpenStreetMap contributors</Text>
          </View>}
          <View style={styles.previewRow}>
            <View style={styles.previewPin}><Ionicons name="home-outline" size={18} color="#171717" /></View>
            <View style={styles.previewCopy}><Text style={lookingUp ? styles.secondary : styles.resultPrimary}>{lookingUp ? 'Looking up address…' : candidate.addressLabel}</Text><Text style={pricing.feeUgx === null ? styles.secondary : styles.feeText}>{pricing.quoteRequired ? 'Delivery fee: Quote required' : `Delivery fee · UGX ${pricing.feeUgx?.toLocaleString('en-UG')}`}</Text></View>
            {lookingUp ? <ActivityIndicator size="small" color="#0067FF" /> : lookupFailed ? <Pressable accessibilityRole="button" onPress={() => resolveCoordinates(candidate.coordinates)}><Text style={styles.retryText}>Retry</Text></Pressable> : null}
          </View>
          {!!locationMessage && <Text style={styles.locationMessage}>{locationMessage}</Text>}
          <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(whatsappUrl); }} style={styles.unlistedLink}><Text style={styles.unlistedText}>Location unlisted? Contact TK-Collections</Text><Ionicons name="chevron-forward" size={16} color="#171717" /></Pressable>
          <View style={styles.contactRow}><Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(whatsappUrl); }} style={styles.contactButton}><Ionicons name="logo-whatsapp" size={16} color="#171717" /><Text style={styles.contactText}>WhatsApp</Text></Pressable><Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(`tel:${sellerContact.phone}`); }} style={styles.contactButton}><Ionicons name="call-outline" size={16} color="#171717" /><Text style={styles.contactText}>Call</Text></Pressable></View>
          <Text style={styles.attribution}>Geoapify · © OpenStreetMap contributors</Text>
        </ScrollView>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={locating} onPress={() => { void requestCurrentLocation(); }} style={styles.currentLocation}><Ionicons name="navigate-outline" size={19} color="#171717" />{locating ? <ActivityIndicator size="small" color="#171717" /> : <Text style={styles.currentLocationText}>Use current location</Text>}</Pressable>
          <Pressable accessibilityRole="button" disabled={lookingUp} onPress={() => { Keyboard.dismiss(); onConfirm(candidate); }} style={[styles.confirmButton, lookingUp && styles.disabled]}><Text style={styles.confirmText}>Confirm location</Text></Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#E9EDF0' }, map: { position: 'absolute', top: 0, left: 0, right: 0 },
  closeButton: { position: 'absolute', left: 17, width: 44, height: 44, borderRadius: 24, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', elevation: 3, shadowColor: '#16191D', shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  addressPill: { position: 'absolute', left: 68, right: 68, minHeight: 46, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 14, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, elevation: 4, shadowColor: '#16191D', shadowOpacity: 0.16, shadowRadius: 9, shadowOffset: { width: 0, height: 3 } },
  addressPillText: { flex: 1, minWidth: 0, flexShrink: 1, textAlign: 'center', fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, color: '#171717' },
  fixedPin: { position: 'absolute', left: 0, right: 0, height: 44, alignItems: 'center', justifyContent: 'flex-start' },
  pinTip: { position: 'absolute', top: 29, width: 12, height: 12, borderRadius: 2, backgroundColor: '#0067FF', borderWidth: 2, borderColor: '#FFFFFF', transform: [{ rotate: '45deg' }], shadowColor: '#102A50', shadowOpacity: 0.24, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  pinHead: { zIndex: 1, width: 38, height: 38, borderRadius: 22, backgroundColor: '#0067FF', borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', shadowColor: '#102A50', shadowOpacity: 0.3, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 5 },
  sheet: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 19, paddingTop: 9, borderTopLeftRadius: 25, borderTopRightRadius: 25, backgroundColor: '#FFFFFF' }, sheetScroll: { flex: 1, minHeight: 0, marginTop: 2 }, sheetScrollContent: { paddingBottom: 7 },
  handle: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#D7D7D3', alignSelf: 'center', marginBottom: 11 }, title: { fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 28, color: '#171717', marginBottom: 10 },
  searchWrap: { minHeight: 54, paddingHorizontal: 12, borderRadius: 13, borderWidth: 1, borderColor: '#E0E1DE', overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 8 }, searchInput: { flex: 1, minWidth: 0, flexShrink: 1, minHeight: 52, paddingHorizontal: 0, paddingVertical: 8, color: '#171717', fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22 },
  previewRow: { minHeight: 58, paddingVertical: 5, flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 6 }, previewPin: { width: 37, height: 37, marginTop: 2, borderRadius: 20, backgroundColor: '#E9F5F1', alignItems: 'center', justifyContent: 'center' }, previewCopy: { flex: 1, gap: 3 }, resultPrimary: { fontFamily: 'Inter_500Medium', fontSize: 16, lineHeight: 22, color: '#171717' }, secondary: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#777A7E' }, feeText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' },
  unlistedLink: { minHeight: 46, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#ECECE8', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, unlistedText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: '#171717' },
  contactRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 7 }, contactButton: { minHeight: 40, paddingHorizontal: 10, borderRadius: 20, backgroundColor: '#F5F4F1', flexDirection: 'row', alignItems: 'center', gap: 5 }, contactText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: '#171717' }, attribution: { alignSelf: 'flex-end', textAlign: 'right', fontFamily: 'Inter_400Regular', fontSize: 10, lineHeight: 14, color: '#85878B' }, locationMessage: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#A14A22', marginBottom: 3 },
  actions: { marginTop: 'auto', gap: 5 }, currentLocation: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, currentLocationText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' }, confirmButton: { minHeight: 54, borderRadius: 28, backgroundColor: '#BDFF5F', alignItems: 'center', justifyContent: 'center' }, confirmText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: '#171717' }, disabled: { opacity: 0.48 },
  resultsBox: { marginTop: 5 }, loadingRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 8 }, searchStatusRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, noResults: { flex: 1, paddingVertical: 8, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#777A7E' }, retryText: { paddingHorizontal: 10, paddingVertical: 8, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: '#0067FF' }, resultRow: { minHeight: 50, paddingVertical: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E7E7E3' }, resultIcon: { marginTop: 3 }, resultCopy: { flex: 1 },
});
