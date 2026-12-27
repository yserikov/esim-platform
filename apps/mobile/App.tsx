import { useFonts } from 'expo-font';
import { DarkTheme, NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { StartupScreen } from './src/components/StartupBoundary';
import { startAppMetrica } from './src/analytics/appMetrica';
import { AuthProvider, useAuth } from './src/auth/AuthProvider';
import { linking } from './src/navigation/linking';
import { SavingsBalanceProvider } from './src/hooks/useSavingsBalance';
import { AppNavigator } from './src/navigation/AppNavigator';
import type { RootStackParamList } from './src/navigation/stack';
import { ServiceGate } from './src/service/ServiceGate';
import { useOnline } from './src/service/connectivity';
import { colors } from './src/theme';

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.background,
    card: colors.tabBar,
    text: colors.text,
    border: colors.tabBar,
  },
};

function RestoreOnReconnect() {
  const { retryRestore } = useAuth();
  const online = useOnline();
  const wasOffline = useRef(false);
  useEffect(() => {
    if (online && wasOffline.current) void retryRestore().catch(() => {});
    wasOffline.current = !online;
  }, [online, retryRestore]);
  return null;
}

function Navigation() {
  const auth = useAuth();
  const ref = useNavigationContainerRef<RootStackParamList>();
  const [ready, setReady] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const syncRoute = () => setSupportOpen(ref.getRootState()?.routes.some(route => route.name === 'Help' || route.name === 'SupportFaq') ?? false);

  useEffect(() => {
    if (ready && auth.expired) {
      ref.navigate('SessionExpired');
      auth.acknowledgeExpiry();
    }
  }, [auth, ready, ref]);

  return <ServiceGate supportOpen={supportOpen} onSupport={() => { if (ref.isReady()) ref.navigate('Help'); }}
    onEsims={() => {
      if (!ref.isReady()) return false;
      ref.navigate('Main', { screen: 'MyEsims' });
      return true;
    }}>
    <RestoreOnReconnect />
    <SavingsBalanceProvider>
      <NavigationContainer ref={ref} theme={theme} linking={linking} fallback={<StartupScreen />} onStateChange={syncRoute}
        onReady={() => { setReady(true); syncRoute(); }}>
        <AppNavigator />
      </NavigationContainer>
    </SavingsBalanceProvider>
  </ServiceGate>;
}

function FontGate() {
  const [attempt, setAttempt] = useState(0);
  useEffect(startAppMetrica, []);
  return <LoadedApp key={attempt} onRetry={() => setAttempt(value => value + 1)} />;
}

export default FontGate;

function LoadedApp({ onRetry }: { onRetry: () => void }) {
  const [fontTimeout, setFontTimeout] = useState(false);
  const [fontsLoaded, fontError] = useFonts({ InterTightBlack: require('./assets/fonts/InterTight-Black.ttf') });
  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const timer = setTimeout(() => setFontTimeout(true), 10_000);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);
  if (!fontsLoaded && !fontError) return <StartupScreen
    error={fontTimeout ? 'Загрузка шрифта заняла слишком много времени. Повторите запуск.' : undefined}
    onRetry={onRetry} />;
  if (__DEV__ && Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('visual') === 'installation') {
    const { InstallationPreview } = require('./qa/InstallationPreview');
    return <InstallationPreview />;
  }
  if (__DEV__ && Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('visual') === 'my-esims') {
    const { MyEsimsPreview } = require('./qa/MyEsimsPreview');
    return <MyEsimsPreview />;
  }
  if (__DEV__ && Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('visual') === 'bonus-exchange') {
    const { BonusExchangePreview } = require('./qa/BonusExchangePreview');
    return <BonusExchangePreview />;
  }
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <AuthProvider>
        <Navigation />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
