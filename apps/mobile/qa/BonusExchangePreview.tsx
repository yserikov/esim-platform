// Development-only. No application session, provider requests or real orders.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CatalogCategory, CatalogEsim, CatalogTariff } from '../../../packages/shared/contracts/catalog';
import { formatBonuses } from '../src/catalog/bonusPricing';
import { CountryFlag } from '../src/components/CountryFlag';
import type { RootStackParamList } from '../src/navigation/stack';
import { BonusPickerView } from '../src/screens/BonusPickerScreen';
import { BonusTariffsView } from '../src/screens/BonusTariffsScreen';
import { ExchangeSavingsView } from '../src/screens/LoyaltyScreen';
import { MyEsimsLayout } from '../src/screens/MyEsimsScreen';
import { formatDataAmount, formatDuration } from '../src/tariffs/tariffs';
import { colors } from '../src/theme';

const openingBalance = 640;

function destination(country_iso2: string, display_name: string, min_price_amount: number, network?: string): CatalogEsim {
  return { id: 'demo-' + country_iso2, country_iso2, display_name, min_price_amount,
    min_price_currency: 'RUB', image_url: null, network };
}

const turkey = destination('TR', 'Турция', 290, 'Turkcell и Vodafone, 5G');
const world = destination('XG', 'Весь мир', 490);
const europe = destination('XE', 'Европа', 390);
const categories: CatalogCategory[] = [
  { title: 'Весь мир', esims: [world] },
  { title: 'Европа', esims: [europe, turkey, destination('DE', 'Германия', 290), destination('ES', 'Испания', 290),
    destination('IT', 'Италия', 290)] },
  { title: 'Кавказ', esims: [destination('AM', 'Армения', 210), destination('GE', 'Грузия', 210)] },
  { title: 'Азия', esims: [destination('JP', 'Япония', 690)] },
];

function plan(country: CatalogEsim, gigabytes: number, days: number, price: number, featured = false): CatalogTariff {
  return {
    id: `${country.id}-${days}-${gigabytes}`, display_name: gigabytes ? `${gigabytes} ГБ` : 'Безлимит',
    price_amount_minor: price, price_currency: 'RUB', data_amount: { amount: gigabytes, unit: 'GB' },
    duration: { amount: days, unit: 'day' }, is_unlimited: gigabytes === 0, is_profitable_badge: featured,
  };
}

function demoTariffs(country: CatalogEsim) {
  const minimum = country.min_price_amount ?? 290;
  return [
    plan(country, 1, 7, minimum), plan(country, 3, 7, minimum + 200),
    plan(country, 1, 15, minimum), plan(country, 3, 15, minimum + 300, true),
    plan(country, 10, 15, minimum + 1200), plan(country, 0, 15, minimum + 2700),
    plan(country, 5, 30, minimum + 500),
  ];
}

type Page = { name: 'exchange' } | { name: 'picker' }
  | ({ name: 'tariffs' } & RootStackParamList['BonusTariffs'])
  | { name: 'esims'; country: CatalogEsim; tariff: CatalogTariff; cost: number };

export function BonusExchangePreview() {
  const [page, setPage] = useState<Page>({ name: 'exchange' });
  const reset = () => setPage({ name: 'exchange' });
  return <SafeAreaProvider style={styles.page}>
    <View style={styles.preview}>
      <View style={styles.banner}>
        <Text style={styles.bannerText}>Демо · бонусы и eSIM тестовые</Text>
        <Pressable onPress={reset} accessibilityRole="button" testID="bonus-demo-reset"><Text style={styles.link}>Начать заново</Text></Pressable>
      </View>
      <View style={styles.body}>
        {(page.name === 'exchange' || page.name === 'picker') && <ExchangeSavingsView balance={openingBalance}
          onBack={() => window.location.assign('/savings')} onChoose={() => setPage({ name: 'picker' })} />}
        {page.name === 'picker' && <View style={StyleSheet.absoluteFill}>
          <BonusPickerView balance={openingBalance} catalog={{ status: 'ready', categories }} onReload={() => {}}
            onClose={reset} onSelect={item => setPage({ name: 'tariffs', ...item })} />
        </View>}
        {page.name === 'tariffs' && <BonusTariffsView destination={page.destination} regionTitle={page.regionTitle} balance={openingBalance}
          catalog={{ status: 'ready', data: { esim: page.destination, tariffs: demoTariffs(page.destination) } }}
          onReload={() => {}} onBack={() => setPage({ name: 'picker' })}
          onDemoConfirm={(country, tariff, cost) => setPage(current => current.name === 'tariffs'
            ? { name: 'esims', country, tariff, cost } : current)} />}
        {page.name === 'esims' && <MyEsimsLayout populated>{() => <>
          <Text style={styles.title} accessibilityRole="header">Ждёт установки</Text>
          <View style={styles.card} testID="bonus-demo-issued">
            <CountryFlag country={page.country} size={40} />
            <View style={styles.info}>
              <Text style={styles.cardTitle}>{page.country.display_name} · {formatDataAmount(page.tariff)}</Text>
              <Text style={styles.caption}>{formatDuration(page.tariff.duration)} · Тестовая eSIM</Text>
            </View>
          </View>
          <Text style={styles.caption}>В демо осталось {formatBonuses(openingBalance - page.cost)}.</Text>
        </>}</MyEsimsLayout>}
      </View>
    </View>
  </SafeAreaProvider>;
}

const styles = StyleSheet.create({
  page: { backgroundColor: colors.background },
  preview: { alignSelf: 'center', flex: 1, width: '100%', maxWidth: 480 },
  body: { flex: 1 },
  banner: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', padding: 10, gap: 8, backgroundColor: colors.surface },
  bannerText: { color: colors.text, fontSize: 12 },
  link: { color: '#AAB4FF', fontSize: 12 },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  card: { backgroundColor: colors.surface, borderRadius: 20, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { color: colors.text, fontWeight: '600', fontSize: 16 },
  info: { flex: 1, gap: 4 },
  caption: { color: colors.mutedText, fontSize: 14 },
});
