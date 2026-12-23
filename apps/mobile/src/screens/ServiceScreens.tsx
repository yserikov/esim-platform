import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback } from 'react';
import { ActivityIndicator } from 'react-native';

import { useAuth } from '../auth/AuthProvider';
import { LoadFailure, ServiceState } from '../components/ServiceState';
import { useCatalogCategories } from '../hooks/useCatalogCategories';
import { useCatalogTariffs } from '../hooks/useCatalogTariffs';
import type { RootStackParamList } from '../navigation/stack';
import { linkId } from '../navigation/sharePaths';
import { useOnline } from '../service/connectivity';
import { useSkeletonGate } from '../hooks/useSkeletonGate';
import { TariffSkeleton } from '../components/SkeletonLayouts';
import { InviteFriendScreen } from './InviteFriendScreen';
import { View } from '../ui/Surface';
import { StyleSheet } from '../ui/design';
import { colors } from '../theme';

type MissingProps = NativeStackScreenProps<RootStackParamList, 'NotFound'>;
export function NotFoundScreen({ navigation }: MissingProps) {
  return <ServiceState kind="not-found" primary={{ label: 'На главную', onPress: () => navigation.reset({ index: 0, routes: [{ name: 'Main', params: { screen: 'Search' } }] }) }} />;
}

export function SessionExpiredScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'SessionExpired'>) {
  const online = useOnline();
  return <ServiceState kind="session" primary={{ label: 'Войти по почте', disabled: !online, onPress: () => navigation.replace('EmailSignIn') }} />;
}

export function TariffLinkScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'TariffLink'>) {
  const id = linkId(route.params.esimId);
  const initialTariffId = route.params.tariff;
  const { state, reload } = useCatalogTariffs(id);
  const gate = useSkeletonGate(state.status === 'loading');
  useFocusEffect(useCallback(() => {
    if (!id || (state.status === 'error' && state.httpStatus === 404)) navigation.replace('NotFound');
    else if (state.status === 'ready') {
      if (state.data.esim.country_iso2 === 'XG') navigation.replace('WorldTariffs', { bundle: state.data.esim, initialTariffId });
      else navigation.replace('CountryTariffs', { country: state.data.esim, initialTariffId });
    }
  }, [id, initialTariffId, navigation, state]));
  if (state.status === 'error' || gate.timedOut) return <LoadFailure title="Тарифы не загрузились" onRetry={() => { gate.restart(); reload(); }} top={80} />;
  return gate.visible ? <TariffSkeleton /> : null;
}

export function RegionLinkScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'RegionLink'>) {
  const { state, reload } = useCatalogCategories();
  const gate = useSkeletonGate(state.status === 'loading');
  const { categoryTitle, tariff } = route.params;
  useFocusEffect(useCallback(() => {
    if (state.status !== 'ready') return;
    const category = state.categories.find(item => item.title === categoryTitle);
    if (category) navigation.replace('RegionTariffs', { category, initialTariffId: tariff });
    else navigation.replace('NotFound');
  }, [categoryTitle, navigation, state, tariff]));
  if (state.status === 'error' || gate.timedOut) return <LoadFailure title="Регион не загрузился" onRetry={() => { gate.restart(); reload(); }} top={80} />;
  return gate.visible ? <TariffSkeleton /> : null;
}

export function OrderLinkScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'OrderLink'>) {
  const { user, loading } = useAuth();
  const online = useOnline();
  const orderId = linkId(route.params.orderId);
  const details = route.params.details === '1';
  useFocusEffect(useCallback(() => {
    if (!orderId) navigation.replace('NotFound');
    else if (user && !loading) navigation.replace('OrderStatus', { orderId, details });
  }, [details, loading, navigation, orderId, user]));
  if (loading || user || !orderId) {
    return <View style={styles.center}><ActivityIndicator color={colors.accent} accessibilityLabel="Загружаем заказ" /></View>;
  }
  return <ServiceState kind="session" primary={{ label: 'Войти по почте', disabled: !online, onPress: () => navigation.navigate('EmailSignIn') }} />;
}

export function InviteLinkScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'InviteLink'>) {
  return <InviteFriendScreen onBack={() => navigation.goBack()} onSignIn={() => navigation.navigate("EmailSignIn")} initialCode={route.params?.code} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
});
