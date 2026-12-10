const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Coordinates = { latitude: number; longitude: number };
type GeoapifyAddress = {
  place_id?: string;
  formatted?: string;
  address_line1?: string;
  address_line2?: string;
  name?: string;
  street?: string;
  housenumber?: string;
  suburb?: string;
  district?: string;
  city?: string;
  county?: string;
  state?: string;
  country_code?: string;
  lat?: number;
  lon?: number;
};

type PlaceResult = {
  id: string;
  label: string;
  primary: string;
  secondary: string;
  areaName: string;
  coordinates: Coordinates;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function toPlace(item: GeoapifyAddress): PlaceResult | null {
  if (!Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return null;
  const primary = item.address_line1 || item.name || [item.housenumber, item.street].filter(Boolean).join(' ') || item.suburb || item.district || item.city || 'Selected point on map';
  const secondary = item.address_line2 || [item.suburb, item.district, item.city, item.state].filter(Boolean).filter((part, index, parts) => part !== primary && parts.indexOf(part) === index).join(', ');
  return {
    id: item.place_id || `${item.lat}-${item.lon}`,
    label: item.formatted || [primary, secondary].filter(Boolean).join(', '),
    primary,
    secondary,
    areaName: item.suburb || item.district || item.city || item.county || '',
    coordinates: { latitude: item.lat!, longitude: item.lon! },
  };
}

function isCoordinatePair(value: unknown): value is Coordinates {
  if (!value || typeof value !== 'object') return false;
  const coordinates = value as Partial<Coordinates>;
  return Number.isFinite(coordinates.latitude) && Number.isFinite(coordinates.longitude)
    && coordinates.latitude! >= -90 && coordinates.latitude! <= 90
    && coordinates.longitude! >= -180 && coordinates.longitude! <= 180;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Use POST for place lookup.' }, 405);

  const apiKey = Deno.env.get('GEOAPIFY_API_KEY');
  if (!apiKey) return json({ error: 'Address search is not configured.' }, 503);

  let body: { action?: string; query?: string; coordinates?: Coordinates };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'A JSON request body is required.' }, 400);
  }

  const url = new URL('https://api.geoapify.com/v1/geocode/');
  url.searchParams.set('format', 'json');
  url.searchParams.set('lang', 'en');
  url.searchParams.set('limit', '7');
  url.searchParams.set('apiKey', apiKey);

  if (body.action === 'autocomplete') {
    const query = body.query?.trim();
    if (!query || query.length < 3 || query.length > 160) return json({ error: 'Enter at least 3 characters.' }, 400);
    url.pathname += 'autocomplete';
    url.searchParams.set('text', `${query}, Kampala, Uganda`);
    url.searchParams.set('filter', 'countrycode:ug');
    url.searchParams.set('bias', 'proximity:32.5825,0.3476');
  } else if (body.action === 'reverse') {
    if (!isCoordinatePair(body.coordinates)) return json({ error: 'Valid latitude and longitude are required.' }, 400);
    url.pathname += 'reverse';
    url.searchParams.set('lat', String(body.coordinates.latitude));
    url.searchParams.set('lon', String(body.coordinates.longitude));
    url.searchParams.set('limit', '1');
  } else {
    return json({ error: 'Action must be autocomplete or reverse.' }, 400);
  }

  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) return json({ error: 'Address provider lookup failed.' }, 502);
    const result = await response.json() as { results?: GeoapifyAddress[] };
    const results = (result.results ?? []).filter((item) => {
      if (body.action === 'reverse') return true;
      return item.country_code?.toLowerCase() === 'ug';
    }).map(toPlace).filter((place): place is PlaceResult => place !== null);
    return json({ results });
  } catch {
    return json({ error: 'Address provider is unavailable. Try again.' }, 502);
  }
});
