export type DeliveryCoordinates = { latitude: number; longitude: number };

export type DeliveryPriceBand = {
  more_than_meters: number | null;
  through_meters: number | null;
  fee_ugx: number | null;
};

// Pricing origin set to the Makerere University place pin supplied by the user.
// Keep the origin and distance bands together here for delivery UI and future admin editing.
export const deliveryPricingConfig: {
  origin: DeliveryCoordinates | null;
  bands: DeliveryPriceBand[];
} = {
  origin: { latitude: 0.3326347, longitude: 32.5685861 },
  bands: [
    { more_than_meters: null, through_meters: 1_500, fee_ugx: 3_000 },
    { more_than_meters: 1_500, through_meters: 2_000, fee_ugx: 4_000 },
    { more_than_meters: 2_000, through_meters: 3_000, fee_ugx: 5_000 },
    { more_than_meters: 3_000, through_meters: 5_000, fee_ugx: 7_000 },
    { more_than_meters: 5_000, through_meters: null, fee_ugx: null },
  ],
};

export function setDeliveryPricingConfig(next: { origin: DeliveryCoordinates | null; bands: DeliveryPriceBand[] }) {
  deliveryPricingConfig.origin = next.origin;
  deliveryPricingConfig.bands = next.bands;
}

export type DeliveryPricing = {
  distanceMeters: number | null;
  feeUgx: number | null;
  quoteRequired: boolean;
  originConfigured: boolean;
};

// Avoid floating-point noise assigning a point mathematically on a boundary to the next band.
const DISTANCE_COMPARISON_EPSILON_METERS = 1e-6;

export function distanceBetweenMeters(from: DeliveryCoordinates, to: DeliveryCoordinates) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function priceFromOrigin(coordinates: DeliveryCoordinates, origin: DeliveryCoordinates | null): DeliveryPricing {
  if (!origin) return { distanceMeters: null, feeUgx: null, quoteRequired: true, originConfigured: false };
  const distanceMeters = distanceBetweenMeters(coordinates, origin);
  const band = deliveryPricingConfig.bands.find(({ more_than_meters, through_meters }) =>
    (more_than_meters === null || distanceMeters > more_than_meters + DISTANCE_COMPARISON_EPSILON_METERS)
    && (through_meters === null || distanceMeters <= through_meters + DISTANCE_COMPARISON_EPSILON_METERS));
  const feeUgx = band?.fee_ugx ?? null;
  return { distanceMeters, feeUgx, quoteRequired: feeUgx === null, originConfigured: true };
}

export function calculateDeliveryPricing(coordinates: DeliveryCoordinates) {
  return priceFromOrigin(coordinates, deliveryPricingConfig.origin);
}
