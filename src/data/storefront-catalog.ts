import { catalog as bundledCatalog, type Product, type ProductVariant } from '@/data/catalog';
import { supabase } from '@/lib/supabase';

type RemoteMedia = { color: string | null; storage_path: string; sort_order: number; is_primary: boolean };
type RemoteProduct = { id: string; name: string; descriptor: string; category: Product['category']; collection: Product['collection']; price_ugx: number; sale_price_ugx: number | null; rating: number | null; reviews: number | null; variants: Omit<ProductVariant, 'images'>[]; product_media: RemoteMedia[] | null };

function mediaUrl(path: string) { return supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl; }

function toProduct(row: RemoteProduct): Product {
  const fallback = bundledCatalog.find((product) => product.id === row.id);
  const media = [...(row.product_media ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  const variants = row.variants.map((variant) => ({
    ...variant,
    images: media.filter((image) => image.color === variant.color || image.color === null).map((image) => mediaUrl(image.storage_path)),
  })).map((variant, index) => ({ ...variant, images: variant.images.length ? variant.images : fallback?.variants[index]?.images ?? [fallback?.image].filter(Boolean) as (number | string)[] }));
  const primary = media.find((image) => image.is_primary) ?? media[0];
  return {
    id: row.id, name: row.name, descriptor: row.descriptor, category: row.category, collection: row.collection,
    price: row.price_ugx, salePrice: row.sale_price_ugx ?? undefined, rating: row.rating ?? fallback?.rating ?? 0,
    reviews: row.reviews ?? fallback?.reviews ?? 0, image: primary ? mediaUrl(primary.storage_path) : variants[0]?.images[0] ?? fallback?.image ?? '', variants,
  };
}

/** Fetches the active admin-managed catalog. The bundled fixture remains a safe offline fallback. */
export async function loadStorefrontCatalog(): Promise<Product[]> {
  const { data, error } = await supabase
    .from('commerce_products')
    .select('id,name,descriptor,category,collection,price_ugx,sale_price_ugx,rating,reviews,variants,product_media(color,storage_path,sort_order,is_primary)')
    .eq('active', true)
    .is('archived_at', null)
    .order('featured', { ascending: false })
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data as RemoteProduct[]).map(toProduct);
}
