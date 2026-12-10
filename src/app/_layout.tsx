import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { Redirect, Stack, usePathname } from 'expo-router';
import { AuthProvider, useAuth } from '@/providers/auth-provider';

function AppRoutes() {
  const { session, loading } = useAuth();
  const pathname = usePathname();

  if (loading) return null;
  if (!session && pathname === '/home') return <Redirect href="/signup" />;
  if (session && pathname !== '/home' && pathname !== '/auth/callback') return <Redirect href="/home" />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#FFFFFF' },
      }}
    />
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  if (!fontsLoaded) return null;

  return <AuthProvider><AppRoutes /></AuthProvider>;
}
