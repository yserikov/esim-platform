import { Image } from 'expo-image';
import type { ViewStyle } from 'react-native';
import { ScrollView } from '../ui/ScrollView';
import { View } from '../ui/Surface';
import { fonts, StyleSheet } from '../ui/design';
import { Text } from '../ui/Text';
import { colors } from '../theme';
import { SkeletonBlock, SkeletonGroup } from './Skeleton';

const cardTint = 'rgba(38,38,41,0.5)';
const actionTint = 'rgba(255,255,255,0.06)';
const boneTint = 'rgba(255,255,255,0.08)';

function Bone({ width, height, style }: { width: ViewStyle['width']; height: number; style?: ViewStyle }) {
  return <SkeletonBlock style={{ backgroundColor: 'transparent', width, height, maxWidth: '100%', borderRadius: height / 2, ...style }} />;
}

export function HomeRegionSkeleton() {
  return <SkeletonGroup style={styles.regionTiles} testID="home-regions-skeleton">
    <View style={[styles.regionTile, styles.worldTile]}>
      <Bone width={275} height={10} />
      <Bone width={275} height={8} style={{ marginTop: 12 }} />
    </View>
    <View style={styles.regionRow}>
      {[0, 1, 2].map(index => <View key={index} style={[styles.regionTile, styles.smallRegionTile]}>
        <Bone width={71} height={10} />
        <Bone width={71} height={8} style={{ marginTop: 12 }} />
      </View>)}
    </View>
  </SkeletonGroup>;
}

export function PopularCountriesSkeleton() {
  const tiles = [[41, 50, 70], [41, 31, 71], [41, 59, 71], [32, 48, 70], [32, 52, 71]];
  return <SkeletonGroup testID="home-popular-skeleton">
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
      {tiles.map(([flag, name, price], index) => <View key={index} style={[styles.popularTile, index >= 3 && styles.solidTile]}>
        <Bone width={flag} height={32} />
        <Bone width={name} height={10} style={{ marginTop: 18 }} />
        <Bone width={price} height={8} style={{ marginTop: 11 }} />
      </View>)}
    </ScrollView>
  </SkeletonGroup>;
}

export function HomeSavingsSkeleton({ scale }: { scale: number }) {
  return <SkeletonGroup style={[styles.savingsBanner, { height: 168 * scale }]} testID="home-savings-skeleton">
    <View style={[styles.savingsArtwork, { transform: [{ scale }] }]}>
      <Bone width={192} height={12} style={{ position: 'absolute', top: 36, left: 18 }} />
      <Bone width={136} height={12} style={{ position: 'absolute', top: 76, left: 18 }} />
      <Bone width={124} height={8} style={{ position: 'absolute', top: 116, left: 18 }} />
      <Bone width={88} height={8} style={{ position: 'absolute', top: 136, left: 18 }} />
    </View>
  </SkeletonGroup>;
}

export function CountryRowsSkeleton({ count = 5 }: { count?: number }) {
  return <SkeletonGroup style={styles.legacyRows}>{Array.from({ length: count }, (_, index) => <View key={index} style={styles.legacyCountryRow}>
    <SkeletonBlock circle style={{ width: 36, height: 36 }} />
    <View style={styles.countryCopy}><SkeletonBlock style={{ width: '52%', height: 14 }} /><SkeletonBlock style={{ width: '34%', height: 10 }} /></View>
    <SkeletonBlock circle style={{ width: 20, height: 20 }} />
  </View>)}</SkeletonGroup>;
}

const countryGroups = [
  [{ flag: 41, name: 165, price: 48, slot: 56 }],
  [{ flag: 41, name: 163, price: 49, slot: 58 }, { flag: 41, name: 165, price: 48, slot: 56 }],
  [{ flag: 41, name: 163, price: 49, slot: 58 }, { flag: 36, name: 142, price: 49, slot: 58, chevron: true }],
];

export function CountriesSkeleton() {
  return <SkeletonGroup style={styles.countryContent} testID="countries-skeleton">
    <View style={styles.worldBanner}>
      <Bone width={84} height={12} />
      <Bone width={122} height={8} style={{ marginTop: 16 }} />
      <Bone width={163} height={26} style={{ marginTop: 20 }} />
    </View>
    {countryGroups.map((rows, group) => <View key={group} style={styles.countryGroup}>
      <Bone width={16} height={10} style={{ marginTop: 6, marginBottom: 6 }} />
      <View style={styles.countryCard}>
        {rows.map(({ flag, name, price, slot, chevron }, index) => <View key={index}
          style={[styles.countryRow, index < rows.length - 1 && styles.countryDivider]}>
          <Bone width={flag} height={36} />
          <View style={styles.fill}><Bone width={name} height={10} /></View>
          <View style={{ width: slot }}><Bone width={price} height={8} /></View>
          {chevron && <Image source={require('../../assets/skeletons/country-chevron.svg')}
            style={styles.countryChevron} contentFit="contain" accessible={false} />}
        </View>)}
      </View>
    </View>)}
  </SkeletonGroup>;
}

export function CountryTariffHeroSkeleton() {
  return <SkeletonGroup style={styles.tariffHero} testID="country-tariff-hero-skeleton">
    <Bone width="100%" height={140} style={{ borderRadius: 16 }} />
    <View style={styles.tariffHeading}>
      <Bone width={85} height={12} />
      <Bone width={236} height={8} style={{ marginTop: 24 }} />
    </View>
  </SkeletonGroup>;
}

const tariffRows = [
  { title: 35, subtitle: 63, price: 40, priceSlot: 47 },
  { title: 37, subtitle: 60, price: 40, priceSlot: 47, badge: true, selected: true },
  { title: 48, subtitle: 61, price: 50, priceSlot: 59, badge: true },
  { title: 90, subtitle: 158, price: 53, priceSlot: 62 },
];

export function CountryTariffSkeleton() {
  return <SkeletonGroup style={styles.countryTariffs} testID="country-tariffs-skeleton">
    <View style={styles.durationBar}>
      {['7 дней', '15 дней', '30 дней'].map((duration, index) => <View key={duration}
        style={[styles.duration, index === 1 && styles.activeDuration]}>
        <Text style={[styles.durationText, index === 1 && styles.activeDurationText]}>{duration}</Text>
      </View>)}
    </View>
    <View style={styles.tariffs}>
      {tariffRows.map(({ title, subtitle, price, priceSlot, badge, selected }) => <View key={title}
        style={[styles.tariffRow, selected && styles.selectedTariffRow]}>
        <View style={styles.fill}>
          <View style={styles.tariffTitle}>
            <View style={{ width: selected ? 44 : title }}><Bone width={title} height={12} /></View>
            {selected && <Bone width={28.8} height={18} />}
          </View>
          <Bone width={subtitle} height={8} style={{ marginTop: 6, marginBottom: 4 }} />
        </View>
        {badge && <View style={styles.tariffBadge}><Bone width={30} height={8} /></View>}
        <View style={{ width: priceSlot }}><Bone width={price} height={10} /></View>
      </View>)}
    </View>
    <View style={styles.tariffHint}>
      <Bone width={25.6} height={16} />
      <View style={styles.fill}><Bone width={246} height={8} /></View>
    </View>
  </SkeletonGroup>;
}

export function TariffSkeleton() {
  return <SkeletonGroup style={styles.tariffs}>
    <View style={styles.dataHeader}><SkeletonBlock circle style={{ width: 48, height: 48 }} /><View style={{ gap: 8, alignItems: 'center' }}><SkeletonBlock style={{ width: 146, height: 20 }} /><SkeletonBlock style={{ width: 184, height: 10 }} /></View></View>
    <View style={styles.pills}>{[0, 1, 2].map(i => <SkeletonBlock key={i} style={{ flex: 1, height: 36, borderRadius: 12 }} />)}</View>
    {[0, 1, 2, 3].map(i => <View key={i} style={styles.legacyTariffRow}><View style={{ flex: 1, gap: 7 }}><SkeletonBlock style={{ width: i % 2 ? 72 : 54, height: 16 }} /><SkeletonBlock style={{ width: 98, height: 9 }} /></View><SkeletonBlock style={{ width: 44, height: 12 }} /></View>)}
    <View style={styles.hint}><SkeletonBlock circle style={{ width: 24, height: 16 }} /><SkeletonBlock style={{ width: 174, height: 10 }} /></View>
  </SkeletonGroup>;
}

const ringAssets = {
  track: require('../../assets/skeletons/ring-track.svg'),
  outer: require('../../assets/skeletons/ring-outer.svg'),
  inner: require('../../assets/skeletons/ring-inner.svg'),
  dot: require('../../assets/skeletons/ring-legend-dot.svg'),
};

function ActiveEsimSkeleton({ second, width }: { second: boolean; width: number }) {
  return <View style={[styles.activeCard, { width }]}>
    <View style={styles.esimRow}>
      <Bone width={40} height={40} />
      <View style={styles.fill}>
        <Bone width={second ? 41 : 66} height={12} style={{ marginTop: 8 }} />
        <Bone width={second ? 38 : 65} height={8} style={{ marginTop: 13.5, marginBottom: 5.5 }} />
      </View>
      {second && <View style={styles.liveBadge}><Bone width={33} height={8} /></View>}
    </View>
    <View style={styles.allowance}>
      <View style={styles.ring}>
        <Image source={ringAssets.track} style={styles.ring} contentFit="contain" accessible={false} />
        <Image source={ringAssets.outer} style={styles.ringOuter} contentFit="contain" accessible={false} />
        <Image source={ringAssets.inner} style={styles.ringInner} contentFit="contain" accessible={false} />
        <Bone width={128} height={12} style={{ position: 'absolute', left: 11, top: 61 }} />
        <Bone width={128} height={8} style={{ position: 'absolute', left: 11, top: 92 }} />
      </View>
      <View style={styles.legend}>
        {[[41, second ? 79 : 74], [28, second ? 88 : 86]].map(([label, amount]) => <View key={label}>
          <View style={styles.legendLabel}>
            <Image source={ringAssets.dot} style={styles.legendDot} contentFit="contain" accessible={false} />
            <View style={styles.fill}><Bone width={label} height={8} /></View>
          </View>
          <Bone width={amount} height={10} style={{ marginTop: 8, marginBottom: 6 }} />
        </View>)}
      </View>
    </View>
    <View style={styles.detailsAction}><Bone width={50} height={10} /></View>
  </View>;
}

export function MyEsimsSkeleton({ leftInset, rightInset, width }: { leftInset: number; rightInset: number; width: number }) {
  const cardWidth = Math.max(1, width - leftInset - rightInset - 24);
  return <SkeletonGroup style={styles.myEsims} testID="my-esims-skeleton">
    <Text style={styles.esimHeading} accessibilityRole="header">Активные</Text>
    <View style={[styles.esimCarousel, { marginRight: -rightInset }]}>
      <ActiveEsimSkeleton second={false} width={cardWidth} />
      <ActiveEsimSkeleton second width={cardWidth} />
    </View>
    <View style={styles.esimDots}><View style={styles.activeDot} /><View style={styles.inactiveDot} /></View>
    <Text style={styles.esimHeading} accessibilityRole="header">Ждёт установки</Text>
    <View style={styles.installRow}>
      <Bone width={40} height={40} />
      <View style={styles.fill}><Bone width={88} height={10} /></View>
      <View style={styles.installAction}><Bone width={70} height={8} /></View>
    </View>
    <Text style={styles.esimHeading} accessibilityRole="header">Где уже были</Text>
    <View style={styles.esimActions}>
      {[[45, 44], [54, 48]].map(([name, date]) => <View key={name} style={styles.pastCard}>
        <Bone width={32} height={32} />
        <View style={styles.fill}>
          <Bone width={name} height={8} style={{ marginTop: 6 }} />
          <Bone width={date} height={8} style={{ marginTop: 11, marginBottom: 5 }} />
        </View>
      </View>)}
    </View>
  </SkeletonGroup>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  regionTiles: { gap: 8 },
  regionTile: { backgroundColor: cardTint, borderRadius: 20, cornerSmoothing: 1, paddingHorizontal: 14, paddingTop: 20 },
  worldTile: { height: 120 },
  regionRow: { flexDirection: 'row', gap: 8 },
  smallRegionTile: { flex: 1, minWidth: 0, height: 132 },
  rail: { flexDirection: 'row', gap: 8, paddingHorizontal: 12 },
  popularTile: { width: 124, height: 112, padding: 14, borderRadius: 20, cornerSmoothing: 1, backgroundColor: cardTint },
  solidTile: { backgroundColor: colors.surface },
  savingsBanner: { marginHorizontal: 12, marginTop: 24, borderRadius: 24, overflow: 'hidden', backgroundColor: actionTint },
  savingsArtwork: { width: 351, height: 168, transformOrigin: 'top left' },
  legacyRows: { gap: 8 },
  legacyCountryRow: { minHeight: 58, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 18 },
  countryCopy: { flex: 1, gap: 6 },
  countryContent: { gap: 16 },
  worldBanner: { height: 120, paddingHorizontal: 16, paddingTop: 24, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.05)' },
  countryGroup: { gap: 16 },
  countryCard: { borderRadius: 20, paddingVertical: 2, backgroundColor: cardTint },
  countryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  countryDivider: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.07)' },
  countryChevron: { width: 18, height: 18 },
  tariffHero: { gap: 12 },
  tariffHeading: { height: 70, alignItems: 'center', paddingTop: 12 },
  countryTariffs: { gap: 12 },
  durationBar: { flexDirection: 'row', padding: 4, borderRadius: 16, backgroundColor: colors.surface },
  duration: { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  activeDuration: { backgroundColor: colors.text },
  durationText: { fontFamily: fonts.text, fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: -0.056, color: 'rgba(255,255,255,0.6)' },
  activeDurationText: { color: colors.ink },
  tariffs: { gap: 8 },
  tariffRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 20, backgroundColor: colors.surface },
  selectedTariffRow: { borderWidth: 2, borderColor: boneTint },
  tariffTitle: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 8 },
  tariffBadge: { width: 51, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: actionTint },
  tariffHint: { height: 20, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  dataHeader: { gap: 8, alignItems: 'center', paddingVertical: 8 },
  pills: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: 16, backgroundColor: colors.surface },
  legacyTariffRow: { height: 74, padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: colors.surface, borderRadius: 20 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8 },
  myEsims: { gap: 12 },
  esimHeading: { paddingTop: 8, paddingHorizontal: 12, fontFamily: fonts.display, fontSize: 20, lineHeight: 25, fontWeight: '900', letterSpacing: -0.4, color: colors.text, includeFontPadding: false },
  esimCarousel: { height: 321, flexDirection: 'row', gap: 8, overflow: 'hidden' },
  activeCard: { flexShrink: 0, padding: 18, gap: 18, borderRadius: 28, backgroundColor: colors.surface },
  esimRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  liveBadge: { width: 57, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: actionTint },
  allowance: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  ring: { width: 150, height: 150 },
  ringOuter: { position: 'absolute', left: 17.211, top: 0, width: 132.789, height: 150 },
  ringInner: { position: 'absolute', left: 75, top: 16, width: 59, height: 87.4235 },
  legend: { flex: 1, minWidth: 0, gap: 14 },
  legendLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 19 },
  legendDot: { width: 8, height: 8 },
  esimActions: { flexDirection: 'row', gap: 8 },
  detailsAction: { height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.selectedTab },
  esimDots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  activeDot: { width: 18, height: 6, borderRadius: 3, backgroundColor: colors.text },
  inactiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.3)' },
  installRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 14, paddingRight: 12, borderRadius: 20, backgroundColor: cardTint },
  installAction: { width: 110, height: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 18, backgroundColor: actionTint },
  pastCard: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingLeft: 10, paddingRight: 12, borderRadius: 20, backgroundColor: 'rgba(38,38,41,0.3)' },
});
