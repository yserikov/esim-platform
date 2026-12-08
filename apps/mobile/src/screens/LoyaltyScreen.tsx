import { Image } from 'expo-image';
import { useState } from 'react';
import { Platform } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CountryFlag } from '../components/CountryFlag';
import { GlassActionButton } from '../components/GlassActionButton';
import { getCountries } from '../catalog/catalog';
import { useCatalogCategories } from '../hooks/useCatalogCategories';
import { useSavingsBalance } from '../hooks/useSavingsBalance';
import type { RootStackParamList } from '../navigation/stack';
import { colors } from '../theme';
import { ScrollView } from '../ui/ScrollView';
import { Pressable, View } from '../ui/Surface';
import { fonts, StyleSheet } from '../ui/design';
import { Text } from '../ui/Text';
import { InviteFriendScreen } from './InviteFriendScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Loyalty'>;
const number = new Intl.NumberFormat('ru-RU');
const art = {
  title: require('../../assets/savings/exchange-title.svg'),
  price: require('../../assets/savings/exchange-price.svg'),
  cutout: require('../../assets/savings/exchange-cutout.svg'),
  perforation: require('../../assets/savings/exchange-line.svg'),
  sim: require('../../assets/savings/exchange-sim.svg'),
  check: require('../../assets/savings/exchange-check.svg'),
  selected: require('../../assets/savings/exchange-selected.svg'),
};

export function LoyaltyScreen({ route, navigation }: Props) {
  return route.params.mode === 'invite'
    ? <InviteFriendScreen onBack={() => navigation.goBack()} />
    : <ExchangeSavingsScreen navigation={navigation} />;
}

function ExchangeSavingsScreen({ navigation }: Pick<Props, 'navigation'>) {
  const insets = useSafeAreaInsets();
  const { state: balance } = useSavingsBalance();
  const { state: catalog } = useCatalogCategories();
  const [selectedId, setSelectedId] = useState<string>();
  const countries = catalog.status === 'ready' ? getCountries(catalog.categories) : [];
  const featured = ['AM', 'GE'].flatMap(code => countries.filter(country => country.country_iso2 === code).slice(0, 1));
  const selected = featured.find(country => country.id === selectedId) ?? featured[0];
  const amount = balance.status === 'ready' ? number.format(balance.amount) + ' ₽' : balance.status === 'unavailable' ? '0 ₽' : '—';

  return <ScrollView style={s.screen} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}
    testID="screen-savings-exchange" contentContainerStyle={[s.content, {
      paddingTop: (Platform.OS === 'web' ? 48 : insets.top) + 8,
      paddingBottom: Math.max(42, insets.bottom + 8),
      paddingHorizontal: Math.max(12, insets.left, insets.right),
    }]}>
    <View style={s.inset}><GlassActionButton action="back" onPress={() => navigation.goBack()} /></View>
    <View style={[s.inset, s.heading]} accessibilityRole="header" accessibilityLabel="Меняем копилку на eSIM">
      <Text style={s.title}>Меняем копилку</Text>
      <View style={s.stickerSlot}>
        <View style={s.sticker}>
          <Image source={art.title} style={s.stickerImage} accessible={false} />
          <Text style={[s.title, s.stickerText]}>на eSIM</Text>
        </View>
      </View>
    </View>
    <View style={s.ticket} testID="savings-exchange-ticket">
      <View style={s.ticketTop}>
        <Text style={s.ticketLabel}>Бесплатная eSIM</Text>
        <Text style={s.ticketTitle} numberOfLines={1} adjustsFontSizeToFit>{selected?.display_name || 'Пакет eSIM'}</Text>
        <View style={s.price}>
          <Image source={art.price} style={s.priceImage} accessible={false} />
          <Text style={s.priceText}>—</Text>
        </View>
      </View>
      <View style={s.perforation}>
        <Image source={art.cutout} style={[s.cutout, s.leftCutout]} accessible={false} />
        <View style={s.lineSlot}><Image source={art.perforation} style={s.line} accessible={false} /></View>
        <Image source={art.cutout} style={[s.cutout, s.rightCutout]} accessible={false} />
      </View>
      <View style={s.ticketBottom}>
        <View style={s.ticketCopy}>
          <Text style={s.ticketLabel}>В копилке</Text>
          <Text style={s.optionText} testID="savings-exchange-balance">{amount}</Text>
        </View>
        <View style={s.simBadge}><Image source={art.sim} style={s.sim} accessible={false} /></View>
      </View>
    </View>
    <View style={s.countries}>
      <View style={s.countryHeading}>
        <Text style={s.cardTitle} accessibilityRole="header">Куда летите?</Text>
        <Pressable onPress={() => navigation.navigate('Main', { screen: 'Countries' })}
          accessibilityRole="button" testID="savings-exchange-countries"><Text style={s.muted}>все страны</Text></Pressable>
      </View>
      {featured.map((country, index) => {
        const active = selected?.id === country.id;
        return <Pressable key={country.id} onPress={() => setSelectedId(country.id)} accessibilityRole="radio"
          accessibilityState={{ checked: active }} testID={`savings-exchange-${country.country_iso2}`}
          style={[s.countryRow, index < featured.length - 1 && s.divider]}>
          <CountryFlag country={country} size={36} />
          <Text style={[s.optionText, s.countryName]}>{country.display_name}</Text>
          <View style={[s.radio, active && s.radioActive]}>
            {active && <Image source={art.selected} style={s.check} accessible={false} />}
          </View>
        </Pressable>;
      })}
      {!featured.length && <Text style={s.muted}>Направления можно посмотреть в каталоге.</Text>}
    </View>
    <View style={[s.inset, s.conditions]}>
      <View style={s.condition}>
        <Image source={art.check} style={s.check} accessible={false} />
        <Text style={s.muted}>Копилка сохраняется для будущих поездок</Text>
      </View>
      <Text style={s.muted}>Обмен на eSIM пока недоступен.</Text>
    </View>
    <View style={s.footer}>
      <Pressable disabled accessibilityRole="button" accessibilityState={{ disabled: true }} style={s.action}>
        <Text style={s.optionText}>Получить бесплатно</Text>
      </Pressable>
    </View>
  </ScrollView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, gap: 12 },
  inset: { paddingHorizontal: 12, alignItems: 'flex-start' },
  heading: { paddingTop: 4, paddingBottom: 8, gap: 2 },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 36, fontWeight: '900', color: colors.text },
  stickerSlot: { width: 126, height: 44, alignItems: 'center', justifyContent: 'center' },
  sticker: { width: 125, height: 41, transform: [{ rotate: '1.5deg' }] },
  stickerImage: { width: 125, height: 41 },
  stickerText: { position: 'absolute', top: 3, left: 11, color: colors.ink },
  ticket: { height: 200, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.tariffAccent },
  ticketTop: { height: 106, paddingTop: 18, paddingHorizontal: 20 },
  ticketLabel: { fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.75)' },
  ticketTitle: { marginRight: 64, fontFamily: fonts.accent, fontSize: 40, lineHeight: 44, fontWeight: '900', color: colors.text },
  price: { position: 'absolute', top: 19, right: 34, width: 55, height: 35, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-1.5deg' }] },
  priceImage: { position: 'absolute', width: 55, height: 35 },
  priceText: { fontSize: 24, lineHeight: 30, fontWeight: '900', color: colors.ink },
  perforation: { height: 24, justifyContent: 'center' },
  cutout: { position: 'absolute', width: 24, height: 24 },
  leftCutout: { left: -12 },
  rightCutout: { right: -12 },
  lineSlot: { marginHorizontal: 24, overflow: 'hidden', alignItems: 'center' },
  line: { width: 303, height: 1.5, flexShrink: 0 },
  ticketBottom: { marginTop: 10, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center' },
  ticketCopy: { flex: 1 },
  simBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  sim: { width: 22, height: 22 },
  countries: { padding: 16, gap: 2, borderRadius: 24, cornerSmoothing: 0.6, backgroundColor: colors.surface },
  countryHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  cardTitle: { fontSize: 20, lineHeight: 25, fontWeight: '900', color: colors.text },
  countryRow: { paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  optionText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
  countryName: { flex: 1 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  radioActive: { backgroundColor: colors.lime, borderColor: colors.lime },
  check: { width: 16, height: 16 },
  conditions: { gap: 6, paddingTop: 4 },
  condition: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  muted: { fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.6)' },
  footer: { marginTop: 'auto', paddingTop: 8 },
  action: { minHeight: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tariffAccent, opacity: 0.5 },
});
