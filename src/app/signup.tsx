import { Image } from 'expo-image';
import Ionicons from '@react-native-vector-icons/ionicons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signInWithGoogle } from '@/lib/auth';

const colors = {
  lime: '#BDFF5F',
  blue: '#0067FF',
  ink: '#171717',
  supporting: '#484A4F',
  muted: '#6B6E73',
  white: '#FFFFFF',
  border: '#DADDE2',
  warmGray: '#F4F4F2',
  paleLime: '#F4FBE9',
  paleBlue: '#EAF2FF',
};

function ProviderButton({
  label,
  variant,
  children,
  onPress,
  disabled = false,
}: {
  label: string;
  variant: 'apple' | 'google' | 'email';
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.providerButton,
        styles[`${variant}Button`],
        pressed && styles.pressed,
      ]}>
      <View style={styles.buttonContent}>
        {children}
        <Text style={[styles.providerLabel, variant === 'apple' && styles.appleLabel]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function Decoration() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={styles.dotGrid}>
        {Array.from({ length: 12 }, (_, index) => (
          <View key={index} style={[styles.dot, index % 4 === 1 && styles.blueDot]} />
        ))}
      </View>
      <View style={styles.cornerWash} />
      <View style={styles.cornerAccent} />
    </View>
  );
}

export default function SignUpStartPage() {
  const { height } = useWindowDimensions();
  const heroHeight = useMemo(() => Math.min(360, Math.max(210, height * 0.43)), [height]);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState('');

  const handleGoogle = async () => {
    if (googleBusy) return;
    setGoogleError('');
    setGoogleBusy(true);
    try {
      const result = await signInWithGoogle();
      if (!result.cancelled) router.replace('/home');
    } catch (error) {
      setGoogleError(error instanceof Error ? error.message : 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <Decoration />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}>
        <View style={styles.page}>
          <View style={[styles.hero, { height: heroHeight }]}>
            <View style={styles.heroDisc} />
            <Image
              accessibilityLabel="TK-Collections clothing and sneaker collage"
              contentFit="contain"
              source={require('../../assets/images/tk-collections-signup-collage.png')}
              style={styles.heroImage}
              transition={180}
            />
            <View style={styles.heroStrokeOne} />
            <View style={styles.heroStrokeTwo} />
            <View style={styles.heroStrokeThree} />
          </View>

          <View style={styles.copy}>
            <Text style={styles.titleFirstLine}>Comfort Begins</Text>
            <View style={styles.titleSecondLine}>
              <Text style={styles.titleDark}>with the </Text>
              <Text style={styles.titleBlue}>Future </Text>
              <View style={styles.todayWrap}>
                <Text style={styles.titleBlue}>Today</Text>
                <View style={styles.todayUnderline} />
              </View>
            </View>
            <Text style={styles.description}>
              {'Step into style and performance\nwith our premium sneakers.'}
            </Text>
          </View>

          <View style={styles.actions}>
            <ProviderButton label="Continue with Apple" variant="apple">
              <Image
                accessibilityLabel="Apple"
                contentFit="contain"
                source={require('../../assets/images/apple-signin-logo.png')}
                style={styles.providerIcon}
              />
            </ProviderButton>
            <ProviderButton
              label={googleBusy ? 'Connecting to Google…' : 'Continue with Google'}
              variant="google"
              onPress={handleGoogle}
              disabled={googleBusy}>
              {googleBusy ? <ActivityIndicator size="small" color={colors.ink} /> : <Image
                accessibilityLabel="Google"
                contentFit="contain"
                source={require('../../assets/images/google-g.png')}
                style={styles.providerIcon}
              />}
            </ProviderButton>
            {!!googleError && <Text accessibilityRole="alert" style={styles.googleError}>{googleError}</Text>}
            <ProviderButton label="Continue with email" variant="email" onPress={() => router.push('/email-auth')}>
              <Ionicons name="mail-outline" size={20} color="#171717" />
            </ProviderButton>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.white,
  },
  scrollContent: {
    flexGrow: 1,
  },
  page: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 5,
    paddingBottom: 18,
    justifyContent: 'space-between',
  },
  hero: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  heroDisc: {
    position: 'absolute',
    width: '73%',
    aspectRatio: 1,
    maxWidth: 282,
    maxHeight: 282,
    borderRadius: 180,
    backgroundColor: colors.lime,
    opacity: 0.34,
    transform: [{ translateY: -5 }],
  },
  heroImage: {
    width: '100%',
    height: '100%',
    zIndex: 1,
  },
  heroStrokeOne: {
    position: 'absolute',
    right: '13%',
    top: '15%',
    width: 21,
    height: 4,
    borderRadius: 4,
    backgroundColor: colors.blue,
    transform: [{ rotate: '-47deg' }],
    opacity: 0.88,
  },
  heroStrokeTwo: {
    position: 'absolute',
    right: '9%',
    top: '20%',
    width: 15,
    height: 4,
    borderRadius: 4,
    backgroundColor: colors.blue,
    transform: [{ rotate: '-12deg' }],
    opacity: 0.65,
  },
  heroStrokeThree: {
    position: 'absolute',
    right: '17%',
    top: '11%',
    width: 13,
    height: 4,
    borderRadius: 4,
    backgroundColor: colors.blue,
    transform: [{ rotate: '-74deg' }],
    opacity: 0.5,
  },
  copy: {
    alignItems: 'center',
    marginTop: 2,
  },
  titleFirstLine: {
    color: colors.ink,
    fontFamily: 'Inter_700Bold',
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -0.8,
    textAlign: 'center',
  },
  titleSecondLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -1,
  },
  titleDark: {
    color: colors.ink,
    fontFamily: 'Inter_700Bold',
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -0.8,
  },
  titleBlue: {
    color: colors.blue,
    fontFamily: 'Inter_700Bold',
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -0.8,
  },
  todayWrap: {
    position: 'relative',
    paddingBottom: 3,
  },
  todayUnderline: {
    position: 'absolute',
    left: 2,
    right: 1,
    bottom: 0,
    height: 3,
    borderRadius: 4,
    backgroundColor: colors.lime,
    transform: [{ rotate: '-2deg' }],
  },
  description: {
    color: colors.supporting,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
    marginTop: 8,
  },
  actions: {
    width: '100%',
    gap: 9,
    marginTop: 18,
  },
  providerButton: {
    width: '100%',
    minHeight: 50,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appleButton: {
    backgroundColor: '#000000',
  },
  googleButton: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emailButton: {
    backgroundColor: colors.warmGray,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  providerLabel: {
    color: colors.ink,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: -0.1,
  },
  appleLabel: {
    color: colors.white,
  },
  providerIcon: {
    width: 20,
    height: 20,
  },
  dotGrid: {
    position: 'absolute',
    top: 48,
    left: 18,
    width: 24,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    opacity: 0.55,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.lime,
  },
  blueDot: {
    backgroundColor: colors.paleBlue,
  },
  cornerWash: {
    position: 'absolute',
    right: -35,
    bottom: -25,
    width: 118,
    height: 76,
    borderTopLeftRadius: 100,
    backgroundColor: colors.paleLime,
    transform: [{ rotate: '-9deg' }],
  },
  cornerAccent: {
    position: 'absolute',
    right: 9,
    bottom: 8,
    width: 47,
    height: 4,
    borderRadius: 5,
    backgroundColor: colors.paleBlue,
    transform: [{ rotate: '-25deg' }],
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
  googleError: {
    color: '#A32323',
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
});
