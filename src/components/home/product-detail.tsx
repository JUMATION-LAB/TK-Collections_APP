import Ionicons from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Product, ProductVariant } from '@/data/catalog';
import { catalog } from '@/data/catalog';

const currencyUGX = (value: number) => `UGX ${Math.round(value).toLocaleString('en-UG')}`;

export type PurchaseLine = { product: Product; color: string; size: string; quantity: number };

export function ProductDetail({ product, cart, onBack, onAdd, onSetQuantity, onBuy, onRecommend }: {
  product: Product; onBack: () => void; onAdd: (line: PurchaseLine) => void;
  cart: PurchaseLine[]; onSetQuantity: (line: PurchaseLine, quantity: number) => void;
  onBuy: (line: PurchaseLine) => void; onRecommend: (item: Product) => void;
}) {
  const [variant, setVariant] = useState<ProductVariant>(product.variants[0]);
  const [size, setSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [notice, setNotice] = useState('');
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  const addLock = useRef(false);
  const [entrance] = useState(() => new Animated.Value(0));
  const galleryRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const photos = product.variants.flatMap((item) => item.images.map((image) => ({ color: item.color, image, index: 0 }))).map((photo, index, all) => ({ ...photo, index: all.slice(0, index + 1).filter((x) => x.color === photo.color).length }));
  const [photoIndex, setPhotoIndex] = useState(0);
  const activePhoto = photos[photoIndex];
  useEffect(() => {
    Animated.spring(entrance, { toValue: 1, useNativeDriver: true, damping: 22, stiffness: 190 }).start();
    return () => entrance.stopAnimation();
  }, [entrance]);
  const available = size ? variant.stock[size] ?? 0 : 0;
  const cartEntry = cart.find((item) => item.product.id === product.id && item.color === variant.color && item.size === size);
  const selectedQuantity = cartEntry?.quantity ?? quantity;
  const line = { product, color: variant.color, size, quantity: selectedQuantity };
  const changeQuantity = (next: number) => {
    setAdded(false);
    if (cartEntry) onSetQuantity(cartEntry, next);
    else setQuantity(next);
  };
  const changeColor = (next: ProductVariant) => {
    const firstIndex = photos.findIndex((photo) => photo.color === next.color);
    galleryRef.current?.scrollTo({ y: firstIndex * 310, animated: true });
    setPhotoIndex(firstIndex);
    setVariant(next);
    setAdded(false);
    setQuantity(cart.find((entry) => entry.product.id === product.id && entry.color === next.color && entry.size === size)?.quantity ?? 1);
    const remaining = size ? next.stock[size] ?? 0 : 0;
    if (size && !remaining) { setSize(''); setQuantity(1); setNotice('Choose an available size for this color.'); }
    else if (size && quantity > remaining) { setQuantity(remaining); setNotice(`Only ${remaining} available in ${next.color} / ${size}.`); }
  };
  const selectPhoto = (index: number) => {
    const safeIndex = Math.max(0, Math.min(photos.length - 1, index));
    setPhotoIndex(safeIndex);
    const next = product.variants.find((item) => item.color === photos[safeIndex]?.color);
    if (!next || next.color === variant.color) return;
    setVariant(next);
    setAdded(false);
    setQuantity(cart.find((entry) => entry.product.id === product.id && entry.color === next.color && entry.size === size)?.quantity ?? 1);
    const stock = size ? next.stock[size] ?? 0 : 0;
    if (size && !stock) { setSize(''); setQuantity(1); setNotice('Choose an available size for this color.'); }
    else if (size && quantity > stock) { setQuantity(stock); setNotice(`Only ${stock} available in ${next.color} / ${size}.`); }
  };
  const sizes = ['S', 'M', 'L', 'XL'];
  const recommendations = catalog.filter((item) => item.id !== product.id).slice(0, 4);
  const addLine = async () => { if (addLock.current || added || !size || !available) return; addLock.current = true; setAdding(true); try { await onAdd(line); setAdded(true); } catch { setNotice('Could not add this item. Please try again.'); } finally { addLock.current = false; setAdding(false); } };
  return <Animated.View style={{ flex: 1, opacity: entrance, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}><SafeAreaView style={d.safe} edges={['top']}>
    <View style={d.header}><Pressable onPress={onBack} hitSlop={12} style={d.back}><Ionicons name="arrow-back" size={22} color="#171717" /></Pressable><Text style={d.headerTitle}>Overview</Text><View style={d.back} /></View>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={d.content}>
      <View style={d.hero}>
        <ScrollView ref={galleryRef} onMomentumScrollEnd={(event) => selectPhoto(Math.round(event.nativeEvent.contentOffset.y / 310))} onScrollEndDrag={(event) => { if (Math.abs(event.nativeEvent.velocity?.y ?? 0) < 0.01) selectPhoto(Math.round(event.nativeEvent.contentOffset.y / 310)); }} pagingEnabled nestedScrollEnabled showsVerticalScrollIndicator={false}>{photos.map((item, index) => <View key={`${product.id}-photo-${index}`} style={d.heroPage}><Image source={item.image} contentFit="contain" style={d.heroImage} /></View>)}</ScrollView>
        <Text style={d.photoCount}>{activePhoto?.color} · {activePhoto?.index} of {photos.filter((p) => p.color === activePhoto?.color).length}</Text>
        {photos.length > 1 && <View accessibilityLabel={`Photo ${photoIndex + 1} of ${photos.length}`} style={d.photoDots}>{photos.map((_, index) => <View key={`${product.id}-photo-dot-${index}`} style={[d.photoDot, index === photoIndex && d.photoDotActive]} />)}</View>}
      </View>
        <View style={d.ratingQty}>
        <View style={d.rating}>{!!product.rating && <><Text style={d.star}>★</Text><Text style={d.ratingText}>{product.rating.toFixed(1)}</Text><Text style={d.reviews}>({product.reviews})</Text></>}</View>
        <View style={d.qty}><Text style={d.qtyText}>Qty {selectedQuantity}</Text></View>
      </View>
      <Text style={d.name}>{product.name}</Text>
      <View style={d.priceLine}><Text style={[d.price, !!product.salePrice && d.sale]}>{currencyUGX(product.salePrice ?? product.price)}</Text>{!!product.salePrice && <Text style={d.old}>{currencyUGX(product.price)}</Text>}</View>
      <Text style={d.description}>{product.descriptor}. Made for everyday comfort and easy styling.</Text>
      <View style={d.variantHeading}><Text style={d.label}>Color</Text><Text style={d.variantName}>{variant.color}</Text></View>
      <View style={d.swatches}>{product.variants.map((item) => <Pressable key={item.color} accessibilityLabel={item.color} onPress={() => changeColor(item)} style={[d.swatchOuter, variant.color === item.color && d.swatchSelected]}><View style={[d.swatch, { backgroundColor: item.swatch }]} /></Pressable>)}</View>
      <Text style={d.label}>Size</Text><View style={d.sizes}>{sizes.map((item) => { const stock = variant.stock[item] ?? 0; return <Pressable key={item} disabled={!stock} onPress={() => { setSize(item); setQuantity(cart.find((entry) => entry.product.id === product.id && entry.color === variant.color && entry.size === item)?.quantity ?? 1); setAdded(false); setNotice(''); }} style={[d.sizeButton, size === item && d.sizeSelected, !stock && d.sizeDisabled]}><Text style={[d.sizeText, size === item && d.sizeSelectedText, !stock && d.sizeDisabledText]}>{item}</Text></Pressable>; })}</View>
      {!!notice && <Text style={d.notice}>{notice}</Text>}
      {size && !available && <Text style={d.notice}>Sold out in {variant.color} / {size}. Choose another size.</Text>}
      <View style={d.actions}>{cartEntry ? <View style={[d.action, d.black, d.cartQuantity]}><Pressable onPress={() => changeQuantity(selectedQuantity - 1)} style={d.cartQtyButton}><Text style={d.actionText}>−</Text></Pressable><Text style={d.actionText}>{selectedQuantity}</Text><Pressable disabled={selectedQuantity >= available} onPress={() => changeQuantity(selectedQuantity + 1)} style={d.cartQtyButton}><Text style={d.actionText}>+</Text></Pressable></View> : <Pressable disabled={!size || !available || adding} onPress={addLine} style={[d.action, d.black, (!size || !available || adding) && d.disabled]}><Ionicons name={added ? 'checkmark' : 'bag-add-outline'} size={17} color="#FFFFFF" /><Text style={d.actionText}>{adding ? 'Adding…' : added ? '✓ Added' : 'Add to cart'}</Text></Pressable>}<Pressable disabled={!size || !available} onPress={() => onBuy(line)} style={[d.action, d.green, (!size || !available) && d.disabled]}><Text style={d.buyText}>Shop now</Text></Pressable></View>
      <Text style={d.recommendTitle}>You may also like</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={d.recommendations}>{recommendations.map((item) => <Pressable key={item.id} onPress={() => onRecommend(item)} style={d.recCard}><View style={d.recImageBox}><Image source={item.image} contentFit="contain" style={d.recImage} /></View><Text numberOfLines={1} style={d.recName}>{item.name}</Text><Text style={d.recPrice}>{currencyUGX(item.salePrice ?? item.price)}</Text></Pressable>)}</ScrollView>
    </ScrollView>
  </SafeAreaView></Animated.View>;
}

const d = StyleSheet.create({ safe:{flex:1,backgroundColor:'#FFF'}, header:{height:50,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:17}, back:{width:42,height:42,justifyContent:'center'},headerTitle:{fontFamily:'Inter_700Bold',fontSize:19,color:'#171717'},content:{paddingHorizontal:18,paddingBottom:28},hero:{height:310,borderRadius:20,backgroundColor:'#F6F4F0',overflow:'hidden'},heroPage:{height:310,alignItems:'center',justifyContent:'center'},heroImage:{width:'90%',height:'90%'},photoCount:{position:'absolute',right:10,bottom:9,paddingHorizontal:9,paddingVertical:5,borderRadius:12,overflow:'hidden',backgroundColor:'rgba(255,255,255,.88)',fontFamily:'Inter_500Medium',fontSize:11,color:'#333'},photoDots:{position:'absolute',right:12,top:0,bottom:0,flexDirection:'column',alignItems:'center',justifyContent:'center',gap:6},photoDot:{width:5,height:5,borderRadius:3,backgroundColor:'rgba(23,23,23,0.35)'},photoDotActive:{height:13,backgroundColor:'#0067FF'},ratingQty:{height:46,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},rating:{flexDirection:'row',alignItems:'center',gap:5},star:{color:'#E9A823',fontSize:17},ratingText:{fontFamily:'Inter_600SemiBold',color:'#171717',fontSize:14},reviews:{fontFamily:'Inter_400Regular',color:'#85878B',fontSize:13},qty:{flexDirection:'row',alignItems:'center',gap:7},qtyText:{fontFamily:'Inter_600SemiBold',fontSize:13,color:'#171717',marginRight:2},disabled:{opacity:.42},name:{fontFamily:'Inter_700Bold',fontSize:23,lineHeight:29,color:'#171717'},priceLine:{flexDirection:'row',alignItems:'center',gap:9,marginTop:4},price:{fontFamily:'Inter_700Bold',fontSize:19,color:'#171717'},sale:{color:'#E44242'},old:{fontFamily:'Inter_400Regular',fontSize:14,color:'#85878B',textDecorationLine:'line-through'},description:{fontFamily:'Inter_400Regular',fontSize:14,lineHeight:21,color:'#676A6E',marginTop:7,marginBottom:18},variantHeading:{flexDirection:'row',gap:8,alignItems:'center',marginBottom:10},label:{fontFamily:'Inter_600SemiBold',fontSize:14,color:'#171717',marginBottom:10},variantName:{fontFamily:'Inter_400Regular',fontSize:14,color:'#686B6F'},swatches:{flexDirection:'row',gap:12,marginBottom:20},swatchOuter:{width:34,height:34,borderRadius:17,borderWidth:1,borderColor:'#D8D8D4',alignItems:'center',justifyContent:'center'},swatchSelected:{borderColor:'#171717',borderWidth:2},swatch:{width:24,height:24,borderRadius:12},sizes:{flexDirection:'row',gap:9,marginBottom:8},sizeButton:{width:45,height:42,borderRadius:12,borderWidth:1,borderColor:'#D9D9D5',alignItems:'center',justifyContent:'center'},sizeSelected:{backgroundColor:'#171717',borderColor:'#171717'},sizeDisabled:{backgroundColor:'#F3F2EF'},sizeText:{fontFamily:'Inter_600SemiBold',fontSize:14,color:'#171717'},sizeSelectedText:{color:'#FFF'},sizeDisabledText:{color:'#B6B6B2',textDecorationLine:'line-through'},notice:{fontFamily:'Inter_500Medium',fontSize:12,color:'#A14A22',marginVertical:6},actions:{flexDirection:'row',gap:10,marginTop:15,marginBottom:16},action:{height:50,flex:1,borderRadius:26,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7},cartQuantity:{flexDirection:'row',justifyContent:'space-evenly'},cartQtyButton:{minWidth:40,height:46,alignItems:'center',justifyContent:'center'},black:{backgroundColor:'#171717'},green:{backgroundColor:'#BDFF5F'},actionText:{fontFamily:'Inter_600SemiBold',fontSize:13,color:'#FFF'},buyText:{fontFamily:'Inter_600SemiBold',fontSize:14,color:'#171717'},recommendTitle:{fontFamily:'Inter_700Bold',fontSize:19,color:'#171717',marginTop:22,marginBottom:12},recommendations:{gap:10},recCard:{width:120},recImageBox:{height:118,borderRadius:14,backgroundColor:'#F6F4F0',alignItems:'center',justifyContent:'center'},recImage:{width:'90%',height:'90%'},recName:{fontFamily:'Inter_600SemiBold',fontSize:12,color:'#171717',marginTop:6},recPrice:{fontFamily:'Inter_700Bold',fontSize:13,color:'#171717',marginTop:3}});
