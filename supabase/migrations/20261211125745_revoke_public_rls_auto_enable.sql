-- This legacy SECURITY DEFINER helper is not used by the application. Keep it unavailable through the Data API.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
