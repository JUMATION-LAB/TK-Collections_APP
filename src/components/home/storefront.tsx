import Ionicons from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { GlassView } from 'expo-glass-effect';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, BackHandler, FlatList, Keyboard, Modal, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, Alert } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';

import { ProductCard } from '@/components/home/product-card';
import { loadShopperCart, loadRemoteShopperCart, saveShopperCart, subscribeToShopperCart } from '@/components/home/cart-storage';
import { catalog as bundledCatalog } from '@/data/catalog';
import { loadStorefrontCatalog } from '@/data/storefront-catalog';
import { calculateDeliveryPricing } from '@/data/delivery-zones';
import { loadRemoteStorefrontSettings, type PromoSlide, type SellerContact } from '@/data/storefront-settings';
import { sellerContact as fallbackSellerContact } from '@/data/seller-contact';
import type { Product } from '@/data/catalog';
import { ProductDetail, PurchaseLine } from '@/components/home/product-detail';
import { CartScreen, DeliveryDetailsScreen, type DeliverySelection } from '@/components/home/delivery-flow';
import { CheckoutFlow, OrderDetailsScreen } from '@/components/home/checkout-flow';
import { NotificationsScreen } from '@/components/home/notifications-screen';
import type { ShopperNotification } from '@/components/home/notifications-service';
import { detachDeviceNotifications, getUnreadNotificationCount, removeShopperInboxCache, setNotificationRead, subscribeToShopperNotifications } from '@/components/home/notifications-service';
import { ProfileScreen } from '@/components/home/profile-screen';
import { getCurrentUserOrders, type CheckoutOrder } from '@/components/home/checkout-service';
import { AiTab } from './ai-tab';
import { supabase } from '@/lib/supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

const tabs = ['Home', 'Cart', 'Profile', 'AI'] as const;
type TabName = (typeof tabs)[number];
const categories = ['Trending', 'New', 'Popular', 'Top Selling'] as const;
const fallbackPromoSlides = [
  { id: 'fallback-new', title: 'Layer up in style', detail: 'Easy layers made for wherever you’re going.', buttonLabel: 'Shop now', image: require('../../../products image/zip-up-track-jacket/forest/front.png'), destinationType: 'category' as const, destinationValue: 'New' },
  { id: 'fallback-trending', title: 'Find your everyday fit', detail: 'Fresh essentials, ready to wear.', buttonLabel: 'Shop now', image: require('../../../products image/city-bomber-jacket/olive/front.webp'), destinationType: 'category' as const, destinationValue: 'Trending' },
];
const newCheckoutSession = () => `checkout_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
const HOME_LAYOUT_KEY = 'tk.home.layout.v1';

function GlassTabBar({ active, onSelect, bottom }: { active: TabName; onSelect: (tab: TabName) => void; bottom: number }) {
  const icons = {
    Home: ['home-outline', 'home'],
    Cart: ['cart-outline', 'cart'],
    Profile: ['person-outline', 'person'],
    AI: ['sparkles-outline', 'sparkles'],
  } as const;

  return (
    <View style={[styles.tabShadow, { bottom }]}>
      <View style={styles.tabCapsule}>
        {Platform.OS === 'ios' && <GlassView glassEffectStyle="regular" style={StyleSheet.absoluteFill} />}
        <View pointerEvents="none" style={styles.glassFallback} />
        {tabs.map((tab) => {
          const selected = active === tab;
          return (
            <Pressable key={tab} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => onSelect(tab)} style={styles.tabTarget}>
              <View style={[styles.activeGlow, selected && styles.selectedGlow]}>
                {selected && <View style={styles.glowHighlight} />}
                <Ionicons name={icons[tab][selected ? 1 : 0]} size={21} color={selected ? '#171717' : '#595B60'} />
                <Text style={[styles.tabLabel, selected && styles.selectedTabLabel]}>{tab}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Storefront() {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [activeTab, setActiveTab] = useState<TabName>('Home');
  const [profileSubpage, setProfileSubpage] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationOrder, setNotificationOrder] = useState<CheckoutOrder | null>(null);
  const [openProfileAccount, setOpenProfileAccount] = useState(false);
  const lastPushResponseId = useRef<string | null>(null);
  const returnToInboxOnOrderBack = useRef(false);
  const [category, setCategory] = useState<(typeof categories)[number]>('Trending');
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [filterOnSale, setFilterOnSale] = useState(false);
  const [bannerPage, setBannerPage] = useState(0);
  const [bannerDragging, setBannerDragging] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const bannerRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const [layout, setLayout] = useState<'Grid' | 'Single column'>('Grid');
  const updateLayout = (value: 'Grid' | 'Single column') => {
    setLayout(value);
    void AsyncStorage.setItem(HOME_LAYOUT_KEY, value).catch(() => undefined);
  };
  const [collection, setCollection] = useState('All');
  const [priceMin, setPriceMin] = useState('0');
  const [priceMax, setPriceMax] = useState('200000');
  const [filterOpen, setFilterOpen] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [draftLayout, setDraftLayout] = useState(layout);
  const [draftCollection, setDraftCollection] = useState(collection);
  const [draftMin, setDraftMin] = useState(priceMin);
  const [draftMax, setDraftMax] = useState(priceMax);
  const [detailStack, setDetailStack] = useState<Product[]>([]);
  const detailProduct = detailStack[detailStack.length - 1] ?? null;
  const [cart, setCart] = useState<PurchaseLine[]>([]);
  const [cartOwnerId, setCartOwnerId] = useState<string | null>(null);
  const [cartReady, setCartReady] = useState(false);
  const cartOwnerIdRef = useRef<string | null>(null);
  const cartSignatureRef = useRef('[]');
  const [deliverySelection, setDeliverySelection] = useState<DeliverySelection | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<'product' | 'cart' | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutAfterDelivery, setCheckoutAfterDelivery] = useState(false);
  const [checkoutSessionId, setCheckoutSessionId] = useState(newCheckoutSession);
  const [pendingProductLine, setPendingProductLine] = useState<PurchaseLine | null>(null);
  const [catalog, setCatalog] = useState<Product[]>(bundledCatalog);
  const [promoSlides, setPromoSlides] = useState<(PromoSlide | typeof fallbackPromoSlides[number])[]>(fallbackPromoSlides);
  const [sellerContact, setSellerContact] = useState<SellerContact>(fallbackSellerContact);
  const offers = catalog.some((item) => item.salePrice && item.salePrice < item.price);
  const visibleProducts = useMemo(() => catalog.filter((product) => {
    const matchesCategory = showAll || product.category === category;
    const matchesQuery = `${product.name} ${product.descriptor}`.toLowerCase().includes(query.trim().toLowerCase());
    const matchesSale = !filterOnSale || (!!product.salePrice && product.salePrice < product.price);
    const currentPrice = product.salePrice ?? product.price;
    const matchesPrice = currentPrice >= Number(priceMin || 0) && currentPrice <= Number(priceMax || 999999);
    const matchesCollection = collection === 'All' || product.collection === collection;
    return matchesCategory && matchesQuery && matchesSale && matchesPrice && matchesCollection;
  }), [catalog, category, collection, filterOnSale, priceMax, priceMin, query, showAll]);
  const isHomeVisible = activeTab === 'Home' && !detailProduct && !deliveryMode;
  const slideWidth = screenWidth - 34;

  useEffect(() => {
    let active = true;
    void loadStorefrontCatalog().then((remote) => { if (active) setCatalog(remote); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void loadRemoteStorefrontSettings().then((settings) => {
      if (!active) return;
      setSellerContact(settings.contact);
      if (settings.slides.length) setPromoSlides(settings.slides);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const refreshNotificationCount = useCallback(async () => {
    try { setUnreadNotifications(await getUnreadNotificationCount()); }
    catch { /* The screen reports unavailable inbox storage and offers retry. */ }
  }, []);

  const routeNotification = useCallback(async (notification: Pick<ShopperNotification, 'id' | 'event_type' | 'order_id'>, fromInbox = false) => {
    if (notification.id && !fromInbox) await setNotificationRead(notification.id, true).catch(() => undefined);
    if (notification.order_id) {
      try {
        const orders = await getCurrentUserOrders();
        const order = orders.find((item) => String(item.id) === String(notification.order_id));
        if (!order) throw new Error('That order is not available in this account.');
        returnToInboxOnOrderBack.current = fromInbox;
        setNotificationOrder(order);
        setNotificationsOpen(false);
        return;
      } catch (cause) {
        Alert.alert('Order unavailable', cause instanceof Error ? cause.message : 'The order could not be opened.');
        setNotificationsOpen(true);
        return;
      }
    }

    if (notification.event_type === 'sign_in') {
      setNotificationsOpen(false);
      setNotificationOrder(null);
      setActiveTab('Profile');
      setOpenProfileAccount(true);
      return;
    }
    setNotificationsOpen(false);
  }, []);

  const handlePushResponse = useCallback(async (response: Notifications.NotificationResponse | null | undefined) => {
    if (!response) return;
    const identifier = response.notification.request.identifier;
    if (lastPushResponseId.current === identifier) return;
    lastPushResponseId.current = identifier;
    const data = response.notification.request.content.data as { notificationId?: string; orderId?: string | null; eventType?: string };
    if (data.notificationId || data.orderId || data.eventType === 'sign_in') {
      await routeNotification({ id: data.notificationId ?? '', event_type: data.eventType ?? '', order_id: data.orderId ?? null });
    } else setNotificationsOpen(true);
    await Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
  }, [routeNotification]);
  const lastNotificationResponse = Notifications.useLastNotificationResponse();

  useEffect(() => {
    let active = true;
    let requestVersion = 0;
    const switchCartOwner = async (ownerId: string | null) => {
      const version = ++requestVersion;
      cartOwnerIdRef.current = ownerId;
      if (!active) return;
      setCartOwnerId(ownerId);
      setCart([]);
      setCartReady(!ownerId);
      if (!ownerId) return;
      try {
        const savedCart = await loadShopperCart(ownerId, catalog);
        if (active && version === requestVersion) {
          cartSignatureRef.current = JSON.stringify(savedCart.map((line) => [line.product.id, line.color, line.size, line.quantity]));
          setCart(savedCart);
        }
      } catch {
        if (active && version === requestVersion) setCart([]);
      } finally {
        if (active && version === requestVersion) setCartReady(true);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        void switchCartOwner(null);
        return;
      }
      const ownerId = session?.user.id;
      if (!ownerId) return;
      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || cartOwnerIdRef.current !== ownerId) {
        void switchCartOwner(ownerId);
      }
    });
    void supabase.auth.getUser().then(({ data }) => switchCartOwner(data.user?.id ?? null)).catch(() => switchCartOwner(null));
    return () => {
      active = false;
      requestVersion += 1;
      subscription.unsubscribe();
    };
  }, [catalog]);

  useEffect(() => {
    if (!cartReady || !cartOwnerId) return;
    cartSignatureRef.current = JSON.stringify(cart.map((line) => [line.product.id, line.color, line.size, line.quantity]));
    void saveShopperCart(cartOwnerId, cart).catch(() => undefined);
  }, [cart, cartOwnerId, cartReady]);

  useEffect(() => {
    if (!cartReady || !cartOwnerId) return;
    let active = true;
    const refreshCart = async () => {
      try {
        const latest = await loadRemoteShopperCart(cartOwnerId, catalog);
        if (!active) return;
        const signature = JSON.stringify(latest.map((line) => [line.product.id, line.color, line.size, line.quantity]));
        if (signature === cartSignatureRef.current) return;
        cartSignatureRef.current = signature;
        setCart(latest);
      } catch { /* Keep the current cart while offline; foreground refresh retries. */ }
    };
    return subscribeToShopperCart(cartOwnerId, () => { void refreshCart(); });
  }, [cartOwnerId, cartReady, catalog]);

  useEffect(() => {
    const first = setTimeout(() => void refreshNotificationCount(), 0);
    const second = setTimeout(() => void refreshNotificationCount(), 900);
    const third = setTimeout(() => void refreshNotificationCount(), 2200);
    return () => { clearTimeout(first); clearTimeout(second); clearTimeout(third); };
  }, [refreshNotificationCount]);

  useEffect(() => {
    if (!cartOwnerId) return;
    return subscribeToShopperNotifications(cartOwnerId, () => { void refreshNotificationCount(); });
  }, [cartOwnerId, refreshNotificationCount]);
  useEffect(() => {
    const state = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void refreshNotificationCount();
      if (cartOwnerId && cartReady) {
        void loadRemoteShopperCart(cartOwnerId, catalog).then((latest) => {
          const signature = JSON.stringify(latest.map((line) => [line.product.id, line.color, line.size, line.quantity]));
          if (signature !== cartSignatureRef.current) {
            cartSignatureRef.current = signature;
            setCart(latest);
          }
        }).catch(() => undefined);
      }
    });
    const received = Notifications.addNotificationReceivedListener(() => { void refreshNotificationCount(); });
    const response = Notifications.addNotificationResponseReceivedListener((event) => { void handlePushResponse(event); });
    return () => { state.remove(); received.remove(); response.remove(); };
  }, [cartOwnerId, cartReady, catalog, handlePushResponse, refreshNotificationCount]);
  useEffect(() => {
    if (!lastNotificationResponse) return;
    const timer = setTimeout(() => void handlePushResponse(lastNotificationResponse), 0);
    return () => clearTimeout(timer);
  }, [handlePushResponse, lastNotificationResponse]);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(HOME_LAYOUT_KEY).then((saved) => {
      if (active && (saved === 'Grid' || saved === 'Single column')) setLayout(saved);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!filterOpen || Platform.OS !== 'ios') return;
    const show = Keyboard.addListener('keyboardWillChangeFrame', (event) => setKeyboardHeight(Math.max(0, screenHeight - event.endCoordinates.screenY)));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); setKeyboardHeight(0); };
  }, [filterOpen, screenHeight]);
  useEffect(() => {
    if (!detailStack.length) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setDetailStack((stack) => stack.slice(0, -1)); return true; });
    return () => back.remove();
  }, [detailStack.length]);
  useEffect(() => {
    if (!deliveryMode) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setDeliveryMode(null); setPendingProductLine(null); return true; });
    return () => back.remove();
  }, [deliveryMode]);
  useEffect(() => {
    if (!isHomeVisible || reducedMotion || bannerDragging || !promoSlides.length) return;
    const timer = setTimeout(() => {
      const next = (bannerPage + 1) % promoSlides.length;
      if (bannerPage === promoSlides.length - 1) bannerRef.current?.scrollTo({ x: 0, animated: false });
      else bannerRef.current?.scrollTo({ x: next * slideWidth, animated: true });
      setBannerPage(next);
    }, 5000);
    return () => clearTimeout(timer);
  }, [bannerDragging, bannerPage, isHomeVisible, promoSlides.length, reducedMotion, slideWidth]);

  const addToCart = (line: PurchaseLine) => setCart((items) => {
    const index = items.findIndex((item) => item.product.id === line.product.id && item.color === line.color && item.size === line.size);
    if (index < 0) return [...items, line];
    return items.map((item, i) => i === index ? { ...item, quantity: item.quantity + line.quantity } : item);
  });
  const setCartQuantity = (line: PurchaseLine, quantity: number) => setCart((items) => {
    if (quantity <= 0) return items.filter((item) => !(item.product.id === line.product.id && item.color === line.color && item.size === line.size));
    return items.map((item) => item.product.id === line.product.id && item.color === line.color && item.size === line.size ? { ...item, quantity } : item);
  });
  const openDeliveryForProduct = (line: PurchaseLine) => {
    setPendingProductLine(line);
    setDeliveryMode('product');
    if (Platform.OS === 'web') window.history.pushState({ tkDelivery: true }, '', '#delivery');
  };
  const openDeliveryForCart = () => {
    setPendingProductLine(null);
    setDeliveryMode('cart');
    if (Platform.OS === 'web') window.history.pushState({ tkDelivery: true }, '', '#delivery');
  };
  const closeDelivery = () => {
    if (Platform.OS === 'web' && window.history.state?.tkDelivery) { window.history.back(); return; }
    setDeliveryMode(null);
    setPendingProductLine(null);
    setCheckoutAfterDelivery(false);
  };
  const continueToCart = (selection: DeliverySelection) => {
    setDeliverySelection(selection);
    if (deliveryMode === 'product' && pendingProductLine) {
      const line = pendingProductLine;
      setCart((items) => {
        const existing = items.find((item) => item.product.id === line.product.id && item.color === line.color && item.size === line.size);
        if (!existing) return [...items, line];
        return items.map((item) => item === existing ? { ...item, quantity: line.quantity } : item);
      });
      setDetailStack([]);
      setActiveTab('Cart');
    }
    setDeliveryMode(null);
    setPendingProductLine(null);
    if (checkoutAfterDelivery && deliveryMode === 'cart' && selection.coordinates && !selection.isUnlisted) {
      setCheckoutAfterDelivery(false);
      setCheckoutOpen(true);
    } else if (checkoutAfterDelivery && deliveryMode === 'cart') {
      setCheckoutAfterDelivery(false);
    }
    if (Platform.OS === 'web') window.history.replaceState({ tkCart: true }, '', '#cart');
  };
  const pushProduct = (item: Product) => {
    setDetailStack((stack) => [...stack, item]);
    if (Platform.OS === 'web') window.history.pushState({ tkProductDetail: true }, '', `#product-${item.id}`);
  };
  const popProduct = () => {
    if (Platform.OS === 'web' && window.history.state?.tkProductDetail) { window.history.back(); return; }
    setDetailStack((stack) => stack.slice(0, -1));
  };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handlePopState = () => {
      if (deliveryMode) { setDeliveryMode(null); setPendingProductLine(null); return; }
      setDetailStack((stack) => stack.slice(0, -1));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [deliveryMode]);

  const logOut = async (localOnly = false) => {
    const { data: current } = await supabase.auth.getUser();
    if (current.user) {
      if (!localOnly) await saveShopperCart(current.user.id, cart);
      await detachDeviceNotifications(current.user.id).catch(() => undefined);
      await removeShopperInboxCache().catch(() => undefined);
    }
    const { error } = await supabase.auth.signOut(localOnly ? { scope: 'local' } : undefined);
    if (error) throw error;
    setDeliverySelection(null);
    setDetailStack([]);
    setCheckoutOpen(false);
    setCheckoutSessionId(newCheckoutSession());
    setCheckoutAfterDelivery(false);
    setPendingProductLine(null);
    setDeliveryMode(null);
    setNotificationsOpen(false);
    setNotificationOrder(null);
    setUnreadNotifications(0);
    setActiveTab('Home');
  };

  if (!cartReady) return <SafeAreaView style={styles.safeArea} edges={['top']}><StatusBar style="dark" /><View style={styles.cartLoading}><ActivityIndicator size="large" color="#0067FF" /></View></SafeAreaView>;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar style="dark" />
      {notificationsOpen ? <NotificationsScreen onBack={() => { setNotificationsOpen(false); void refreshNotificationCount(); }} onUnreadCount={setUnreadNotifications} onOpen={(notification) => routeNotification(notification, true)} /> : activeTab === 'Home' ? (
        <View style={styles.homeColumn}>
          <View style={styles.stickyArea}>
            <View style={styles.header}>
              <Text style={styles.wordmark}>TK-Collections</Text>
              <View style={styles.headerActions}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Notifications, ${unreadNotifications} unread`} onPress={() => setNotificationsOpen(true)} style={styles.headerIcon}><Ionicons name="notifications-outline" size={21} color="#171717" />{unreadNotifications > 0 && <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{unreadNotifications > 99 ? '99+' : unreadNotifications}</Text></View>}</Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Open Profile" onPress={() => setActiveTab('Profile')} style={styles.avatar}><Ionicons name="person" size={17} color="#171717" /></Pressable>
              </View>
            </View>
            <View style={styles.searchRow}>
              <View style={styles.searchBox}><Ionicons name="search-outline" size={18} color="#777A7E" /><TextInput accessibilityLabel="Search clothes and collections" value={query} onChangeText={(value) => { setQuery(value); setShowAll(true); }} placeholder="Search clothes and collections" placeholderTextColor="#8A8C90" style={styles.searchInput} returnKeyType="search" /></View>
              <Pressable accessibilityRole="button" accessibilityLabel="Open Filters" onPress={() => { setDraftLayout(layout); setDraftCollection(collection); setDraftMin(priceMin); setDraftMax(priceMax); setFilterOpen(true); }} style={styles.filterButton}><Ionicons name="options-outline" size={19} color="#FFFFFF" /></Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
              {categories.map((item) => {
                const selected = category === item && !showAll;
                return <Pressable key={item} onPress={() => { setCategory(item); setShowAll(false); setFilterOnSale(false); }} style={[styles.categoryPill, selected && styles.categorySelected]}><Text style={[styles.categoryLabel, selected && styles.categorySelectedLabel]}>{item}</Text></Pressable>;
              })}
            </ScrollView>
          </View>
          <FlatList
            key={layout === 'Grid' ? 'home-grid' : 'home-single'}
            data={visibleProducts}
            numColumns={layout === 'Grid' ? 2 : 1}
            keyExtractor={(item) => item.id}
            {...(layout === 'Grid' ? { columnWrapperStyle: styles.productRow } : {})}
            contentContainerStyle={[styles.listContent, { paddingBottom: 106 + insets.bottom }]}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <>
                <ScrollView
                  ref={bannerRef}
                  horizontal
                  pagingEnabled
                  decelerationRate="fast"
                  showsHorizontalScrollIndicator={false}
                  onScrollBeginDrag={() => setBannerDragging(true)}
                  onMomentumScrollEnd={(event: NativeSyntheticEvent<NativeScrollEvent>) => { setBannerPage(Math.round(event.nativeEvent.contentOffset.x / slideWidth)); setBannerDragging(false); }}
                  onScrollEndDrag={(event: NativeSyntheticEvent<NativeScrollEvent>) => { if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.01) { setBannerPage(Math.round(event.nativeEvent.contentOffset.x / slideWidth)); setBannerDragging(false); } }}
                  style={styles.bannerPager}
                >
                  {promoSlides.map((slide, page) => (
                    <View key={page} style={[styles.banner, { width: slideWidth }]}>
                      <View style={styles.bannerCopy}>
                        <Text style={styles.bannerTitle}>{slide.title}</Text>
                        <Text style={styles.bannerDescription}>{slide.detail}</Text>
                        <Pressable onPress={() => { if (slide.destinationType === 'collection' && slide.destinationValue) { setCollection(slide.destinationValue); setShowAll(true); } else if (slide.destinationType === 'category' && slide.destinationValue) { setCategory(slide.destinationValue as (typeof categories)[number]); setShowAll(false); } else if (slide.destinationType === 'product' && slide.destinationValue) { const target = catalog.find((item) => item.id === slide.destinationValue); if (target) pushProduct(target); } else { setShowAll(true); setFilterOnSale(true); } setDetailStack([]); }} style={styles.shopButton}><Text style={styles.shopLabel}>{slide.buttonLabel}</Text><Ionicons name="arrow-forward" size={13} color="#FFFFFF" /></Pressable>
                      </View>
                      <Image source={slide.image} contentFit="contain" style={styles.bannerImage} />
                    </View>
                  ))}

                </ScrollView>
                <View style={styles.bannerDots}>{promoSlides.map((_, page) => <Pressable key={page} accessibilityRole="button" accessibilityLabel={`Featured banner ${page + 1}`} onPress={() => { setBannerDragging(true); bannerRef.current?.scrollTo({ x: page * slideWidth, animated: true }); setBannerPage(page); setTimeout(() => setBannerDragging(false), 350); }} style={[styles.bannerDot, page === bannerPage && styles.bannerDotActive]} />)}</View>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionCopy}><Text style={styles.sectionTitle}>{offers ? 'Special Offers' : 'Featured Picks'}</Text><Text style={styles.sectionSubtitle}>{offers ? 'Everyday favorites, at a better price.' : 'A few good things to wear on repeat.'}</Text></View>
                  <Pressable onPress={() => { setShowAll(true); setFilterOnSale(false); }}><Text style={styles.viewAll}>View all</Text></Pressable>
                </View>
              </>
            }
            renderItem={({ item }) => <ProductCard product={item} cartQuantity={cart.filter((line) => line.product.id === item.id).reduce((sum, line) => sum + line.quantity, 0)} singleColumn={layout === 'Single column'} onOpen={() => pushProduct(item)} />}
            ListEmptyComponent={<Text style={styles.emptyText}>No clothes match that search. Try another name.</Text>}
          />
        </View>

      ) : activeTab === 'Cart' ? (
        <CartScreen cart={cart}
          delivery={deliverySelection}
          sellerContact={sellerContact}
          onChooseDelivery={openDeliveryForCart}
          onCheckout={() => {
            if (!deliverySelection?.coordinates && !deliverySelection?.isUnlisted) {
              setCheckoutAfterDelivery(true);
              openDeliveryForCart();
            } else if (!deliverySelection.isUnlisted) setCheckoutOpen(true);
          }} onSetQuantity={setCartQuantity} onOpenProduct={pushProduct} />

      ) : activeTab === 'Profile' ? (
        <ProfileScreen layout={layout} onChangeLayout={updateLayout} onBrowseHome={() => setActiveTab('Home')} onSignOut={logOut} onSubpageChange={setProfileSubpage} openAccountOnMount={openProfileAccount} onAccountOpenHandled={() => setOpenProfileAccount(false)} />
      ) : (
        // THis is for the AI tab
       

          <AiTab chat="Helloe" />

      )}
      {!notificationsOpen && detailStack.map((product, index) => <View key={`${product.id}-${index}`} pointerEvents={index === detailStack.length - 1 ? 'auto' : 'none'} style={[styles.absolutePage, index !== detailStack.length - 1 && styles.hiddenPage]}><ProductDetail product={product} catalog={catalog} cart={cart} onBack={popProduct} onAdd={addToCart} onSetQuantity={setCartQuantity} onBuy={openDeliveryForProduct} onRecommend={pushProduct} /></View>)}
      {deliveryMode && <View style={styles.absolutePage}><DeliveryDetailsScreen mode={deliveryMode} productLine={deliveryMode === 'product' ? pendingProductLine : null} cart={cart} delivery={deliverySelection} sellerContact={sellerContact} onBack={closeDelivery} onContinue={continueToCart} /></View>}
      {checkoutOpen && deliverySelection?.coordinates && !deliverySelection.isUnlisted && <View style={styles.absolutePage}><CheckoutFlow checkoutId={checkoutSessionId} lines={cart} delivery={deliverySelection} totals={{ currency: 'UGX', subtotal: cart.reduce((sum, line) => sum + line.product.price * line.quantity, 0), discount: cart.reduce((sum, line) => sum + Math.max(0, line.product.price - (line.product.salePrice ?? line.product.price)) * line.quantity, 0), deliveryFee: calculateDeliveryPricing(deliverySelection.coordinates).feeUgx ?? 0, total: cart.reduce((sum, line) => sum + (line.product.salePrice ?? line.product.price) * line.quantity, 0) + (calculateDeliveryPricing(deliverySelection.coordinates).feeUgx ?? 0) }} onBack={() => setCheckoutOpen(false)} onOrderCreated={(order: CheckoutOrder) => { if (order.checkoutId) { setCart([]); setCheckoutSessionId(newCheckoutSession()); setTimeout(() => void refreshNotificationCount(), 700); } }} onContinueShopping={() => { setCheckoutOpen(false); setActiveTab('Home'); }} /></View>}
      {notificationOrder && <View style={styles.absolutePage}><OrderDetailsScreen order={notificationOrder} onBack={() => { setNotificationOrder(null); if (returnToInboxOnOrderBack.current) setNotificationsOpen(true); returnToInboxOnOrderBack.current = false; }} /></View>}
      {!notificationsOpen && !detailProduct && !deliveryMode && !notificationOrder && !(activeTab === 'Profile' && profileSubpage) && <GlassTabBar active={activeTab} onSelect={(tab) => { setActiveTab(tab); }} bottom={Math.max(insets.bottom, 10) + 8} />}
      <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => { Keyboard.dismiss(); setFilterOpen(false); }} />
        <View style={[styles.sheet, { bottom: Platform.OS === 'ios' ? keyboardHeight : 0, paddingBottom: insets.bottom + 12, maxHeight: Platform.OS === 'ios' ? Math.max(260, screenHeight - keyboardHeight - insets.top - 24) : undefined }]}>
          <View style={styles.sheetHandle} />
          <ScrollView keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false} style={styles.sheetBody}>
            <Text style={styles.sheetTitle}>Filters</Text>
            <Text style={styles.sheetLabel}>Price range · UGX</Text>
            <View style={styles.priceInputs}><TextInput keyboardType="numeric" value={draftMin} onChangeText={setDraftMin} style={styles.priceInput} placeholder="Min" /><Text style={styles.to}>to</Text><TextInput keyboardType="numeric" value={draftMax} onChangeText={setDraftMax} style={styles.priceInput} placeholder="Max" /></View>
            <Text style={styles.sheetLabel}>Collection</Text>
            <View style={styles.optionRow}>{['All', 'Men', 'Women', 'Unisex'].map((item) => <Pressable key={item} onPress={() => setDraftCollection(item)} style={[styles.option, draftCollection === item && styles.optionSelected]}><Text style={[styles.optionText, draftCollection === item && styles.optionSelectedText]}>{item}</Text></Pressable>)}</View>
            <Text style={styles.sheetLabel}>Display</Text>
            <View style={styles.optionRow}>{(['Grid', 'Single column'] as const).map((item) => <Pressable key={item} onPress={() => setDraftLayout(item)} style={[styles.option, draftLayout === item && styles.optionSelected]}><Text style={[styles.optionText, draftLayout === item && styles.optionSelectedText]}>{item}</Text></Pressable>)}</View>
          </ScrollView>
          <View style={styles.sheetActions}>
            <Pressable onPress={() => { setDraftMin('0'); setDraftMax('200000'); setDraftCollection('All'); setDraftLayout('Grid'); }} style={styles.resetButton}><Text style={styles.resetText}>Reset</Text></Pressable>
            <Pressable onPress={() => { setPriceMin(draftMin); setPriceMax(draftMax); setCollection(draftCollection); updateLayout(draftLayout); setShowAll(true); Keyboard.dismiss(); setFilterOpen(false); }} style={styles.applyButton}><Text style={styles.applyText}>Apply</Text></Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  cartLoading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  homeColumn: { flex: 1 },
  stickyArea: { paddingHorizontal: 17, paddingTop: 4, backgroundColor: '#FFFFFF', zIndex: 1 },
  listContent: { paddingHorizontal: 17, paddingTop: 4, gap: 10 },
  header: { height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  wordmark: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 28, letterSpacing: -0.6 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  notificationBadge: { position: 'absolute', top: 0, right: -2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#0067FF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#FFFFFF' },
  notificationBadgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 10, lineHeight: 13, color: '#FFFFFF' },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#F1F0ED', alignItems: 'center', justifyContent: 'center' },
  searchRow: { flexDirection: 'row', gap: 9, marginTop: 8 },
  searchBox: { flex: 1, height: 46, borderRadius: 15, backgroundColor: '#F5F4F1', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, gap: 9 },
  searchInput: { flex: 1, color: '#171717', fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, paddingVertical: 0 },
  filterButton: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#171717', alignItems: 'center', justifyContent: 'center' },
  filterActive: { backgroundColor: '#0067FF' },
  categories: { flexDirection: 'row', gap: 8, paddingVertical: 5 },
  categoryPill: { minHeight: 32, paddingHorizontal: 14, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F4F1' },
  categorySelected: { backgroundColor: '#171717' },
  categoryLabel: { color: '#34363A', fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16 },
  categorySelectedLabel: { color: '#FFFFFF', fontFamily: 'Inter_600SemiBold' },
  banner: { height: 151, borderRadius: 21, backgroundColor: '#F0F8E4', overflow: 'hidden', flexDirection: 'row', alignItems: 'center', paddingLeft: 15, paddingRight: 4 },
  bannerPager: {},
  bannerCopy: { flex: 1.1, justifyContent: 'center', zIndex: 1 },
  bannerTitle: { maxWidth: 185, color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 20, lineHeight: 24, letterSpacing: -0.4 },
  bannerDescription: { maxWidth: 170, color: '#55585C', fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 15, marginTop: 4 },
  shopButton: { minHeight: 30, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#171717', borderRadius: 16, paddingHorizontal: 11, marginTop: 9 },
  shopLabel: { color: '#FFFFFF', fontFamily: 'Inter_600SemiBold', fontSize: 11, lineHeight: 15 },
  bannerImage: { flex: 0.9, height: '96%', marginLeft: -8 },
  bannerDots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, height: 8 },
  bannerDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#D6D6D2' },
  bannerDotActive: { width: 17, backgroundColor: '#171717' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2, marginBottom: 1 },
  sectionCopy: { flex: 1 },
  sectionTitle: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 19, lineHeight: 24 },
  sectionSubtitle: { color: '#777A7E', fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 15, marginTop: 1 },
  viewAll: { color: '#0067FF', fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 18, padding: 8 },
  productRow: { gap: 10, alignItems: 'stretch' },
  emptyText: { color: '#777A7E', fontFamily: 'Inter_400Regular', textAlign: 'center', marginTop: 28 },
  tabShadow: { position: 'absolute', left: 16, right: 16, height: 72, borderRadius: 38, shadowColor: '#28251E', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.16, shadowRadius: 15, elevation: 8 },
  tabCapsule: { flex: 1, flexDirection: 'row', borderRadius: 38, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.72)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.96)', padding: 5 },
  glassFallback: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(255,255,255,0.44)' },
  tabTarget: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  activeGlow: { width: '100%', height: '100%', borderRadius: 32, alignItems: 'center', justifyContent: 'center', gap: 1 },
  selectedGlow: { backgroundColor: 'rgba(189,255,95,0.28)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)' },
  glowHighlight: { position: 'absolute', top: 1, left: 12, right: 12, height: 1, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.9)' },
  tabLabel: { color: '#595B60', fontFamily: 'Inter_500Medium', fontSize: 11, lineHeight: 15 },
  selectedTabLabel: { color: '#171717', fontFamily: 'Inter_600SemiBold' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 70 },
  placeholderIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(189,255,95,0.45)', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  placeholderTitle: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30 },
  placeholderText: { color: '#686B6F', fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 8 },
  signOut: { marginTop: 28, paddingHorizontal: 25, paddingVertical: 13, borderRadius: 25, backgroundColor: '#171717' },
  signOutText: { color: '#FFFFFF', fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  absolutePage: { ...StyleSheet.absoluteFill, backgroundColor: '#FFFFFF', zIndex: 4 },
  hiddenPage: { display: 'none' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.32)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 22, paddingTop: 12, backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26 },
  sheetBody: { flexShrink: 1 },
  sheetHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#D8D8D4', alignSelf: 'center', marginBottom: 14 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 21, color: '#171717', marginBottom: 18 },
  sheetLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#171717', marginBottom: 9, marginTop: 6 },
  priceInputs: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  priceInput: { flex: 1, height: 45, borderRadius: 12, borderWidth: 1, borderColor: '#DADDE2', paddingHorizontal: 12, color: '#171717', fontFamily: 'Inter_400Regular' },
  to: { color: '#777A7E', fontFamily: 'Inter_400Regular' },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  option: { borderRadius: 18, borderWidth: 1, borderColor: '#E0E0DC', paddingHorizontal: 13, paddingVertical: 9 },
  optionSelected: { backgroundColor: '#171717', borderColor: '#171717' },
  optionText: { color: '#34363A', fontFamily: 'Inter_500Medium', fontSize: 12 },
  optionSelectedText: { color: '#FFFFFF' },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  resetButton: { height: 48, flex: 1, borderRadius: 24, borderWidth: 1, borderColor: '#DADDE2', alignItems: 'center', justifyContent: 'center' },
  resetText: { color: '#171717', fontFamily: 'Inter_600SemiBold' },
  applyButton: { height: 48, flex: 1.4, borderRadius: 24, backgroundColor: '#BDFF5F', alignItems: 'center', justifyContent: 'center' },
  applyText: { color: '#171717', fontFamily: 'Inter_600SemiBold' },
});
