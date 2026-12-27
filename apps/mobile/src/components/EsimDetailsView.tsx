import { GlassActionButton } from './GlassActionButton';
import { Image } from 'expo-image';
import { canShareLink, shareLink } from '../navigation/shareLink';
import { orderPath } from '../navigation/sharePaths';
import { ScrollView } from '../ui/ScrollView';
import { Pressable, View } from '../ui/Surface';
import { fonts, StyleSheet } from '../ui/design';
import { Text } from '../ui/Text';
import type { OrderData } from '../../../../packages/shared/contracts/checkout';
import type { CatalogEsim } from '../../../../packages/shared/contracts/catalog';
import { orderCountry, orderStateLabel } from '../orders/display';
import { formatDuration } from '../tariffs/tariffs';
import { CountryFlag } from './CountryFlag';
import { EsimAllowance } from './EsimAllowance';
import { colors } from '../theme';

const installIcon = require('../../assets/my-esims/details-qr.svg');

function displayDate(value: string | null | undefined, includeTime = false) {
  const timestamp = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(timestamp)) return 'Пока нет данных';
  const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(timestamp);
  if (!includeTime) return date;
  const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(timestamp);
  return `${date}, ${time}`;
}

export function EsimDetailsView({ order, country, topInset, bottomInset, onBack, onInstall }: {
  order: OrderData; country?: CatalogEsim; topInset: number; bottomInset: number;
  onBack: () => void; onInstall: () => void;
}) {
  const duration = formatDuration(order.tariff.duration);
  const destination = country ? { ...country, image_url: country.image_url ?? order.esim.image } : orderCountry(order);
  const network = country?.network?.trim();
  const status = orderStateLabel(order);
  const packageRows = [
    ['Длительность', duration],
    ['Активирована', displayDate(order.activated_at)],
    ['Истекает', displayDate(order.expires_at, true)],
  ];
  return <View style={s.screen} testID="esim-details">
    <ScrollView style={s.scroll} testID="esim-details-scroll" contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[s.content, { paddingTop: topInset + 8, paddingBottom: Math.max(120, bottomInset) }]}>
      <View style={s.nav} testID="esim-details-nav">
        <GlassActionButton action="back" onPress={onBack} testID="esim-details-back" />
        <Text style={[s.title, s.navTitle]} accessibilityRole="header">Моя eSIM</Text>
        <GlassActionButton action="share" disabled={!canShareLink()} testID="esim-details-share" onPress={() => void shareLink(orderPath(order.id, true), `Гигнали! · Моя eSIM — ${order.esim.name}`, `Срок пакета: ${duration}`)} />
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
      <Pressable onPress={onInstall} style={({ pressed }) => [s.action, pressed && s.pressed]} accessibilityRole="button" testID="esim-details-install">
        <Image source={installIcon} style={s.icon} contentFit="contain" accessible={false} />
        <Text style={s.actionText}>Установка</Text>
      </Pressable>
      <View style={s.package} testID="esim-details-package">
        <Text style={s.title} accessibilityRole="header">Пакет</Text>
        {packageRows.map(([label, value], index) => <View key={label} style={[s.detail, index < packageRows.length - 1 && s.divider]}>
          <Text style={[s.detailText, s.detailLabel]}>{label}</Text>
          <Text style={[s.detailText, s.detailValue]}>{value}</Text>
        </View>)}
      </View>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  content: { width: '100%', paddingHorizontal: 12, gap: 12 },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 12 },
  navTitle: { flex: 1, textAlign: 'center' },
  title: { fontFamily: fonts.display, fontSize: 20, lineHeight: 25, fontWeight: '900', letterSpacing: -0.4, color: colors.text },
  esimCard: { padding: 18, borderRadius: 28, cornerSmoothing: 0.6, backgroundColor: colors.surface, gap: 18 },
  destination: { minHeight: 47, flexDirection: 'row', alignItems: 'center', gap: 12 },
  countryCopy: { flex: 1, minWidth: 0 },
  countryTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, fontWeight: '900', letterSpacing: -0.44, color: colors.text },
  network: { fontFamily: fonts.text, fontSize: 13, lineHeight: 19, color: colors.mutedText },
  badge: { maxWidth: '40%', paddingLeft: 8, paddingRight: 10, paddingVertical: 4, borderRadius: 12, cornerSmoothing: 0.6, backgroundColor: colors.selectedTab },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.text },
  action: { paddingHorizontal: 8, paddingVertical: 12, borderRadius: 20, cornerSmoothing: 0.6, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 6 },
  icon: { width: 22, height: 22 },
  actionText: { fontSize: 13, lineHeight: 19, fontWeight: '600', color: colors.text, textAlign: 'center' },
  package: { padding: 16, borderRadius: 24, cornerSmoothing: 0.6, backgroundColor: colors.surface, gap: 2 },
  detail: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, paddingVertical: 10 },
  divider: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  detailText: { fontSize: 15, lineHeight: 21, letterSpacing: -0.06, flexShrink: 1 },
  detailLabel: { color: 'rgba(255,255,255,0.6)' },
  detailValue: { color: colors.text, fontWeight: '600', textAlign: 'right' },
  pressed: { opacity: 0.72 },
});
