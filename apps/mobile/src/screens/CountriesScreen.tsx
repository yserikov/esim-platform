import { Image } from 'expo-image';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootTabParamList } from '../navigation/tabs';
import type { RootStackParamList } from '../navigation/stack';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, View as NativeView, type ListRenderItem } from 'react-native';
import { Pressable, View } from '../ui/Surface';
import { fonts, StyleSheet } from '../ui/design';
import { Text } from '../ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getCountrySections, type CountrySection } from '../catalog/catalog';
import { getGlobalBundle } from '../catalog/global';
import { CatalogWorldBanner } from '../components/CatalogWorldBanner';
import { CatalogCountrySection } from '../components/CatalogCountries';
import { CatalogRegions } from '../components/CatalogRegions';
import { CatalogStatus } from '../components/CatalogStatus';
import { CountriesSkeleton } from '../components/SkeletonLayouts';
import { useCatalogCategories } from '../hooks/useCatalogCategories';
import { colors, getTabBarBottom, tabBarLayout } from '../theme';

const categories = [
  { id: 'countries', label: 'Страны', width: 87 },
  { id: 'regions', label: 'Регионы', width: 94 },
] as const;

type Category = (typeof categories)[number]['id'];

const searchIcon = require('../../assets/home-v3/search.svg');
const searchLabel = 'Страна, город или регион';
const emptySections: CountrySection[] = [];
const sectionKey = (section: CountrySection) => section.letter;

export function CountriesScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const route = useRoute<RouteProp<RootTabParamList, 'Countries'>>();
  const [category, setCategory] = useState<Category>(route.params?.section ?? 'countries');
  useEffect(() => { if (route.params?.section) setCategory(route.params.section); }, [route.params?.section]);
  const catalog = useCatalogCategories();
  const catalogCategories = catalog.state.status === 'ready' ? catalog.state.categories : null;
  const globalBundle = useMemo(() => catalogCategories ? getGlobalBundle(catalogCategories) : null, [catalogCategories]);
  const sections = useMemo(() => catalogCategories ? getCountrySections(catalogCategories) : emptySections, [catalogCategories]);
  const renderSection = useCallback<ListRenderItem<CountrySection>>(({ item }) => (
    <CatalogCountrySection section={item} onSelectCountry={country => navigation.navigate('CountryTariffs', { country })} />
  ), [navigation]);
  const topInset = Platform.OS === 'web' ? 48 : insets.top;
  const bottomInset = getTabBarBottom(insets.bottom, Platform.OS === 'web');
  const loading = catalog.state.status === 'loading';
  const worldBanner = <CatalogWorldBanner onPress={() => navigation.navigate('WorldTariffs', { bundle: globalBundle })} />;
  const isRegions = category === 'regions';

  return (
    <View style={[styles.screen, {
      paddingTop: topInset + 12,
      paddingLeft: Math.max(insets.left, loading ? 16 : 12),
      paddingRight: Math.max(insets.right, loading ? 16 : 12),
    }]} testID="screen-countries">
      <Pressable style={({ pressed }) => [styles.search, pressed && styles.pressed]}
        onPress={() => navigation.navigate('TripSearch')} accessibilityRole="button" accessibilityLabel={searchLabel} testID="directions-search">
        <Image source={searchIcon} style={styles.searchIcon} contentFit="contain" accessible={false} />
        <Text style={styles.searchText} numberOfLines={1}>{searchLabel}</Text>
      </Pressable>
    <NativeView style={loading ? [styles.catalogViewport, styles.loadingViewport] : styles.catalogViewport} testID="directions-viewport">
      <FlatList
        style={styles.screen}
        testID="directions-scroll"
        data={isRegions ? emptySections : sections}
        keyExtractor={sectionKey}
        renderItem={renderSection}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={5}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: bottomInset + tabBarLayout.height + 16 }]}
        ListHeaderComponent={
          <View style={[styles.header, loading && styles.loadingHeader]}>
            <View style={styles.categories} testID="directions-categories">
              {categories.map((item) => {
                const selected = item.id === category;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected }}
                    aria-pressed={selected}
                    testID={`category-${item.id}`}
                    onPress={() => setCategory(item.id)}
                    style={({ pressed }) => [
                      styles.category,
                      { width: item.width },
                      selected && styles.selectedCategory,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.categoryText, selected && styles.selectedCategoryText]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {catalog.state.status !== 'ready'
              ? <CatalogStatus state={catalog.state} banner={worldBanner} skeleton={<CountriesSkeleton />} onRetry={catalog.reload} title={isRegions ? 'Регионы не загрузились' : undefined} />
              : <>{worldBanner}
                {isRegions
                  ? <CatalogRegions categories={catalog.state.categories} onSelectCategory={(item) => navigation.navigate('RegionTariffs', { category: item })} />
                  : sections.length === 0 && <Text style={styles.empty} testID="catalog-empty">Направления пока недоступны.</Text>}
              </>}
          </View>
        }
      />
    </NativeView>
    </View>
  );
}

const fontFamily = fonts.text;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  catalogViewport: { flex: 1, marginTop: 12, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  content: { width: '100%' },
  header: { gap: 12 },
  loadingViewport: { marginTop: 16 },
  loadingHeader: { gap: 16 },
  empty: { fontSize: 14, lineHeight: 20, color: colors.mutedText, textAlign: 'center' },
  search: {
    height: 52,
    flexShrink: 0,
    backgroundColor: colors.surface,
    borderRadius: 16, borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 16,
  },
  searchIcon: { width: 24, height: 24 },
  searchText: {
    flex: 1,
    minWidth: 0,
    fontFamily,
    fontSize: 16,
    lineHeight: 24,
    color: 'rgba(255,255,255,0.4)',
    includeFontPadding: false,
  },
  categories: { flexDirection: 'row', gap: 8 },
  category: {
    height: 36,
    borderRadius: 18, borderCurve: 'continuous',
    backgroundColor: 'rgba(38,38,41,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
  },
  selectedCategory: { backgroundColor: colors.text },
  categoryText: {
    fontFamily,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.056,
    color: 'rgba(255,255,255,0.4)',
    includeFontPadding: false,
  },
  selectedCategoryText: { color: colors.ink },
  pressed: { opacity: 0.8 },
});
