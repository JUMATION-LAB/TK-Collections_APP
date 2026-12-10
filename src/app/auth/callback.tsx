import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';

import { completeAuthCallback } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function AuthCallbackScreen() {
  const params = useLocalSearchParams<{ code?: string; error?: string; error_description?: string }>();
  const [message, setMessage] = useState('Completing sign-in…');

  useEffect(() => {
    let active = true;
    const finish = async () => {
      try {
        if (params.error_description || params.error) {
          throw new Error(params.error_description ?? 'Sign-in was cancelled.');
        }
        if (typeof params.code === 'string') {
          await completeAuthCallback(`tkcollections://auth/callback?code=${encodeURIComponent(params.code)}`);
        }
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!data.session) throw new Error('No active session was returned. Please sign in again.');
        if (active) router.replace('/home');
      } catch (error) {
        if (active) {
          setMessage(error instanceof Error ? error.message : 'Sign-in could not be completed.');
          setTimeout(() => router.replace('/signup'), 1800);
        }
      }
    };
    void finish();
    return () => { active = false; };
  }, [params.code, params.error, params.error_description]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#0067FF" />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', padding: 28 },
  message: { color: '#171717', fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 24, textAlign: 'center', marginTop: 18 },
});
