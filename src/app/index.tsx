import Ionicons from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const colors = {
  cream: '#F8F1E8',
  ink: '#171717',
  body: '#393939',
  blue: '#0067FF',
  lime: '#BDFF5F',
  inactive: '#C9C6C1',
};

type Viewport = { width: number; height: number };

function Pagination({ activeIndex, bottom }: { activeIndex: number; bottom: number }) {
  return (
    <View style={[styles.pagination, { bottom }]} accessibilityLabel={`Slide ${activeIndex + 1} of 3`}>
      {[0, 1, 2].map((index) => (
        <View
          key={index}
          style={[styles.pageDot, index === activeIndex ? styles.activeDot : styles.inactiveDot]}
        />
      ))}
    </View>
  );
}

function NextButton({ onPress, top }: { onPress: () => void; top: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Next slide"
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => [styles.arrowHitTarget, { top }, pressed && styles.pressed]}>
      <View style={styles.arrowCircle}>
        <Ionicons name="arrow-forward" size={19} color={colors.ink} />
      </View>
    </Pressable>
  );
}

export default function WelcomeFlow() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const pagerRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const [viewport, setViewport] = useState<Viewport>({ width: 0, height: 0 });
  const [activeIndex, setActiveIndex] = useState(0);
  const width = viewport.width || windowWidth;
  const height = viewport.height || windowHeight;

  const handleLayout = useCallback((event: { nativeEvent: { layout: Viewport } }) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setViewport((current) =>
      current.width === nextWidth && current.height === nextHeight
        ? current
        : { width: nextWidth, height: nextHeight },
    );
  }, []);

  const handleScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const nextIndex = Math.max(
        0,
        Math.min(2, Math.round(event.nativeEvent.contentOffset.x / width)),
      );
      setActiveIndex(nextIndex);
    },
    [width],
  );

  const advanceOneSlide = useCallback(() => {
    if (activeIndex >= 2) return;
    pagerRef.current?.scrollTo({ x: (activeIndex + 1) * width, animated: true });
  }, [activeIndex, width]);

  const paginationBottom = insets.bottom + 22;
  const titleTop = Math.max(insets.top + 32, height * 0.22);
  const heroBottom = Math.max(insets.bottom + 48, height * 0.055);
  const arrowTop = height * 0.51;

  return (
    <View style={styles.root} onLayout={handleLayout}>
      <StatusBar style={activeIndex === 2 ? 'light' : 'dark'} />
      <ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleScrollEnd}
        style={styles.pager}
        contentContainerStyle={{ height }}>
        <View style={[styles.slide, styles.creamSlide, { width, height }]}>
          <Text style={[styles.brandWordmark, { top: titleTop }]}>TK-Collections</Text>
          <Text style={[styles.slideOneTagline, { top: titleTop + 38 }]}>
            Everyday wear, your way.
          </Text>
          <Image
            accessibilityLabel="Red TK-Collections hoodie"
            contentFit="contain"
            source={require('../../assets/images/onboarding-red-hoodie.png')}
            style={[styles.hoodieImage, { width: width * 0.96, height: height * 0.57, bottom: heroBottom }]}
            transition={180}
          />
          <NextButton onPress={advanceOneSlide} top={arrowTop} />
          <Pagination activeIndex={activeIndex} bottom={paginationBottom} />
        </View>

        <View style={[styles.slide, styles.creamSlide, { width, height }]}>
          <Text style={[styles.slideTitle, { top: titleTop }]}>
            Find your next fit.
          </Text>
          <Text style={[styles.slideDescription, { top: titleTop + 39 }]}>
            From hoodies to sneakers, put your look together.
          </Text>
          <Image
            accessibilityLabel="Hoodie, tee, sneakers, and bag from the TK-Collections outfit"
            contentFit="contain"
            source={require('../../assets/images/tk-collections-signup-collage.png')}
            style={[styles.outfitImage, { width: width * 0.96, height: height * 0.61, bottom: heroBottom }]}
            transition={180}
          />
          <NextButton onPress={advanceOneSlide} top={arrowTop} />
          <Pagination activeIndex={activeIndex} bottom={paginationBottom} />
        </View>

        <View style={[styles.slide, styles.finalSlide, { width, height }]}>
          <Image
            accessibilityLabel="Model wearing a deep green TK-Collections hoodie"
            contentFit="cover"
            source={require('../../assets/images/onboarding-fashion-portrait.png')}
            style={StyleSheet.absoluteFill}
            transition={180}
          />
          <LinearGradient
            colors={['transparent', 'rgba(6, 20, 12, 0.24)', 'rgba(6, 20, 12, 0.78)']}
            locations={[0, 0.42, 1]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.finalGradient}
            pointerEvents="none"
          />
          <View style={[styles.finalCopy, { bottom: insets.bottom + 150 }]}>
            <Text style={styles.finalTitle}>Make it yours.</Text>
            <Text style={styles.finalDescription}>
              Discover clothing that fits your style.
            </Text>
          </View>
          <Pagination activeIndex={activeIndex} bottom={insets.bottom + 92} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Get Started"
            onPress={() => router.push('/signup')}
            style={({ pressed }) => [
              styles.getStartedButton,
              { bottom: insets.bottom + 24, left: 24, right: 24 },
              pressed && styles.pressed,
            ]}>
            <Text style={styles.getStartedLabel}>Get Started</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  pager: {
    flex: 1,
  },
  slide: {
    overflow: 'hidden',
    position: 'relative',
  },
  creamSlide: {
    backgroundColor: colors.cream,
  },
  brandWordmark: {
    position: 'absolute',
    left: 24,
    right: 24,
    textAlign: 'center',
    color: colors.ink,
    fontFamily: 'Inter_700Bold',
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
  },
  slideOneTagline: {
    position: 'absolute',
    left: 24,
    right: 24,
    textAlign: 'center',
    color: colors.body,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 24,
  },
  slideTitle: {
    position: 'absolute',
    left: 24,
    right: 24,
    textAlign: 'center',
    color: colors.ink,
    fontFamily: 'Inter_700Bold',
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.45,
  },
  slideDescription: {
    position: 'absolute',
    left: 28,
    right: 28,
    textAlign: 'center',
    color: colors.body,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 24,
  },
  hoodieImage: {
    position: 'absolute',
    alignSelf: 'center',
  },
  outfitImage: {
    position: 'absolute',
    alignSelf: 'center',
  },
  arrowHitTarget: {
    position: 'absolute',
    right: 14,
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    shadowColor: '#1A160F',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.13,
    shadowRadius: 6,
    elevation: 3,
  },
  pagination: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pageDot: {
    height: 5,
    borderRadius: 3,
  },
  activeDot: {
    width: 22,
    backgroundColor: colors.blue,
  },
  inactiveDot: {
    width: 5,
    backgroundColor: colors.inactive,
  },
  finalSlide: {
    backgroundColor: '#183B2A',
  },
  finalGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '56%',
  },
  finalCopy: {
    position: 'absolute',
    left: 24,
    right: 24,
  },
  finalTitle: {
    color: '#FFFFFF',
    fontFamily: 'Inter_700Bold',
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.7,
  },
  finalDescription: {
    color: '#FFFFFF',
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 24,
    marginTop: 6,
  },
  getStartedButton: {
    position: 'absolute',
    height: 56,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lime,
  },
  getStartedLabel: {
    color: colors.ink,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    lineHeight: 22,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }],
  },
});
