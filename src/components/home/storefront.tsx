import Ionicons from '@react-native-vector-icons/ionicons';
import { GlassView } from 'expo-glass-effect';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, FlatList, Modal, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { ProductCard } from '@/components/home/product-card';
import { catalog } from '@/data/catalog';
import type { Product } from '@/data/catalog';
import { ProductDetail, PurchaseLine } from '@/components/home/product-detail';
import { supabase } from '@/lib/supabase';

const tabs = ['Home', 'Cart', 'Profile', 'AI'] as const;
type TabName = (typeof tabs)[number];
const categories = ['Trending', 'New', 'Popular', 'Top Selling'] as const;
const bannerGarments = [
  require('../../../products image/zip-up-track-jacket/forest/front.png'),
  require('../../../products image/city-bomber-jacket/olive/front.webp'),
  require('../../../products image/classic-pullover-hoodie/cream/front.webp'),
];

function RotatingGarment() {
  const [index, setIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion);
    const motionListener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    let timer: ReturnType<typeof setTimeout>;
    const advance = () => {
      timer = setTimeout(() => {
        if (!alive) return;
        Animated.timing(opacity, { toValue: 0, duration: 1000, useNativeDriver: true }).start(({ finished }) => {
          if (!finished || !alive) return;
          setIndex((value) => (value + 1) % bannerGarments.length);
          Animated.timing(opacity, { toValue: 1, duration: 1000, useNativeDriver: true }).start();
          advance();
        });
      }, 5000);
    };
    if (!reducedMotion) advance();
    return () => { alive = false; clearTimeout(timer); motionListener.remove(); opacity.stopAnimation(); };
  }, [opacity, reducedMotion]);
  return <Animated.Image source={bannerGarments[index]} resizeMode="contain" style={[styles.bannerImage, { opacity, transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [2, -2] }) }] }]} />;
}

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
  const { width: screenWidth } = useWindowDimensions();
  const [activeTab, setActiveTab] = useState<TabName>('Home');
  const [category, setCategory] = useState<(typeof categories)[number]>('Trending');
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [filterOnSale, setFilterOnSale] = useState(false);
  const [bannerPage, setBannerPage] = useState(0);
  const [layout, setLayout] = useState<'Grid' | 'Single column'>('Grid');
  const [collection, setCollection] = useState('All');
  const [priceMin, setPriceMin] = useState('0');
  const [priceMax, setPriceMax] = useState('200');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftLayout, setDraftLayout] = useState(layout);
  const [draftCollection, setDraftCollection] = useState(collection);
  const [draftMin, setDraftMin] = useState(priceMin);
  const [draftMax, setDraftMax] = useState(priceMax);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [cart, setCart] = useState<PurchaseLine[]>([]);
  const [checkout, setCheckout] = useState<PurchaseLine | null>(null);
  const offers = catalog.some((item) => item.salePrice && item.salePrice < item.price);
  const visibleProducts = useMemo(() => catalog.filter((product) => {
    const matchesCategory = showAll || product.category === category;
    const matchesQuery = `${product.name} ${product.descriptor}`.toLowerCase().includes(query.trim().toLowerCase());
    const matchesSale = !filterOnSale || (!!product.salePrice && product.salePrice < product.price);
    const currentPrice = product.salePrice ?? product.price;
    const matchesPrice = currentPrice >= Number(priceMin || 0) && currentPrice <= Number(priceMax || 999999);
    const matchesCollection = collection === 'All' || product.collection === collection;
    return matchesCategory && matchesQuery && matchesSale && matchesPrice && matchesCollection;
  }), [category, collection, filterOnSale, priceMax, priceMin, query, showAll]);

  const addToCart = (line: PurchaseLine) => setCart((items) => {
    const index = items.findIndex((item) => item.product.id === line.product.id && item.color === line.color && item.size === line.size);
    if (index < 0) return [...items, line];
    return items.map((item, i) => i === index ? { ...item, quantity: item.quantity + line.quantity } : item);
  });

  const logOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar style="dark" />
      {activeTab === 'Home' ? (
        <FlatList
          key={layout}
          data={visibleProducts}
          numColumns={layout === 'Grid' ? 2 : 1}
          keyExtractor={(item) => item.id}
          columnWrapperStyle={styles.productRow}
          contentContainerStyle={[styles.listContent, { paddingBottom: 106 + insets.bottom }]}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <>
              <View style={styles.header}>
                <Text style={styles.wordmark}>TK-Collections</Text>
                <View style={styles.headerActions}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Notifications" style={styles.headerIcon}><Ionicons name="notifications-outline" size={21} color="#171717" /><View style={styles.notificationDot} /></Pressable>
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
              <ScrollView
                horizontal
                pagingEnabled
                decelerationRate="fast"
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(event: NativeSyntheticEvent<NativeScrollEvent>) => setBannerPage(Math.round(event.nativeEvent.contentOffset.x / screenWidth))}
                style={styles.bannerPager}
              >
                {[0, 1].map((page) => (
                  <View key={page} style={[styles.banner, { width: screenWidth - 34 }]}>
                    <View style={styles.bannerCopy}>
                      <Text style={styles.bannerTitle}>{page === 0 ? 'Layer up in style' : 'Find your everyday fit'}</Text>
                      <Text style={styles.bannerDescription}>{page === 0 ? 'Easy layers made for wherever you’re going.' : 'Fresh essentials, ready to wear.'}</Text>
                      <Pressable onPress={() => { setCategory(page === 0 ? 'New' : 'Trending'); setShowAll(false); }} style={styles.shopButton}><Text style={styles.shopLabel}>Shop now</Text><Ionicons name="arrow-forward" size={13} color="#FFFFFF" /></Pressable>
                    </View>
                    <RotatingGarment />
                  </View>
                ))}
              </ScrollView>
              <View style={styles.bannerDots}>{[0, 1].map((page) => <Pressable key={page} accessibilityRole="button" accessibilityLabel={`Featured banner ${page + 1}`} onPress={() => setBannerPage(page)} style={[styles.bannerDot, page === bannerPage && styles.bannerDotActive]} />)}</View>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionCopy}><Text style={styles.sectionTitle}>{offers ? 'Special Offers' : 'Featured Picks'}</Text><Text style={styles.sectionSubtitle}>{offers ? 'Everyday favorites, at a better price.' : 'A few good things to wear on repeat.'}</Text></View>
                <Pressable onPress={() => { setShowAll(true); setFilterOnSale(false); }}><Text style={styles.viewAll}>View all</Text></Pressable>
              </View>
            </>
          }
          renderItem={({ item }) => <ProductCard product={item} singleColumn={layout === 'Single column'} onOpen={() => setDetailProduct(item)} onAdd={() => setDetailProduct(item)} />}
          ListEmptyComponent={<Text style={styles.emptyText}>No clothes match that search. Try another name.</Text>}
        />
      ) : (
        <View style={styles.placeholder}>
          <View style={styles.placeholderIcon}><Ionicons name={activeTab === 'Cart' ? 'cart-outline' : activeTab === 'Profile' ? 'person-outline' : 'sparkles-outline'} size={28} color="#171717" /></View>
          <Text style={styles.placeholderTitle}>{activeTab}</Text>
          <Text style={styles.placeholderText}>{activeTab === 'Profile' ? 'Your account details and orders will appear here.' : activeTab === 'Cart' ? (cart.length ? cart.map((line) => `${line.product.name} · ${line.color} / ${line.size} · Qty ${line.quantity}`).join('\n') : 'Your bag is ready for your next favorite.') : 'Your personal style assistant is coming soon.'}</Text>
          {activeTab === 'Profile' && <Pressable onPress={logOut} style={styles.signOut}><Text style={styles.signOutText}>Sign out</Text></Pressable>}
        </View>
      )}
      {detailProduct && <View style={styles.absolutePage}><ProductDetail key={detailProduct.id} product={detailProduct} onBack={() => setDetailProduct(null)} onAdd={(line) => { addToCart(line); setDetailProduct(null); }} onBuy={(line) => { setCheckout(line); setDetailProduct(null); }} onRecommend={setDetailProduct} /></View>}
      {checkout && <View style={styles.absolutePage}><SafeAreaView style={styles.checkout}><Pressable onPress={() => setCheckout(null)} style={styles.checkoutBack}><Ionicons name="arrow-back" size={22} color="#171717" /></Pressable><Text style={styles.checkoutTitle}>Checkout</Text><Text style={styles.checkoutText}>{checkout.product.name} · {checkout.color} / {checkout.size} · Qty {checkout.quantity}</Text><Text style={styles.checkoutPrice}>${((checkout.product.salePrice ?? checkout.product.price) * checkout.quantity).toFixed(2)}</Text><Pressable onPress={() => { addToCart(checkout); setCheckout(null); setDetailProduct(null); setActiveTab('Cart'); }} style={styles.checkoutButton}><Text style={styles.checkoutButtonText}>Continue</Text></Pressable></SafeAreaView></View>}
      {!detailProduct && !checkout && <GlassTabBar active={activeTab} onSelect={(tab) => { setActiveTab(tab); }} bottom={Math.max(insets.bottom, 10) + 8} />}
      <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)}><Pressable style={styles.scrim} onPress={() => setFilterOpen(false)} /><View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}><View style={styles.sheetHandle} /><Text style={styles.sheetTitle}>Filters</Text><Text style={styles.sheetLabel}>Price range</Text><View style={styles.priceInputs}><TextInput keyboardType="numeric" value={draftMin} onChangeText={setDraftMin} style={styles.priceInput} placeholder="Min" /><Text style={styles.to}>to</Text><TextInput keyboardType="numeric" value={draftMax} onChangeText={setDraftMax} style={styles.priceInput} placeholder="Max" /></View><Text style={styles.sheetLabel}>Collection</Text><View style={styles.optionRow}>{['All','Men','Women','Unisex'].map((item) => <Pressable key={item} onPress={() => setDraftCollection(item)} style={[styles.option, draftCollection === item && styles.optionSelected]}><Text style={[styles.optionText, draftCollection === item && styles.optionSelectedText]}>{item}</Text></Pressable>)}</View><Text style={styles.sheetLabel}>Display</Text><View style={styles.optionRow}>{(['Grid','Single column'] as const).map((item) => <Pressable key={item} onPress={() => setDraftLayout(item)} style={[styles.option, draftLayout === item && styles.optionSelected]}><Text style={[styles.optionText, draftLayout === item && styles.optionSelectedText]}>{item}</Text></Pressable>)}</View><View style={styles.sheetActions}><Pressable onPress={() => { setDraftMin('0'); setDraftMax('200'); setDraftCollection('All'); setDraftLayout('Grid'); }} style={styles.resetButton}><Text style={styles.resetText}>Reset</Text></Pressable><Pressable onPress={() => { setPriceMin(draftMin); setPriceMax(draftMax); setCollection(draftCollection); setLayout(draftLayout); setShowAll(true); setFilterOpen(false); }} style={styles.applyButton}><Text style={styles.applyText}>Apply</Text></Pressable></View></View></Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  listContent: { paddingHorizontal: 17, paddingTop: 4, gap: 10 },
  header: { height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  wordmark: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 28, letterSpacing: -0.6 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  notificationDot: { position: 'absolute', top: 8, right: 8, width: 7, height: 7, borderRadius: 4, backgroundColor: '#E84444', borderWidth: 1, borderColor: '#FFFFFF' },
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
  checkout: { flex: 1, paddingHorizontal: 22, backgroundColor: '#FFFFFF' },
  checkoutBack: { height: 48, justifyContent: 'center' },
  checkoutTitle: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 24, marginTop: 18 },
  checkoutText: { color: '#55585C', fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 23, marginTop: 20 },
  checkoutPrice: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 21, marginTop: 14 },
  checkoutButton: { height: 52, borderRadius: 28, backgroundColor: '#BDFF5F', alignItems: 'center', justifyContent: 'center', marginTop: 30 },
  checkoutButtonText: { color: '#171717', fontFamily: 'Inter_600SemiBold', fontSize: 15 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.32)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 22, paddingTop: 12, backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26 },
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
