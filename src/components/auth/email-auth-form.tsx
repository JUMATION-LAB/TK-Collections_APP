import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { supabase } from '@/lib/supabase';
import { createSignInNotification } from '@/components/home/notifications-service';

type Mode = 'signup' | 'signin';

const ink = '#171717';
const blue = '#0067FF';                           
const lime = '#BDFF5F';

export function EmailAuthForm() {
  const [mode, setMode] = useState<Mode>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmationPending, setConfirmationPending] = useState(false);

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode);
    setMessage('');
    setConfirmationPending(false);
  };

  const submit = async () => {
    if (busy) return;
    setMessage('');
    setConfirmationPending(false);
    const normalizedEmail = email.trim();
    if (!normalizedEmail || !password) {
      setMessage('Enter your email and password to continue.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { emailRedirectTo: 'tkcollections://auth/callback' },
        });
        if (error) throw error;
        if (data.session) {
          void createSignInNotification().catch((cause) => console.warn('Sign-in notification was not recorded.', cause instanceof Error ? cause.message : 'Unknown error'));
          router.replace('/home');
        }
        else {
          setConfirmationPending(true);
          setMessage('Check your email to confirm your account');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
        if (error) throw error;
        void createSignInNotification().catch((cause) => console.warn('Sign-in notification was not recorded.', cause instanceof Error ? cause.message : 'Unknown error'));
        router.replace('/home');
      }
    } catch (error) {
      const description = error instanceof Error ? error.message : 'Something went wrong. Please try again.';
      setMessage(description);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backText}>‹</Text>
          </Pressable>
          <View style={styles.heading}>
            <Text style={styles.title}>{mode === 'signup' ? 'Create your account' : 'Welcome back'}</Text>
            <Text style={styles.subtitle}>
              {mode === 'signup' ? 'Sign up to find your next favourite fit.' : 'Sign in to continue to your collection.'}
            </Text>
          </View>

          <Text style={styles.label}>Email</Text>
          <TextInput
            accessibilityLabel="Email"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor="#85878B"
            returnKeyType="next"
            style={styles.input}
            textContentType="emailAddress"
            value={email}
          />
          <Text style={styles.label}>Password</Text>
          <TextInput
            accessibilityLabel="Password"
            autoCapitalize="none"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            onChangeText={setPassword}
            onSubmitEditing={submit}
            placeholder="Enter your password"
            placeholderTextColor="#85878B"
            returnKeyType="go"
            secureTextEntry
            style={styles.input}
            textContentType={mode === 'signup' ? 'newPassword' : 'password'}
            value={password}
          />

          {!!message && <Text accessibilityRole="alert" style={[styles.message, confirmationPending && styles.success]}>{message}</Text>}

          {confirmationPending ? (
            <Pressable accessibilityRole="button" onPress={() => switchMode('signin')} style={styles.primaryButton}>
              <Text style={styles.primaryLabel}>Sign in</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={submit}
              style={({ pressed }) => [styles.primaryButton, pressed && !busy && styles.pressed, busy && styles.disabled]}>
              {busy ? <ActivityIndicator color={ink} /> : <Text style={styles.primaryLabel}>{mode === 'signup' ? 'Create account' : 'Sign in'}</Text>}
            </Pressable>
          )}

          <Pressable accessibilityRole="button" disabled={busy} onPress={() => switchMode(mode === 'signup' ? 'signin' : 'signup')} style={styles.modeLink}>
            <Text style={styles.modeText}>
              {mode === 'signup' ? 'Already have an account? ' : 'New to TK-Collections? '}
              <Text style={styles.modeAccent}>{mode === 'signup' ? 'Sign in' : 'Create account'}</Text>
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 10, paddingBottom: 28 },
  backButton: { width: 48, height: 48, justifyContent: 'center' },
  backText: { color: ink, fontFamily: 'Inter_400Regular', fontSize: 38, lineHeight: 42 },
  heading: { marginTop: 24, marginBottom: 38 },
  title: { color: ink, fontFamily: 'Inter_700Bold', fontSize: 28, lineHeight: 34, letterSpacing: -0.5 },
  subtitle: { color: '#484A4F', fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 24, marginTop: 8 },
  label: { color: ink, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, marginBottom: 8 },
  input: { minHeight: 54, borderWidth: 1, borderColor: '#DADDE2', borderRadius: 14, paddingHorizontal: 16, color: ink, fontFamily: 'Inter_400Regular', fontSize: 16, marginBottom: 22 },
  message: { color: '#A32323', fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, marginTop: -2, marginBottom: 18 },
  success: { color: '#356D00' },
  primaryButton: { minHeight: 54, borderRadius: 28, backgroundColor: lime, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  primaryLabel: { color: ink, fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22 },
  disabled: { opacity: 0.65 },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  modeLink: { alignSelf: 'center', paddingVertical: 20, paddingHorizontal: 10 },
  modeText: { color: '#484A4F', fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  modeAccent: { color: blue, fontFamily: 'Inter_600SemiBold' },
});
