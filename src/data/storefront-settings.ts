import { setDeliveryPricingConfig, type DeliveryPriceBand } from '@/data/delivery-zones';
import { sellerContact as fallbackContact } from '@/data/seller-contact';
import { supabase } from '@/lib/supabase';

export type SellerContact = { whatsapp: string; phone: string };
export type PromoSlide = { id: string; title: string; detail: string; buttonLabel: string; image: string; destinationType: 'collection' | 'category' | 'product' | 'offers'; destinationValue: string | null };

export async function loadRemoteStorefrontSettings(): Promise<{ contact: SellerContact; slides: PromoSlide[] }> {
  const [pricingResult, settingsResult, slidesResult] = await Promise.all([
    supabase.from('delivery_pricing_config').select('origin_latitude,origin_longitude,fee_bands').eq('id', 1).maybeSingle(),
    supabase.from('seller_settings').select('whatsapp_phone,call_phone').eq('id', 1).maybeSingle(),
    supabase.from('promotional_slides').select('id,image_path,headline,supporting_copy,button_label,destination_type,destination_value,sort_order').eq('active', true).order('sort_order').order('created_at'),
  ]);
  if (pricingResult.data && !pricingResult.error) {
    const bands = (pricingResult.data.fee_bands as { throughMeters: number; feeUgx: number }[]).map((band, index, all): DeliveryPriceBand => ({ more_than_meters: index ? all[index - 1].throughMeters : null, through_meters: band.throughMeters, fee_ugx: band.feeUgx }));
    bands.push({ more_than_meters: bands.at(-1)?.through_meters ?? 0, through_meters: null, fee_ugx: null });
    setDeliveryPricingConfig({ origin: { latitude: pricingResult.data.origin_latitude, longitude: pricingResult.data.origin_longitude }, bands });
  }
  const contact = settingsResult.data ? { whatsapp: settingsResult.data.whatsapp_phone, phone: settingsResult.data.call_phone } : fallbackContact;
  const slides = (slidesResult.data ?? []).map((slide) => ({
    id: slide.id, title: slide.headline, detail: slide.supporting_copy, buttonLabel: slide.button_label,
    image: supabase.storage.from('product-images').getPublicUrl(slide.image_path).data.publicUrl,
    destinationType: slide.destination_type as PromoSlide['destinationType'], destinationValue: slide.destination_value,
  }));
  return { contact, slides };
}
