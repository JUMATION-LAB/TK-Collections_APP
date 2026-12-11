import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type EventType = 'sign_in' | 'order_confirmed' | 'payment_received' | 'delivery_dispatched' | 'delivery_delivered' | 'order_cancelled' | 'refund_confirmed';
type EventPayload = {
  ownerId?: string;
  eventKey?: string;
  eventType?: EventType;
  title?: string;
  message?: string;
  orderId?: string;
};

const allowed = new Set<EventType>(['sign_in', 'order_confirmed', 'payment_received', 'delivery_dispatched', 'delivery_delivered', 'order_cancelled', 'refund_confirmed']);
const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const projectUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!projectUrl || !serviceKey) return json({ error: 'Notification events are not configured.' }, 503);
  const authorization = request.headers.get('Authorization') ?? '';

  let body: EventPayload;
  try { body = await request.json(); } catch { return json({ error: 'A JSON request body is required.' }, 400); }
  if (!body.ownerId || !body.eventKey || !body.eventType || !allowed.has(body.eventType) || !body.title || !body.message) {
    return json({ error: 'Provide ownerId, stable eventKey, supported eventType, title, and message.' }, 400);
  }
  if (body.eventKey.length > 200 || body.title.length > 160 || body.message.length > 700 || (body.orderId?.length ?? 0) > 100) {
    return json({ error: 'Notification event fields exceed their allowed lengths.' }, 400);
  }

  if (body.eventType === 'sign_in') {
    const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    const userClient = createClient(projectUrl, Deno.env.get('SUPABASE_ANON_KEY') ?? serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${accessToken ?? ''}` } },
    });
    const { data, error } = await userClient.auth.getUser(accessToken);
    if (error || data.user?.id !== body.ownerId) return json({ error: 'A verified session for this shopper is required.' }, 401);
  } else if (authorization !== `Bearer ${serviceKey}`) {
    return json({ error: 'Purchase, delivery, and refund events require a trusted backend caller.' }, 401);
  }

  const admin = createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: inserted, error: insertError } = await admin.from('notifications').upsert({
    owner_id: body.ownerId,
    event_key: body.eventKey,
    event_type: body.eventType,
    title: body.title,
    message: body.message,
    order_id: body.orderId ?? null,
  }, { onConflict: 'owner_id,event_key', ignoreDuplicates: true }).select('id,owner_id,title,message,order_id').maybeSingle();
  if (insertError) return json({ error: 'Notification event could not be recorded.' }, 500);
  if (!inserted) return json({ created: false, duplicate: true });

  EdgeRuntime.waitUntil((async () => {
    try {
      const { data: tokens, error: tokenError } = await admin.from('device_push_tokens').select('expo_push_token').eq('owner_id', body.ownerId);
      if (tokenError || !tokens?.length) return;
      const messages = tokens.map(({ expo_push_token }) => ({
        to: expo_push_token,
        sound: 'default',
        channelId: 'orders',
        title: inserted.title.slice(0, 80),
        body: inserted.message.slice(0, 120),
        data: { notificationId: inserted.id, orderId: inserted.order_id, eventType: body.eventType },
      }));
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(messages),
      });
      if (!response.ok) console.error('Expo push service rejected the notification batch.', response.status);
    } catch (error) {
      console.error('Expo push dispatch failed.', error instanceof Error ? error.message : 'Unknown error');
    }
  })());
  return json({ created: true, notificationId: inserted.id });
});
