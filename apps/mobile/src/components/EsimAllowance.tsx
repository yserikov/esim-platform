import { Image } from 'expo-image';
import { View as NativeView } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { OrderData } from '../../../../packages/shared/contracts/checkout';
import { elapsedDuration, trafficDisplay, type DisplayOrder } from '../orders/myEsims';
import { formatDuration } from '../tariffs/tariffs';
import { colors } from '../theme';
import { fonts, StyleSheet } from '../ui/design';
import { View } from '../ui/Surface';
import { Text } from '../ui/Text';

const artwork = {
  track: require('../../assets/my-esims/ring.svg'),
  traffic: require('../../assets/my-esims/traffic.svg'),
  duration: require('../../assets/my-esims/duration.svg'),
};
function arc(r: number, strokeWidth: number, ratio: number, color: string) {
  const length = 2 * Math.PI * r;
  return ratio > 0 ? <Circle cx={75} cy={75} r={r} fill="none" stroke={color} strokeWidth={strokeWidth}
    rotation={-90} origin="75, 75" strokeDasharray={ratio < 1 ? [length * ratio, length] : undefined} /> : null;
}

export function EsimAllowance({ order }: { order: DisplayOrder & Partial<Pick<OrderData, 'items'>> }) {
  const traffic = trafficDisplay(order);
  const duration = elapsedDuration(order);
  const durationRatio = duration?.ratio ?? 0;
  const unlimited = traffic.amount === '∞';
  const amountKnown = traffic.observed || unlimited;
  const caption = unlimited ? 'безлимит' : traffic.observed ? `${traffic.unit} осталось` : 'остаток уточняется';
  const time = duration?.days != null
    ? `${duration.days} из ${order.tariff.duration.amount} дней`
    : formatDuration(order.tariff.duration);

  return <View style={styles.allowance}>
    <NativeView style={styles.ring} accessible accessibilityLabel={amountKnown ? `${traffic.amount} ${caption}` : caption}>
      <Image source={artwork.track} style={styles.track} accessible={false} />
      <Svg width={150} height={150} viewBox="0 0 150 150" style={styles.track} accessible={false}>
        {arc(68.25, 13.5, traffic.observed ? traffic.ratio : 0, colors.lime)}
        {durationRatio > 0 ? arc(54.25, 9.5, durationRatio, colors.tariffAccent)
          : <Circle cx={75} cy={75} r={54.25} fill="none" stroke={colors.tariffAccent} strokeWidth={9.5} />}
      </Svg>
      <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>{amountKnown ? traffic.amount : '—'}</Text>
      <Text style={styles.caption} numberOfLines={2}>{caption}</Text>
    </NativeView>
    <View style={styles.legend}>
      <View style={styles.legendItem}>
        <View style={styles.legendLabelRow}><Image source={artwork.traffic} style={styles.dot} accessible={false} /><Text style={styles.network}>Трафик</Text></View>
        <Text style={styles.legendValue}>{traffic.legend}</Text>
      </View>
      <View style={styles.legendItem}>
        <View style={styles.legendLabelRow}><Image source={artwork.duration} style={styles.dot} accessible={false} /><Text style={styles.network}>Срок</Text></View>
        <Text style={styles.legendValue}>{time}</Text>
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  allowance: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  ring: { width: 150, height: 150, flexShrink: 0 },
  track: { position: 'absolute', top: 0, left: 0, width: 150, height: 150 },
  amount: { position: 'absolute', top: 44, width: '100%', textAlign: 'center', fontFamily: fonts.accent, fontSize: 38, lineHeight: 46, letterSpacing: -1.52, color: colors.text },
  caption: { position: 'absolute', top: 88, width: '100%', textAlign: 'center', fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.55)' },
  legend: { flex: 1, minWidth: 0, gap: 14 },
  legendItem: { gap: 2 },
  legendLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8 },
  legendValue: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
  network: { fontSize: 13, lineHeight: 19, color: colors.mutedText },
});
