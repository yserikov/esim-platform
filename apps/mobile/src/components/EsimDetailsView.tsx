import { GlassActionButton } from './GlassActionButton';
import { Image } from 'expo-image';
import { useState, type PropsWithChildren } from 'react';
import { Modal, Share } from 'react-native';
import { ScrollView } from '../ui/ScrollView';
import { AnimatedView, Pressable, View } from '../ui/Surface';
import { fonts, StyleSheet } from '../ui/design';
import { Text } from '../ui/Text';
import type { OrderData } from '../../../../packages/shared/contracts/checkout';
import type { CatalogEsim } from '../../../../packages/shared/contracts/catalog';
import { orderCountry, orderDataLabel, orderStateLabel } from '../orders/display';
import { formatDuration } from '../tariffs/tariffs';
import { CountryFlag } from './CountryFlag';
import { EsimAllowance } from './EsimAllowance';
import { colors } from '../theme';
import { modalDragStyle, useModalSwipe } from '../hooks/useModalSwipe';

const assets = {
  topUp: require('../../assets/my-esims/details-plus.svg'),
  install: require('../../assets/my-esims/details-qr.svg'),
};

function displayDate(value: string | null | undefined, includeTime = false) {
  const timestamp = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(timestamp)) return 'Пока нет данных';
  const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(timestamp);
  if (!includeTime) return date;
  const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(timestamp);
  return `${date}, ${time}`;
}

export function EsimDetailsView({ order, country, initialTopUp = false, topInset, bottomInset, onBack, onInstall, onCatalog }: {
  order: OrderData; country?: CatalogEsim; initialTopUp?: boolean; topInset: number; bottomInset: number;
  onBack: () => void; onInstall: () => void; onCatalog: () => void;
}) {
  const [topUp, setTopUp] = useState(initialTopUp);
  const [error, setError] = useState('');
  const duration = formatDuration(order.tariff.duration);
  const destination = country ? { ...country, image_url: country.image_url ?? order.esim.image } : orderCountry(order);
  const network = country?.network?.trim();
  const status = orderStateLabel(order);
  const packageRows = [
    ['Длительность', duration],
    ['Активирована', displayDate(order.activated_at)],
    ['Истекает', displayDate(order.expires_at, true)],
  ];
  const share = async () => {
    try { await Share.share({ message: `${order.esim.name} · ${orderDataLabel(order)} · ${duration}` }); }
    catch { setError('Не удалось поделиться'); }
  };

  return <View style={s.screen} testID="esim-details">
    <ScrollView style={s.scroll} contentInsetAdjustmentBehavior="never" contentContainerStyle={[s.content, { paddingTop: topInset + 8, paddingBottom: bottomInset + 20 }]}>
      <View style={s.nav}>
        <GlassActionButton action="back" onPress={onBack} />
        <Text style={[s.title, s.navTitle]} accessibilityRole="header">Моя eSIM</Text>
        <GlassActionButton action="share" onPress={share} testID="esim-details-share" />
      </View>
      <View style={s.esimCard} testID="esim-details-card">
        <View style={s.destination}>
          <CountryFlag key={`${destination.id}-${destination.country_iso2}-${destination.image_url}`} country={destination} size={40} />
          <View style={s.countryCopy}>
            <Text style={s.countryTitle} numberOfLines={1}>{order.esim.name}</Text>
            {!!network && <Text style={s.network} numberOfLines={1}>{network}</Text>}
          </View>
          <View style={s.badge}><Text style={s.badgeText}>{status === 'В сети' ? 'в сети' : status}</Text></View>
        </View>
        <EsimAllowance order={order} />
      </View>
      <View style={s.actions}>
        <Pressable onPress={() => setTopUp(true)} style={({ pressed }) => [s.action, s.topUp, pressed && s.pressed]} accessibilityRole="button" testID="esim-details-top-up">
          <Image source={assets.topUp} style={s.icon} contentFit="contain" accessible={false} />
          <Text style={s.actionText}>Докупить</Text>
        </Pressable>
        <Pressable onPress={onInstall} style={({ pressed }) => [s.action, pressed && s.pressed]} accessibilityRole="button" testID="esim-details-install">
          <Image source={assets.install} style={s.icon} contentFit="contain" accessible={false} />
          <Text style={s.actionText}>Установка</Text>
        </Pressable>
      </View>
      <View style={s.package} testID="esim-details-package">
        <Text style={s.title} accessibilityRole="header">Пакет</Text>
        {packageRows.map(([label, value], index) => <View key={label} style={[s.detail, index < packageRows.length - 1 && s.divider]}>
          <Text style={[s.detailText, s.detailLabel]}>{label}</Text>
          <Text style={[s.detailText, s.detailValue]}>{value}</Text>
        </View>)}
      </View>
      {!!error && <Text style={s.muted} accessibilityRole="alert">{error}</Text>}
    </ScrollView>
    {topUp && <TopUpSheet onClose={() => setTopUp(false)}>
      <Text style={s.muted}>Пополнение и смена страны на этой eSIM пока недоступны.</Text>
      <View style={s.card}>
        <Text style={s.body}>Новая поездка</Text>
        <Text style={s.muted}>Можно приобрести отдельную eSIM для другой страны. Её потребуется установить.</Text>
      </View>
      <Pressable onPress={() => { setTopUp(false); onCatalog(); }} style={s.button}><Text style={s.body}>Выбрать новую eSIM</Text></Pressable>
    </TopUpSheet>}
  </View>;
}

function TopUpSheet({ children, onClose }: PropsWithChildren<{ onClose: () => void }>) {
  const swipe = useModalSwipe(onClose, { waitForShow: true });
  return <Modal visible transparent animationType="none" onRequestClose={onClose} onShow={swipe.onShow}>
    <View style={s.overlay}>
      <AnimatedView pointerEvents="none" style={[StyleSheet.absoluteFill, s.backdrop, swipe.backdropStyle]} />
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Закрыть" />
      <AnimatedView {...swipe.panHandlers} onLayout={swipe.onLayout} style={[s.sheet, swipe.panelStyle, modalDragStyle]} accessibilityViewIsModal>
        <View style={s.sheetHeader}>
          <Text style={[s.title, s.sheetTitle]} accessibilityRole="header">Докупить</Text>
          <GlassActionButton action="close" onPress={onClose} accessibilityLabel="Закрыть пополнение" testID="top-up-close" />
        </View>
        {children}
      </AnimatedView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  content: { width: '100%', paddingHorizontal: 12, gap: 12 },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 12 },
  navTitle: { flex: 1, textAlign: 'center' },
  title: { fontFamily: fonts.display, fontSize: 20, lineHeight: 25, fontWeight: '900', letterSpacing: -0.4, color: colors.text },
  esimCard: { padding: 18, borderRadius: 28, cornerSmoothing: 1, backgroundColor: colors.surface, gap: 18 },
  destination: { minHeight: 47, flexDirection: 'row', alignItems: 'center', gap: 12 },
  countryCopy: { flex: 1, minWidth: 0 },
  countryTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, fontWeight: '900', letterSpacing: -0.44, color: colors.text },
  network: { fontSize: 13, lineHeight: 19, color: colors.mutedText },
  badge: { maxWidth: '40%', paddingLeft: 8, paddingRight: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: colors.selectedTab },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.text },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, minWidth: 0, paddingHorizontal: 8, paddingVertical: 12, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 6 },
  topUp: { backgroundColor: colors.tariffAccent },
  icon: { width: 22, height: 22 },
  actionText: { fontSize: 13, lineHeight: 19, fontWeight: '600', color: colors.text, textAlign: 'center' },
  package: { padding: 16, borderRadius: 24, backgroundColor: colors.surface, gap: 2 },
  detail: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 10 },
  divider: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  detailText: { fontSize: 15, lineHeight: 21, letterSpacing: -0.06, flexShrink: 1 },
  detailLabel: { color: 'rgba(255,255,255,0.6)' },
  detailValue: { color: colors.text, fontWeight: '600', textAlign: 'right' },
  body: { fontSize: 14, lineHeight: 20, color: colors.text },
  muted: { fontSize: 14, lineHeight: 20, color: colors.mutedText },
  card: { padding: 18, borderRadius: 24, backgroundColor: colors.surface, gap: 16 },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.65)' },
  sheet: { padding: 24, paddingBottom: 40, borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: '#1d1d20', gap: 16, width: '100%' },
  button: { backgroundColor: colors.tariffAccent, padding: 18, borderRadius: 16, alignItems: 'center' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetTitle: { flex: 1, fontSize: 22, lineHeight: 28 },
  pressed: { opacity: 0.72 },
});
