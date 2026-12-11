import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

function authTimeFromToken(token: string) {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(base64 + '='.repeat((4 - base64.length % 4) % 4));
    const claims = JSON.parse(decoded) as { auth_time?: unknown };
    return typeof claims.auth_time === 'number' ? claims.auth_time : null;
  } catch {
    return null;
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Use POST for account deletion.' }, 405);

  const authorization = request.headers.get('Authorization') ?? '';
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return json({ error: 'Sign in again before deleting your account.' }, 401);

  let body: { confirmation?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'A JSON request body is required.' }, 400);
  }
  if (body.confirmation !== 'DELETE') return json({ error: 'Explicit DELETE confirmation is required.' }, 400);

  const authTime = authTimeFromToken(accessToken);
  const now = Math.floor(Date.now() / 1000);
  if (!authTime || authTime > now + 30 || now - authTime > 5 * 60) {
    return json({ error: 'For your security, sign in again within five minutes before deleting your account.' }, 403);
  }

  const projectUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!projectUrl || !serviceRoleKey) return json({ error: 'Account deletion is not configured on the server.' }, 503);

  const userClient = createClient(projectUrl, Deno.env.get('SUPABASE_ANON_KEY') ?? serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !data.user) return json({ error: 'Your session could not be verified. Sign in again.' }, 401);

  const admin = createClient(projectUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: deleteError } = await admin.auth.admin.deleteUser(data.user.id);
  if (deleteError) return json({ error: 'The account could not be deleted. Please contact TK-Collections support.' }, 500);

  return json({ deleted: true });
});
