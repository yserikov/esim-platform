import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import type { CatalogCategory, CatalogEsim } from '../../../../packages/shared/contracts/catalog';
import { countLabel } from '../catalog/catalog';
import { regionPhoto } from '../catalog/photos';
import { homeDesignAssets, homeRegions } from '../home/designAssets';
import { regionCountryCodes, type TripDestination } from '../home/tripSearch';
import { colors } from '../theme';
import { StyleSheet } from '../ui/design';
import { Pressable, View } from '../ui/Surface';
import { Text } from '../ui/Text';
import { CountryFlag } from './CountryFlag';

export const searchArtwork = {
  search: homeDesignAssets.search,
  world: homeDesignAssets.world,
  globe: homeDesignAssets.worldOverlay,
  plus: require('../../assets/trip-search/plus.svg'),
  check: require('../../assets/trip-search/check.svg'),
  close: require('../../assets/trip-search/close.svg'),
  remove: require('../../assets/trip-search/remove.svg'),
  right: require('../../assets/trip-search/right.svg'),
  error: require('../../assets/trip-search/error.svg'),
};

export const searchRegionOrder = [...homeRegions.map(region => region.title), 'Кавказ'];

const searchRegionImages: Partial<Record<string, number>> = {
  'северная америка': require('../../assets/trip-search/north-america.png'),
  'южная америка': require('../../assets/trip-search/south-america.png'),
  'океания': require('../../assets/trip-search/oceania.png'),
};

export function searchRegionArtwork(title: string) {
  const key = title.trim().toLocaleLowerCase('ru');
  const illustration = homeRegions.find(region => region.title.toLocaleLowerCase('ru') === key)?.image ?? searchRegionImages[key];
  return illustration !== undefined ? { source: illustration, contentFit: 'contain' } as const
    : { source: regionPhoto(title), contentFit: 'cover' } as const;
}

export function DestinationIcon({ destination, small = false }: {
  destination: Exclude<TripDestination, { kind: 'countries' }> | { kind: 'region-countries'; category: CatalogCategory }; small?: boolean;
}) {
  const artwork = destination.kind === 'world' ? { source: searchArtwork.globe, contentFit: 'contain' } as const
    : searchRegionArtwork(destination.category.title);
  const size = small ? 24 : 36;
  return <View style={[styles.regionIcon, { height: size, width: Math.round(size * 41 / 36) }]}>
    <Image {...artwork} style={styles.fill} accessible={false} />
  </View>;
}

export function SearchFlags({ countries, size = 24 }: { countries: readonly CatalogEsim[]; size?: number }) {
  if (countries.length === 1) return <CountryFlag country={countries[0]} size={size} shape="rectangle" />;
  const flagCount = countries.length > 3 ? 2 : 3;
  return <View style={styles.flags}>
    {countries.slice(0, flagCount).map((country, index) => (
      <View key={country.id} style={{ marginLeft: index ? -8 : 0, zIndex: 3 - index }}>
        <CountryFlag country={country} size={size} borderWidth={1} />
      </View>
    ))}
    {countries.length > flagCount && <View style={[styles.moreFlags, { width: size, height: size }]}>
      <Text style={styles.moreCount}>+{countries.length - flagCount}</Text>
    </View>}
  </View>;
}

export function SearchSummary({ label, onPress, icon, arrow, testID }: {
  label: string; onPress: () => void; icon?: ReactNode; arrow?: boolean; testID: string;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`Изменить: ${label}`} testID={testID} onPress={onPress}
    style={({ pressed }) => [styles.summary, !!icon && styles.summaryWithIcon, pressed && styles.pressed]}>
    {icon}<Text style={styles.summaryText} numberOfLines={1}>{label}</Text>
    {arrow && <Image source={searchArtwork.right} style={styles.arrow} accessible={false} />}
  </Pressable>;
}

export function SearchButton({ label, onPress, testID, disabled }: {
  label: string; onPress: () => void; testID?: string; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} testID={testID}
    style={({ pressed }) => [styles.button, (pressed || disabled) && styles.pressed]}>
    <Text style={styles.buttonText}>{label}</Text>
  </Pressable>;
}

export function describeDestination(destination: TripDestination) {
  if (destination.kind === 'countries') {
    return destination.countries.length === 1 ? destination.countries[0].display_name : countLabel(destination.countries.length);
  }
  if (destination.kind === 'world') return 'Весь мир';
  const regionCount = regionCountryCodes(destination.category).size;
  return regionCount ? `${destination.category.title}, ${countLabel(regionCount)}` : destination.category.title;
}

export const searchSurfaces = {
  panel: 'rgba(38,38,41,0.5)',
  divider: 'rgba(255,255,255,0.08)',
  blue: '#4D5CFF',
};

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  regionIcon: { borderRadius: 12, backgroundColor: colors.selectedTab, overflow: 'hidden' },
  flags: { flexDirection: 'row', alignItems: 'center' },
  moreFlags: { marginLeft: -5, borderRadius: 20, backgroundColor: colors.selectedTab, alignItems: 'center', justifyContent: 'center' },
  moreCount: { fontSize: 10, color: colors.text },
  summary: { minHeight: 36, gap: 8, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 20, flexDirection: 'row', alignItems: 'center', backgroundColor: searchSurfaces.panel, maxWidth: '100%' },
  summaryWithIcon: { paddingLeft: 6 },
  summaryText: { flexShrink: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  arrow: { width: 16, height: 16 },
  button: { paddingHorizontal: 24, paddingVertical: 12, minHeight: 46, borderRadius: 16, cornerSmoothing: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: searchSurfaces.blue },
  buttonText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
  pressed: { opacity: 0.72 },
});
