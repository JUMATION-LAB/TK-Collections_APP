import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '@/lib/supabase';
import { createSignInNotification } from '@/components/home/notifications-service';

WebBrowser.maybeCompleteAuthSession();

export const authCallbackUrl = Linking.createURL('auth/callback', {
  scheme: 'tkcollections',
});

export async function signInWithGoogle({ recordSignIn = true }: { recordSignIn?: boolean } = {}) {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: authCallbackUrl,
      skipBrowserRedirect: true,
    },
  });
  if (error) throw error;
  if (!data.url) throw new Error('Supabase did not return a Google sign-in URL.');

  const result = await WebBrowser.openAuthSessionAsync(data.url, authCallbackUrl);
  if (result.type === 'cancel' || result.type === 'dismiss') return { cancelled: true };
  if (result.type !== 'success' || !result.url) {
    throw new Error('Google sign-in did not finish. Please try again.');
  }

  await completeAuthCallback(result.url);
  if (recordSignIn) void createSignInNotification().catch((cause) => console.warn('Sign-in notification was not recorded.', cause instanceof Error ? cause.message : 'Unknown error'));
  return { cancelled: false };
}

export async function completeAuthCallback(url: string) {
  const callback = new URL(url);
  const errorDescription = callback.searchParams.get('error_description');
  if (errorDescription) throw new Error(errorDescription);

  const code = callback.searchParams.get('code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return;
  }

  const hash = new URLSearchParams(callback.hash.replace(/^#/, ''));
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (error) throw error;
  }
}
