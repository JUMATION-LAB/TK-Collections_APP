import { supabase } from '@/lib/supabase';
import type { DeliveryCoordinates } from '@/data/delivery-zones';

export type PlaceResult = {
  id: string;
  label: string;
  primary: string;
  secondary: string;
  areaName: string;
  coordinates: DeliveryCoordinates;
};

type DeliveryLocationResult = Partial<PlaceResult> & {
  formatted?: string;
  name?: string;
  address_line1?: string;
  address_line2?: string;
  suburb?: string;
  district?: string;
  city?: string;
  lat?: number;
  lon?: number;
  latitude?: number;
  longitude?: number;
};

type DeliveryLocationResponse = {
  results?: DeliveryLocationResult[];
  place?: DeliveryLocationResult | null;
};

const DELIVERY_LOOKUP_FUNCTION = 'quick-handler';
const SUPABASE_PROJECT_HOST = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL!).host;
const LOOKUP_TIMEOUT_MS = 12_000;

function normalizePlace(value: DeliveryLocationResult | null | undefined): PlaceResult | null {
  if (!value) return null;
  const latitude = value.coordinates?.latitude ?? value.latitude ?? value.lat;
  const longitude = value.coordinates?.longitude ?? value.longitude ?? value.lon;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const primary = value.primary || value.address_line1 || value.name || value.label || value.formatted || 'Selected point on map';
  const secondary = value.secondary || value.address_line2 || [value.suburb, value.district, value.city].filter(Boolean).filter((part) => part !== primary).join(', ');
  return {
    id: value.id || `${latitude}-${longitude}`,
    label: value.label || value.formatted || [primary, secondary].filter(Boolean).join(', '),
    primary,
    secondary,
    areaName: value.areaName || value.suburb || value.district || value.city || '',
    coordinates: { latitude: latitude!, longitude: longitude! },
  };
}

async function invokeDeliveryLocation(action: 'autocomplete' | 'reverse', body: Record<string, unknown>, signal?: AbortSignal) {
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort();
  signal?.addEventListener('abort', abortFromCaller, { once: true });
  const timeout = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  let data: DeliveryLocationResponse | null = null;
  let error: Error | null = null;
  try {
    const result = await supabase.functions.invoke<DeliveryLocationResponse>(DELIVERY_LOOKUP_FUNCTION, {
      body: { action, ...body },
      signal: controller.signal,
    });
    data = result.data;
    error = result.error;
  } catch (cause) {
    error = cause instanceof Error ? cause : new Error('Address lookup failed.');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abortFromCaller);
  }
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    const timedOut = controller.signal.aborted && !signal?.aborted;
    if (__DEV__) console.warn(`[quick-handler] project=${SUPABASE_PROJECT_HOST} action=${action} failed; ${timedOut ? `timeout after ${LOOKUP_TIMEOUT_MS}ms` : `HTTP ${status ?? 'network error'}`}`);
    throw new Error(timedOut ? 'Address lookup timed out. Retry.' : `Address ${action} failed${status ? ` (HTTP ${status})` : ''}.`);
  }
  const results = data?.results ?? [];
  if (__DEV__) {
    const first = results[0];
    const hasCoordinates = Boolean(first && (first.coordinates || (Number.isFinite(first.lat) && Number.isFinite(first.lon)) || (Number.isFinite(first.latitude) && Number.isFinite(first.longitude))));
    console.info(`[quick-handler] project=${SUPABASE_PROJECT_HOST} action=${action} returned HTTP 200; responseKeys=${data ? Object.keys(data).sort().join(',') : 'none'}; results=${results.length}; firstKeys=${first ? Object.keys(first).sort().join(',') : 'none'}; firstLabel=${Boolean(first?.label)}; coordinates=${hasCoordinates}`);
  }
  return results;
}

export async function searchKampalaPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const results = await invokeDeliveryLocation('autocomplete', { query: query.trim() }, signal);
  const places = results.map(normalizePlace).filter((place): place is PlaceResult => !!place);
  if (__DEV__ && results.length !== places.length) console.warn(`[quick-handler] autocomplete dropped ${results.length - places.length} result(s) without usable coordinates`);
  return places;
}

export async function reverseGeocode(coordinates: DeliveryCoordinates, signal?: AbortSignal): Promise<PlaceResult | null> {
  const results = await invokeDeliveryLocation('reverse', { coordinates }, signal);
  return normalizePlace(results[0]);
}
