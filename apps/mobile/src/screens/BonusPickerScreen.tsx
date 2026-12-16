import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, SectionList } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { estimateBonusPrice, formatBonuses } from '../catalog/bonusPricing';
import { getCountrySections } from '../catalog/catalog';
import { getGlobalBundle } from '../catalog/global';
import { getCatalogPrice } from '../catalog/prices';
import { getRegionBundle } from '../catalog/regions';
import { CatalogWorldBanner } from '../components/CatalogWorldBanner';
import { CountryFlag } from '../components/CountryFlag';
import { GlassActionButton } from '../components/GlassActionButton';
import { LoadFailure } from '../components/ServiceState';
import { findRegions, searchCountries } from '../home/smartSearch';
import { useCatalogCategories, type CatalogState } from '../hooks/useCatalogCategories';
import { modalDragStyle, useModalSwipe } from '../hooks/useModalSwipe';
import { useSavingsBalance } from '../hooks/useSavingsBalance';
import type { RootStackParamList } from '../navigation/stack';
import { colors } from '../theme';
import { AnimatedView, Pressable, View } from '../ui/Surface';
import { StyleSheet } from '../ui/design';
import { Text, TextInput } from '../ui/Text';

type Destination = RootStackParamList['BonusTariffs'];
type Section = { title: string; data: Destination[] };
const emptyCatalog = [] as const;
const tabs = ['Страны', 'Регионы'] as const;

export function BonusPickerScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'BonusPicker'>) {
  const catalog = useCatalogCategories();
  const { state: savings } = useSavingsBalance();
  return <BonusPickerView balance={savings.status === 'ready' ? savings.amount : null}
    catalog={catalog.state} onReload={catalog.reload} onClose={() => navigation.goBack()}
    onSelect={item => navigation.navigate('BonusTariffs', item)} />;
}

export function BonusPickerView({ balance, catalog, onReload, onClose, onSelect }: {
  balance: number | null; catalog: CatalogState; onReload: () => void;
  onClose: () => void; onSelect: (item: Destination) => void;
}) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<(typeof tabs)[number]>('Страны');
  const insets = useSafeAreaInsets();
  const categories = catalog.status === 'ready' ? catalog.categories : emptyCatalog;
  const world = getGlobalBundle(categories);
  const search = query.trim();
  const sections = useMemo<Section[]>(() => {
    const countries = getCountrySections(categories);
    const regions = (search ? findRegions(categories, search) : categories).flatMap(category => {
      const destination = getRegionBundle(category);
      return destination ? [{ destination, regionTitle: category.title }] : [];
    });
    if (search) {
      const matches = searchCountries(countries.flatMap(section => section.countries), search);
      return [
        ...(matches.length ? [{ title: 'Страны', data: matches.map(({ country }) => ({ destination: country })) }] : []),
        ...(regions.length ? [{ title: 'Регионы', data: regions }] : []),
      ];
    }
    return tab === 'Регионы' ? (regions.length ? [{ title: '', data: regions }] : [])
      : countries.map(({ letter, countries }) => ({ title: letter, data: countries.map(destination => ({ destination })) }));
  }, [categories, search, tab]);
  const showWorld = world && (!search || 'весь мир'.includes(search.toLocaleLowerCase('ru')));
  const close = () => { Keyboard.dismiss(); onClose(); };
  const swipe = useModalSwipe(close);
  const openTariffs = (item: Destination) => {
    Keyboard.dismiss();
    onSelect(item);
  };

  function renderDestination({ item, index, section }: { item: Destination; index: number; section: Section }) {
    const { destination, regionTitle } = item;
    const label = regionTitle ?? destination.display_name;
    const price = getCatalogPrice(destination);
    const quote = price && estimateBonusPrice(price.amount, price.currency, balance);
    const missing = quote?.missing ?? 0;
    return <Pressable onPress={() => openTariffs(item)} disabled={missing > 0}
      accessibilityRole="button" accessibilityState={{ disabled: missing > 0 }} testID={`bonus-destination-${destination.id}`}
      style={[styles.row, index === 0 && styles.rowFirst, index === section.data.length - 1 && styles.rowLast,
        index !== section.data.length - 1 && styles.rowDivider]}>
      <View style={[styles.rowContent, missing > 0 && styles.unavailable]}>
        <CountryFlag country={destination} size={32} shape={regionTitle ? 'circle' : 'rectangle'} />
        <Text style={styles.name} numberOfLines={2}>{label}</Text>
        <Text style={styles.caption}>{missing > 0 ? `не хватает ${formatBonuses(missing)}`
          : quote ? `от ${formatBonuses(quote.cost)}` : 'Цена недоступна'}</Text>
      </View>
    </Pressable>;
  }

  return <KeyboardAvoidingView style={styles.overlay}
    behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
    <AnimatedView pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, swipe.backdropStyle]} />
    <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Закрыть выбор eSIM" />
    <AnimatedView onLayout={swipe.onLayout} style={[styles.sheet, { marginTop: Math.max(insets.top + 8, 56) }, swipe.panelStyle]}
      accessibilityViewIsModal testID="bonus-picker">
      <View {...swipe.panHandlers} style={[styles.dragArea, modalDragStyle]} testID="bonus-picker-drag">
        <View style={styles.handle} />
        <View style={styles.heading}>
          <View style={styles.headingCopy}>
            <Text style={styles.title} accessibilityRole="header">Выберите eSIM</Text>
            <Text style={styles.caption}>{balance === null ? 'У вас 0 бонусов. Баланс пока недоступен.'
              : `У вас ${formatBonuses(balance)}. Этими бонусами можно оплатить тариф целиком.`}</Text>
          </View>
          <GlassActionButton action="close" onPress={close} />
        </View>
      </View>
      <View style={styles.search}>
        <Image source={require('../../assets/home-v3/search.svg')} style={styles.searchIcon} accessible={false} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Страна, город или регион" placeholderTextColor={colors.mutedText}
          accessibilityLabel="Страна, город или регион" returnKeyType="search" autoCapitalize="none" autoCorrect={false}
          style={styles.input} testID="bonus-destination-search" />
        {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Очистить поиск" onPress={() => setQuery('')} hitSlop={8}>
          <Image source={require('../../assets/countries/search-clear.svg')} style={styles.clearIcon} accessible={false} />
        </Pressable>}
      </View>
      {!search && <View style={styles.tabs}>
        {tabs.map(value => <Pressable key={value} onPress={() => setTab(value)} accessibilityRole="tab"
          accessibilityState={{ selected: tab === value }} style={[styles.tab, tab === value && styles.tabActive]}>
          <Text style={[styles.tabText, tab === value && styles.tabTextActive]}>{value}</Text>
        </Pressable>)}
      </View>}
      {catalog.status === 'error' ? <LoadFailure title="Каталог не загрузился" onRetry={onReload} />
        : catalog.status === 'loading' ? <ActivityIndicator color={colors.tariffAccent} style={styles.loading} />
        : <SectionList {...swipe.scrollProps} key={search ? 'search' : tab} sections={sections} renderItem={renderDestination}
          keyExtractor={({ destination }) => destination.id} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
          style={styles.list} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) }}
          stickySectionHeadersEnabled={false} showsVerticalScrollIndicator={false}
          ListHeaderComponent={showWorld ? <CatalogWorldBanner onPress={() => openTariffs({ destination: world })} /> : null}
          ListEmptyComponent={!showWorld ? <Text style={[styles.caption, styles.loading]}>{search ? 'Направления не найдены' : 'Тарифы пока недоступны'}</Text> : null}
          renderSectionHeader={({ section }) => section.title ? <Text style={styles.letter}>{section.title}</Text> : null} />}
    </AnimatedView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.65)' },
  dragArea: { gap: 12 },
  sheet: { flex: 1, width: '100%', maxWidth: 600, backgroundColor: '#1C1C1F', paddingHorizontal: 16, paddingTop: 8,
    gap: 12, borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' },
  handle: { width: 36, height: 5, borderRadius: 3, backgroundColor: colors.mutedText, alignSelf: 'center' },
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  headingCopy: { flex: 1, gap: 4 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '900', color: colors.text },
  caption: { fontSize: 14, lineHeight: 18, color: colors.mutedText },
  search: { height: 52, borderRadius: 16, backgroundColor: colors.surface, paddingHorizontal: 14, gap: 8, flexDirection: 'row', alignItems: 'center' },
  searchIcon: { width: 24, height: 24 },
  clearIcon: { width: 16, height: 16 },
  input: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, padding: 0 },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: { backgroundColor: colors.tabBar, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  tabActive: { backgroundColor: colors.text },
  tabText: { color: colors.mutedText, fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: colors.ink },
  list: { flex: 1, minHeight: 0 },
  loading: { paddingVertical: 24, textAlign: 'center' },
  letter: { color: colors.mutedText, fontSize: 14, fontWeight: '600', paddingTop: 16, paddingBottom: 8, paddingLeft: 2 },
  row: { backgroundColor: colors.tabBar, paddingHorizontal: 14 },
  rowFirst: { borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  rowLast: { borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.selectedTab },
  rowContent: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingVertical: 10 },
  unavailable: { opacity: 0.6 },
  name: { color: colors.text, fontSize: 16, lineHeight: 21, fontWeight: '600', flex: 1 },
});
