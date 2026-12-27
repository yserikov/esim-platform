import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Modal, PanResponder, Platform } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CatalogEsim, CatalogTariff } from '../../../../packages/shared/contracts/catalog';
import { estimateBonusPrice, formatBonuses } from '../catalog/bonusPricing';
import { worldTariffHeading } from '../catalog/global';
import { countryPhoto, regionPhoto } from '../catalog/photos';
import { CountryFlag } from '../components/CountryFlag';
import { GlassActionButton } from '../components/GlassActionButton';
import { LoadFailure, ServiceButton } from '../components/ServiceState';
import { TariffHeroHeading } from '../components/TariffHeroHeading';
import { tariffGigabytes } from '../home/recommendation';
import { useCatalogTariffs, type TariffsState } from '../hooks/useCatalogTariffs';
import { modalDragStyle, useModalSwipe } from '../hooks/useModalSwipe';
import { useSavingsBalance } from '../hooks/useSavingsBalance';
import { canShareLink, shareTariff } from '../navigation/shareLink';
import { tariffPath } from '../navigation/sharePaths';
import type { RootStackParamList } from '../navigation/stack';
import { durationKey, formatDataAmount, formatDuration, getDefaultDuration, getDefaultTariff, getDurations, getTariffsForDuration } from '../tariffs/tariffs';
import { colors } from '../theme';
import { ScrollView } from '../ui/ScrollView';
import { AnimatedView, Pressable, View } from '../ui/Surface';
import { StyleSheet } from '../ui/design';
import { Text } from '../ui/Text';

export function BonusTariffsScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'BonusTariffs'>) {
  const { destination, regionTitle } = route.params;
  const catalog = useCatalogTariffs(destination.id, true);
  const { state: savings } = useSavingsBalance();
  return <BonusTariffsView key={destination.id} destination={destination} regionTitle={regionTitle}
    balance={savings.status === 'ready' ? savings.amount : null} catalog={catalog.state}
    onReload={catalog.reload} onBack={() => navigation.goBack()} />;
}

export function BonusTariffsView({ destination, regionTitle, balance, catalog, onReload, onBack, onDemoConfirm }: {
  destination: CatalogEsim; regionTitle?: string; balance: number | null; catalog: TariffsState;
  onReload: () => void; onBack: () => void;
  onDemoConfirm?: (country: CatalogEsim, tariff: CatalogTariff, cost: number) => void;
}) {
  const [duration, setDuration] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmationId, setConfirmationId] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const simulate = typeof __DEV__ !== 'undefined' && __DEV__ ? onDemoConfirm : undefined;
  const data = catalog.status === 'ready' && catalog.data.esim.id === destination.id ? catalog.data : null;
  const tariffs = data?.tariffs ?? [];
  const durations = getDurations(tariffs);
  const activeDuration = duration && durations.some(item => durationKey(item) === duration) ? duration : getDefaultDuration(tariffs);
  const visible = getTariffsForDuration(tariffs, activeDuration);
  const estimate = (tariff: CatalogTariff) => estimateBonusPrice(tariff.price_amount_minor, tariff.price_currency, balance);
  const affordable = visible.filter(tariff => estimate(tariff)?.missing === 0);
  const selected = affordable.find(tariff => tariff.id === selectedId) ?? getDefaultTariff(affordable);
  const selectedPrice = selected && estimate(selected);
  const country = data?.esim ?? destination;
  const world = country.country_iso2 === 'XG';
  const heading = world ? worldTariffHeading : {
    title: regionTitle ?? country.display_name,
    subtitle: country.network?.trim() || 'Выберите срок и объём интернета',
  };
  const top = Platform.OS === 'web' ? 48 : insets.top;
  const bottom = Platform.OS === 'web' ? 34 : Math.max(insets.bottom, 12);
  const photo = world ? require('../../assets/world/hero.jpg') : regionTitle ? regionPhoto(regionTitle) : countryPhoto(country.country_iso2);

  return <View style={styles.screen} testID="bonus-tariffs">
    <ScrollView contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[styles.content, { paddingTop: top + 8, paddingBottom: selected ? bottom + 88 : bottom + 16 }]}>
      <View style={styles.heroPhoto} pointerEvents="none">
        <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
        <LinearGradient colors={['rgba(20,20,22,0.6)', 'transparent', 'rgba(20,20,22,0.35)', colors.background]}
          locations={[0, 0.3, 0.64, 1]} style={StyleSheet.absoluteFill} />
      </View>
      <View style={styles.navbar}>
        <GlassActionButton action="back" onPress={onBack} />
        <GlassActionButton action="share" disabled={!!simulate || !canShareLink()}
          testID="bonus-tariffs-share" onPress={() => void shareTariff(tariffPath(country.id, selected?.id), heading.title, selected,
            selectedPrice ? formatBonuses(selectedPrice.cost) : undefined)} />
      </View>
      <View style={styles.heading}><TariffHeroHeading {...heading} /></View>
      {catalog.status === 'error' ? <LoadFailure title="Тарифы не загрузились" onRetry={onReload} />
        : !data ? <ActivityIndicator color={colors.tariffAccent} accessibilityLabel="Загрузка тарифов" />
        : tariffs.length === 0 ? <Text style={styles.caption}>Тарифы пока недоступны</Text> : <>
          <View style={styles.durations}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.durationContent}>
              {durations.map(item => {
                const key = durationKey(item);
                const active = activeDuration === key;
                return <Pressable key={key} onPress={() => { setDuration(key); setSelectedId(null); }}
                  accessibilityRole="tab" accessibilityState={{ selected: active }} style={[styles.duration, active && styles.activeDuration]}>
                  <Text style={[styles.label, active && styles.activeDurationLabel]}>{formatDuration(item)}</Text>
                </Pressable>;
              })}
            </ScrollView>
          </View>
          {balance === null && <Text style={styles.caption}>У вас 0 бонусов. Баланс пока недоступен.</Text>}
          {visible.map(tariff => {
            const price = estimate(tariff);
            const disabled = price?.missing !== 0;
            const active = selected?.id === tariff.id;
            const gigabytes = tariffGigabytes(tariff);
            const hint = !price ? 'Цена в бонусах недоступна'
              : price.missing === null ? 'Проверяем баланс бонусов'
              : price.missing > 0 ? `Не хватает ${formatBonuses(price.missing)}`
              : gigabytes ? `${formatBonuses(price.cost / gigabytes)} за ГБ` : formatDuration(tariff.duration);
            return <Pressable key={tariff.id} onPress={() => setSelectedId(tariff.id)} disabled={disabled}
              testID={`bonus-tariff-${tariff.id}`} accessibilityRole="radio" accessibilityState={{ checked: active, disabled }}
              style={[styles.tariff, active && styles.activeTariff, disabled && styles.dimmed]}>
              <View style={styles.copy}><Text style={styles.tariffTitle}>{formatDataAmount(tariff)}</Text>
                <Text style={styles.caption}>{hint}</Text></View>
              {price && <Text style={styles.label}>{formatBonuses(price.cost)}</Text>}
            </Pressable>;
          })}
        </>}
    </ScrollView>
    {selected && selectedPrice && <View style={[styles.footer, { paddingBottom: bottom + 8 }]} testID="bonus-tariff-footer">
      <View style={styles.copy}><Text style={styles.tariffTitle}>Бесплатно</Text>
        <Text style={styles.caption}>{formatBonuses(selectedPrice.cost)}</Text></View>
      <ServiceButton label="Выбрать" style={styles.choose} onPress={() => setConfirmationId(selected.id)} />
    </View>}
    {selected && confirmationId === selected.id && selectedPrice && selectedPrice.remainder !== null && <Confirmation
      country={country} title={heading.title} tariff={selected} cost={selectedPrice.cost} remainder={selectedPrice.remainder}
      bottom={bottom} onClose={() => setConfirmationId(null)}
      onConfirm={simulate ? () => { setConfirmationId(null); simulate(country, selected, selectedPrice.cost); } : undefined} />}
  </View>;
}

function Confirmation({ country, title, tariff, cost, remainder, bottom, onClose, onConfirm }: {
  country: CatalogEsim; title: string; tariff: CatalogTariff; cost: number; remainder: number; bottom: number; onClose: () => void;
  onConfirm?: () => void;
}) {
  const swipe = useModalSwipe(onClose);
  const rows = [
    { label: 'Тариф', value: formatBonuses(cost), color: colors.text },
    { label: 'Спишем бонусов', value: '−' + formatBonuses(cost), color: '#47C76D' },
    { label: 'Останется бонусов', value: formatBonuses(remainder), color: colors.text },
  ];
  return <Modal visible transparent animationType="none" statusBarTranslucent onShow={swipe.onShow} onRequestClose={onClose}>
    <View style={styles.overlay}>
      <AnimatedView pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, swipe.backdropStyle]} />
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Закрыть подтверждение" />
      <AnimatedView onLayout={swipe.onLayout} style={[styles.sheet, { paddingBottom: bottom + 8 }, swipe.panelStyle]}
        accessibilityViewIsModal testID="bonus-confirmation">
        <View {...swipe.panHandlers} style={[styles.grip, modalDragStyle]}><View style={styles.handle} /></View>
        <ScrollView bounces={false} contentContainerStyle={styles.sheetBody}>
          <View style={styles.confirmTitle}>
            <Text style={[styles.tariffTitle, styles.copy]} accessibilityRole="header">Оформить бесплатно?</Text>
            <GlassActionButton action="close" onPress={onClose} />
          </View>
          <View style={styles.orderRow}>
            <CountryFlag country={country} size={40} />
            <View style={styles.copy}>
              <Text style={styles.label}>{title} · {formatDataAmount(tariff)}</Text>
              <Text style={styles.caption}>{formatDuration(tariff.duration)}</Text>
            </View>
            <Text style={styles.label}>Бесплатно</Text>
          </View>
          <View style={styles.totals}>
            {rows.map(({ label, value, color }) => <View style={styles.totalRow} key={label}>
              <Text style={styles.caption}>{label}</Text><Text style={[styles.label, { color }]}>{value}</Text>
            </View>)}
          </View>
          <Text style={[styles.caption, styles.note]}>{onConfirm ? 'Демо · спишутся только тестовые бонусы'
            : 'Расчёт по цене каталога. Выпуск за бонусы пока недоступен.'}</Text>
        </ScrollView>
        <View style={styles.sliderFooter}>
          {onConfirm ? <DemoSlider onConfirm={onConfirm} /> : <View style={[styles.slider, styles.sliderDisabled]}
            accessibilityRole="button" accessibilityState={{ disabled: true }} testID="bonus-confirm-disabled">
            <View style={styles.sliderKnob}><SliderArrow /></View>
            <Text style={[styles.label, styles.sliderLabel]}>Сдвиньте, чтобы оформить</Text>
          </View>}
        </View>
      </AnimatedView>
    </View>
  </Modal>;
}

function SliderArrow() {
  return <Svg width={20} height={20} viewBox="0 0 16 16" pointerEvents="none"
    accessible={Platform.OS === 'web' ? undefined : false} aria-hidden={Platform.OS === 'web' ? true : undefined}>
    <Path d="M6 3L11 8L6 13" fill="none" stroke={colors.tariffAccent} strokeWidth={1.5}
      strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

function DemoSlider({ onConfirm }: { onConfirm: () => void }) {
  const [offset] = useState(() => new Animated.Value(0));
  const travel = useRef(0);
  const confirmed = useRef(false);
  const callback = useRef(onConfirm);
  callback.current = onConfirm;

  useEffect(() => () => offset.stopAnimation(), [offset]);

  const pan = useMemo(() => {
    let startDx = 0;
    const position = (dx: number) => Math.max(0, Math.min(startDx + dx, travel.current));
    const settle = (complete: boolean) => {
      if (confirmed.current) return;
      confirmed.current = complete;
      Animated.timing(offset, { toValue: complete ? travel.current : 0, duration: 150,
        useNativeDriver: Platform.OS !== 'web' }).start(({ finished }) => {
        if (complete && finished) callback.current();
        else confirmed.current = false;
      });
    };
    const responder = PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) => {
        if (confirmed.current || numberActiveTouches !== 1 || dx <= 4 || dx <= Math.abs(dy)) return false;
        // PanResponder resets dx when it claims the drag on native and web.
        startDx = dx;
        return true;
      },
      onPanResponderGrant: () => { offset.stopAnimation(); offset.setValue(position(0)); },
      onPanResponderMove: (_, { dx }) => offset.setValue(position(dx)),
      onPanResponderRelease: (_, { dx }) => settle(travel.current > 0 && position(dx) >= travel.current * 0.8),
      onPanResponderTerminate: () => settle(false),
    });
    return { handlers: responder.panHandlers, confirm: () => settle(true) };
  }, [offset]);

  return <View style={[styles.slider, modalDragStyle]} onLayout={({ nativeEvent }) => { travel.current = Math.max(0, nativeEvent.layout.width - 64); }}
    testID="bonus-demo-slider">
    <Text style={[styles.label, styles.demoSliderLabel]} pointerEvents="none">Сдвиньте, чтобы оформить</Text>
    <AnimatedView {...pan.handlers} style={{ transform: [{ translateX: offset }] }}>
      <Pressable onPress={pan.confirm} style={styles.sliderKnob} accessibilityRole="button"
        accessibilityLabel="Оформить тестовую eSIM" testID="bonus-demo-confirm">
        <SliderArrow />
      </Pressable>
    </AnimatedView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 12, gap: 8 },
  heroPhoto: { position: 'absolute', top: 0, left: 0, right: 0, height: 360 },
  navbar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12 },
  heading: { paddingTop: 140, paddingBottom: 10 },
  durations: { backgroundColor: colors.surface, borderRadius: 14, padding: 4, overflow: 'hidden' },
  durationContent: { flexGrow: 1 },
  duration: { flexGrow: 1, minWidth: 80, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  activeDuration: { backgroundColor: colors.text },
  activeDurationLabel: { color: colors.ink },
  tariff: { backgroundColor: colors.surface, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', paddingHorizontal: 14,
    paddingVertical: 10, minHeight: 72, flexDirection: 'row', gap: 12, alignItems: 'center' },
  activeTariff: { borderColor: colors.tariffAccent },
  dimmed: { opacity: 0.5 },
  copy: { flex: 1, minWidth: 0 },
  tariffTitle: { fontSize: 24, lineHeight: 29, fontWeight: '900', color: colors.text },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.text },
  caption: { fontSize: 13, lineHeight: 18, color: colors.mutedText },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingTop: 12, paddingHorizontal: 16, backgroundColor: colors.surface, flexDirection: 'row', gap: 12, alignItems: 'center' },
  choose: { width: '50%', minHeight: 56 },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { width: '100%', maxWidth: 600, maxHeight: '90%', backgroundColor: '#1C1C1F', borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  grip: { paddingVertical: 8 },
  handle: { width: 36, height: 5, borderRadius: 3, backgroundColor: colors.mutedText, alignSelf: 'center' },
  sheetBody: { paddingHorizontal: 12, gap: 12 },
  confirmTitle: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  orderRow: { borderRadius: 20, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  totals: { backgroundColor: colors.surface, borderRadius: 16, padding: 14, gap: 6 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  note: { textAlign: 'center' },
  slider: { flexDirection: 'row', alignItems: 'center', minHeight: 64, padding: 4, borderRadius: 32, backgroundColor: colors.tariffAccent },
  sliderDisabled: { opacity: 0.65 },
  sliderKnob: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  sliderFooter: { paddingHorizontal: 12, paddingTop: 12 },
  sliderLabel: { flex: 1, textAlign: 'center', paddingHorizontal: 4 },
  demoSliderLabel: { position: 'absolute', left: 60, right: 12, textAlign: 'center' },
});
