export type Product = {
  id: string;
  name: string;
  descriptor: string;
  category: 'Trending' | 'New' | 'Popular' | 'Top Selling';
  price: number;
  salePrice?: number;
  rating: number;
  reviews: number;
  image: number | string;
  collection: 'Men' | 'Women' | 'Unisex';
  variants: ProductVariant[];
}; 

export type ProductVariant = {
  color: string;
  swatch: string;
  stock: Record<string, number>;
  images: (number | string)[];
};

// Local merchandising and inventory fixture until product data is connected to Supabase.
export const catalog: Product[] = [
  { id: 'hoodie-red', name: 'Classic Hoodie', descriptor: 'Soft fleece · Unisex', category: 'Trending', collection: 'Unisex', price: 120_000, salePrice: 89_000, rating: 4.9, reviews: 249, image: require('../../products image/classic-pullover-hoodie/red/front.webp'), variants: [
    { color: 'Red', swatch: '#C92B32', stock: { S: 4, M: 8, L: 3, XL: 0 }, images: [require('../../products image/classic-pullover-hoodie/red/front.webp'), require('../../products image/classic-pullover-hoodie/red/back.webp')] },
    { color: 'Charcoal', swatch: '#353638', stock: { S: 2, M: 5, L: 2, XL: 1 }, images: [require('../../products image/classic-pullover-hoodie/charcoal/front.webp'), require('../../products image/classic-pullover-hoodie/charcoal/back.webp')] },
    { color: 'Cream', swatch: '#E8DFD0', stock: { S: 0, M: 3, L: 4, XL: 2 }, images: [require('../../products image/classic-pullover-hoodie/cream/front.webp'), require('../../products image/classic-pullover-hoodie/cream/back.webp')] },
  ] },
  { id: 'bomber-black', name: 'City Bomber Jacket', descriptor: 'Lightweight · Relaxed fit', category: 'Popular', collection: 'Men', price: 100_000, salePrice: 89_000, rating: 4.8, reviews: 184, image: require('../../products image/city-bomber-jacket/black/front.webp'), variants: [
    { color: 'Black', swatch: '#252525', stock: { S: 3, M: 5, L: 4, XL: 2 }, images: [require('../../products image/city-bomber-jacket/black/front.webp'), require('../../products image/city-bomber-jacket/black/back.webp')] },
    { color: 'Olive', swatch: '#66704A', stock: { S: 2, M: 4, L: 3, XL: 1 }, images: [require('../../products image/city-bomber-jacket/olive/front.webp'), require('../../products image/city-bomber-jacket/olive/back.webp')] },
    { color: 'Sand', swatch: '#C8B89D', stock: { S: 2, M: 3, L: 1, XL: 0 }, images: [require('../../products image/city-bomber-jacket/sand/front.webp'), require('../../products image/city-bomber-jacket/sand/back.webp')] },
  ] },
  { id: 'tee-white', name: 'Everyday Boxy Tee', descriptor: 'Cotton jersey · Boxy fit', category: 'Top Selling', collection: 'Unisex', price: 29_000, rating: 4.8, reviews: 312, image: require('../../products image/everyday-boxy-tee/white/front.webp'), variants: [
    { color: 'White', swatch: '#F4F2ED', stock: { S: 8, M: 12, L: 7, XL: 3 }, images: [require('../../products image/everyday-boxy-tee/white/front.webp'), require('../../products image/everyday-boxy-tee/white/back.png')] },
    { color: 'Black', swatch: '#242424', stock: { S: 5, M: 6, L: 3, XL: 1 }, images: [require('../../products image/everyday-boxy-tee/black/front.png'), require('../../products image/everyday-boxy-tee/black/back.png')] },
    { color: 'Cobalt', swatch: '#2458B8', stock: { S: 3, M: 5, L: 2, XL: 0 }, images: [require('../../products image/everyday-boxy-tee/cobalt/front.png'), require('../../products image/everyday-boxy-tee/cobalt/back.png')] },
  ] },
  { id: 'track-jacket-forest', name: 'Zip-Up Track Jacket', descriptor: 'Soft shell · Easy layer', category: 'New', collection: 'Men', price: 74_000, rating: 4.7, reviews: 92, image: require('../../products image/zip-up-track-jacket/forest/front.png'), variants: [
    { color: 'Forest', swatch: '#334F3B', stock: { S: 3, M: 5, L: 4, XL: 1 }, images: [require('../../products image/zip-up-track-jacket/forest/front.png'), require('../../products image/zip-up-track-jacket/forest/back.png')] },
    { color: 'Navy', swatch: '#263650', stock: { S: 2, M: 4, L: 2, XL: 0 }, images: [require('../../products image/zip-up-track-jacket/navy/front.png'), require('../../products image/zip-up-track-jacket/navy/back.png')] },
    { color: 'Slate', swatch: '#67717A', stock: { S: 1, M: 3, L: 2, XL: 1 }, images: [require('../../products image/zip-up-track-jacket/slate/front.png'), require('../../products image/zip-up-track-jacket/slate/back.png')] },
  ] },
  { id: 'cargo-stone', name: 'Relaxed Cargo Pants', descriptor: 'Cotton twill · Relaxed fit', category: 'Trending', collection: 'Men', price: 58_000, rating: 4.8, reviews: 156, image: require('../../products image/relaxed-cargo-pants/stone/front.png'), variants: [
    { color: 'Stone', swatch: '#B7AA93', stock: { S: 3, M: 5, L: 4, XL: 1 }, images: [require('../../products image/relaxed-cargo-pants/stone/front.png'), require('../../products image/relaxed-cargo-pants/stone/back.png')] },
    { color: 'Olive', swatch: '#65704A', stock: { S: 2, M: 5, L: 3, XL: 1 }, images: [require('../../products image/relaxed-cargo-pants/olive/front.png'), require('../../products image/relaxed-cargo-pants/olive/back.png')] },
    { color: 'Black', swatch: '#242424', stock: { S: 2, M: 4, L: 2, XL: 0 }, images: [require('../../products image/relaxed-cargo-pants/black/front.png'), require('../../products image/relaxed-cargo-pants/black/back.png')] },
  ] },
  { id: 'sweater-oatmeal', name: 'Ribbed Crewneck Sweater', descriptor: 'Soft knit · Regular fit', category: 'Popular', collection: 'Unisex', price: 64_000, rating: 4.9, reviews: 203, image: require('../../products image/ribbed-crewneck-sweater/oatmeal/front.png'), variants: [
    { color: 'Oatmeal', swatch: '#D7C8AE', stock: { S: 3, M: 6, L: 3, XL: 1 }, images: [require('../../products image/ribbed-crewneck-sweater/oatmeal/front.png'), require('../../products image/ribbed-crewneck-sweater/oatmeal/back.png')] },
    { color: 'Forest', swatch: '#364B3A', stock: { S: 2, M: 4, L: 2, XL: 1 }, images: [require('../../products image/ribbed-crewneck-sweater/forest/front.png'), require('../../products image/ribbed-crewneck-sweater/forest/back.png')] },
    { color: 'Burgundy', swatch: '#6D2739', stock: { S: 1, M: 3, L: 2, XL: 0 }, images: [require('../../products image/ribbed-crewneck-sweater/burgundy/front.png'), require('../../products image/ribbed-crewneck-sweater/burgundy/back.png')] },
  ] },
  { id: 'dress-sage', name: 'Relaxed Shirt Dress', descriptor: 'Cotton blend · Easy fit', category: 'New', collection: 'Women', price: 72_000, rating: 4.7, reviews: 88, image: require('../../products image/relaxed-shirt-dress/sage/front.png'), variants: [
    { color: 'Sage', swatch: '#9BAA91', stock: { S: 3, M: 5, L: 3, XL: 1 }, images: [require('../../products image/relaxed-shirt-dress/sage/front.png'), require('../../products image/relaxed-shirt-dress/sage/back.png')] },
    { color: 'Rust', swatch: '#A9593E', stock: { S: 2, M: 4, L: 2, XL: 0 }, images: [require('../../products image/relaxed-shirt-dress/rust/front.png'), require('../../products image/relaxed-shirt-dress/rust/back.png')] },
    { color: 'Black', swatch: '#252525', stock: { S: 1, M: 3, L: 2, XL: 1 }, images: [require('../../products image/relaxed-shirt-dress/black/front.png'), require('../../products image/relaxed-shirt-dress/black/back.png')] },
  ] },
  { id: 'denim-indigo', name: 'Straight-Leg Denim Jeans', descriptor: 'Everyday denim · Straight fit', category: 'Top Selling', collection: 'Men', price: 68_000, rating: 4.9, reviews: 271, image: require('../../products image/straight-leg-denim-jeans/indigo/front.png'), variants: [
    { color: 'Indigo', swatch: '#354767', stock: { S: 2, M: 6, L: 4, XL: 2 }, images: [require('../../products image/straight-leg-denim-jeans/indigo/front.png'), require('../../products image/straight-leg-denim-jeans/indigo/back.png')] },
    { color: 'Ecru', swatch: '#DED6C5', stock: { S: 3, M: 4, L: 2, XL: 1 }, images: [require('../../products image/straight-leg-denim-jeans/ecru/front.png'), require('../../products image/straight-leg-denim-jeans/ecru/back.png')] },
    { color: 'Washed Black', swatch: '#454545', stock: { S: 1, M: 3, L: 2, XL: 0 }, images: [require('../../products image/straight-leg-denim-jeans/washed-black/front.png'), require('../../products image/straight-leg-denim-jeans/washed-black/back.png')] },
  ] },
];
