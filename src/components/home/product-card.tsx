import Ionicons from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Product } from '@/data/catalog';

const money = (amount: number) => `UGX ${Math.round(amount).toLocaleString('en-UG')}`;

export function ProductCard({ product, onOpen, singleColumn = false, cartQuantity = 0 }: { product: Product; onOpen: () => void; singleColumn?: boolean; cartQuantity?: number }) {
  const [liked, setLiked] = useState(false);
  const discount = product.salePrice
    ? Math.round((1 - product.salePrice / product.price) * 100)
    : 0;

  return (
    <View style={[styles.card, singleColumn && styles.wideCard]}>
      <Pressable accessibilityRole="button" onPress={onOpen} style={[styles.imagePanel, singleColumn && styles.wideImagePanel]}>
        <Image source={product.image} contentFit="contain" style={[styles.productImage, singleColumn && styles.wideProductImage]} transition={150} />
        {discount > 0 && <View style={styles.discount}><Text style={styles.discountText}>-{discount}%</Text></View>}
        <Pressable accessibilityRole="button" accessibilityLabel={liked ? 'Remove from favorites' : 'Add to favorites'} onPress={() => setLiked((value) => !value)} style={styles.favorite}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={18} color={liked ? '#E44242' : '#171717'} />
        </Pressable>
      </Pressable>
      <View style={styles.ratingRow}>
        <Text style={styles.star}>★</Text>
        <Text style={styles.rating}>{product.rating.toFixed(1)}</Text>
        <Text style={styles.reviews}>({product.reviews})</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={onOpen}><Text numberOfLines={2} style={styles.name}>{product.name}</Text></Pressable>
      <Text numberOfLines={1} style={styles.descriptor}>{product.descriptor}</Text>
      <View style={styles.priceRow}>
        <Text style={[styles.price, !!product.salePrice && styles.salePrice]}>{money(product.salePrice ?? product.price)}</Text>
        {!!product.salePrice && <Text style={styles.oldPrice}>{money(product.price)}</Text>}
      </View>
      <Pressable accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
        <Ionicons name={cartQuantity > 0 ? 'bag-check-outline' : 'bag-add-outline'} size={16} color="#FFFFFF" />
        <Text style={styles.addLabel}>{cartQuantity > 0 ? `In cart · ${cartQuantity}` : 'Add to cart'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: 0, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 8, borderWidth: 1, borderColor: '#F0EFEC' },
  wideCard: { flex: 0, width: '100%', padding: 12 },

  imagePanel: { height: 150, borderRadius: 13, backgroundColor: '#F7F5F1', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  wideImagePanel: { height: 250 },

  productImage: { width: '88%', height: '90%' },
  wideProductImage: { width: '76%', height: '94%' },

  discount: { position: 'absolute', left: 7, top: 7, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: '#E84444' },

  discountText: { color: '#FFFFFF', fontFamily: 'Inter_600SemiBold', fontSize: 10, lineHeight: 13 },
  
  favorite: { position: 'absolute', right: 7, top: 7, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  star: { color: '#E9A823', fontSize: 13, lineHeight: 16 },
  rating: { color: '#171717', fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16 },
  reviews: { color: '#85878B', fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 16 },
  name: { minHeight: 38, color: '#171717', fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 19, marginTop: 4 },
  descriptor: { color: '#777A7E', fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 15, marginTop: 1 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 25, marginTop: 4 },
  price: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 15, lineHeight: 20 },
  salePrice: { color: '#E44242' },
  oldPrice: { color: '#85878B', fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 15, textDecorationLine: 'line-through' },
  addButton: { height: 37, borderRadius: 20, backgroundColor: '#171717', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 7 },
  addLabel: { color: '#FFFFFF', fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 17 },
  pressed: { opacity: 0.8 },
});
