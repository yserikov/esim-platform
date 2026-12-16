import { Image } from 'expo-image';
import { Platform, useWindowDimensions } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassActionButton } from '../components/GlassActionButton';
import { formatBonuses } from '../catalog/bonusPricing';
import { ServiceButton } from '../components/ServiceState';
import { useSavingsBalance } from '../hooks/useSavingsBalance';
import type { RootStackParamList } from '../navigation/stack';
import { colors } from '../theme';
import { ScrollView } from '../ui/ScrollView';
import { View } from '../ui/Surface';
import { fonts, StyleSheet } from '../ui/design';
import { Text } from '../ui/Text';
import { InviteFriendScreen } from './InviteFriendScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Loyalty'>;
const number = new Intl.NumberFormat('ru-RU');
const art = {
  cutout: require('../../assets/savings/exchange-cutout.svg'),
  perforation: require('../../assets/savings/exchange-line.svg'),
  sim: require('../../assets/savings/exchange-sim.svg'),
  bonus: require('../../assets/savings/exchange-bonus.svg'),
};

const rules = [
  ['Любая страна и тариф', 'Регион, «Весь мир» или одна страна — если бонусов хватает на тариф'],
  ['Бесплатно', 'Цену тарифа спишем бонусами, остаток останется на следующую поездку'],
  ['Заработает в поездке', 'Срок пойдёт, когда eSIM впервые подключится к\u00a0сети'],
  ['Без начислений и промокодов', 'За обмен бонусы не начисляем, промокод не\u00a0применяется'],
] as const;

export function LoyaltyScreen({ route, navigation }: Props) {
  return route.params.mode === 'invite'
    ? <InviteFriendScreen onBack={() => navigation.goBack()} />
    : <ExchangeSavingsScreen navigation={navigation} />;
}

function ExchangeSavingsScreen({ navigation }: Pick<Props, 'navigation'>) {
  const { state: balance } = useSavingsBalance();
  return <ExchangeSavingsView balance={balance.status === 'ready' ? balance.amount : null}
    onBack={() => navigation.goBack()} onChoose={() => navigation.navigate('BonusPicker')} />;
}

export function ExchangeSavingsView({ balance, onBack, onChoose }: {
  balance: number | null; onBack: () => void; onChoose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const amount = balance ?? 0;
  const horizontalPadding = Math.max(12, insets.left, insets.right);
  const titleSize = Math.min(40, (width - 2 * horizontalPadding - 36) * 40 / 298);

  return <ScrollView style={s.screen} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}
    testID="screen-savings-exchange" contentContainerStyle={[s.content, {
      paddingTop: (Platform.OS === 'web' ? 48 : insets.top) + 8,
      paddingBottom: Math.max(42, insets.bottom + 8),
      paddingHorizontal: horizontalPadding,
    }]}>
    <View style={s.navbar}>
      <GlassActionButton action="back" onPress={onBack} />
      <Text style={s.title} accessibilityRole="header">Меняем бонусы</Text>
      <View style={s.navSpacer} />
    </View>
    <View style={s.ticket} testID="savings-exchange-ticket">
      <View style={s.ticketTop}>
        <Text style={[s.ticketLabel, s.ticketIntro]}>Любая из каталога</Text>
        <Text style={[s.ticketTitle, { fontSize: titleSize }]} numberOfLines={1} adjustsFontSizeToFit>eSIM бесплатно</Text>
      </View>
      <View style={s.perforation}>
        <Image source={art.cutout} style={[s.cutout, s.leftCutout]} accessible={false} />
        <View style={s.lineSlot}><Image source={art.perforation} style={s.line} accessible={false} /></View>
        <Image source={art.cutout} style={[s.cutout, s.rightCutout]} accessible={false} />
      </View>
      <View style={s.ticketBottom}>
        <View style={s.ticketCopy}>
          <Text style={s.ticketLabel}>У вас бонусов</Text>
          <View style={s.balance}>
            <Text style={s.optionText} testID="savings-exchange-balance"
              accessibilityLabel={balance === null ? '0 бонусов. Баланс пока недоступен' : formatBonuses(amount)}>{number.format(amount)}</Text>
            <Image source={art.bonus} style={s.bonus} contentFit="contain" accessible={false} />
          </View>
        </View>
        <View style={s.simBadge}><Image source={art.sim} style={s.sim} accessible={false} /></View>
      </View>
    </View>
    <View style={s.rules}>
      <Text style={s.cardTitle} accessibilityRole="header">Как обменять</Text>
      {rules.map(([title, description]) => <View key={title} style={s.rule}>
        <Text style={s.ruleTitle}>{title}</Text>
        <Text style={s.ruleDescription}>{description}</Text>
      </View>)}
    </View>
    <View style={s.footer}>
      <ServiceButton label="Выбрать eSIM" onPress={onChoose}
        style={s.action} textStyle={s.optionText} />
    </View>
  </ScrollView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, gap: 12 },
  navbar: { paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  navSpacer: { width: 40 },
  title: { flex: 1, textAlign: 'center', fontFamily: fonts.display, fontSize: 20, lineHeight: 25, fontWeight: '900', color: colors.text },
  ticket: { height: 200, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.tariffAccent },
  ticketTop: { height: 106, paddingTop: 18, paddingHorizontal: 18, gap: 2 },
  ticketLabel: { fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.75)' },
  ticketIntro: { paddingLeft: 2, fontWeight: '600' },
  ticketTitle: { fontFamily: fonts.accent, fontSize: 40, lineHeight: 44, letterSpacing: -1.2, color: colors.text },
  perforation: { height: 24, justifyContent: 'center' },
  cutout: { position: 'absolute', width: 24, height: 24 },
  leftCutout: { left: -12 },
  rightCutout: { right: -12 },
  lineSlot: { marginHorizontal: 24, overflow: 'hidden', alignItems: 'center' },
  line: { width: 303, height: 1.5, flexShrink: 0 },
  ticketBottom: { marginTop: 10, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'flex-start' },
  ticketCopy: { flex: 1 },
  balance: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  bonus: { width: 12, height: 12 },
  simBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  sim: { width: 22, height: 22 },
  rules: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, borderRadius: 24, cornerSmoothing: 0.6, backgroundColor: colors.surface },
  cardTitle: { fontSize: 20, lineHeight: 24, fontWeight: '900', color: colors.text },
  rule: { paddingVertical: 12, gap: 2 },
  ruleTitle: { fontSize: 16, lineHeight: 19, fontWeight: '600', color: colors.text },
  ruleDescription: { fontSize: 14, lineHeight: 17, color: 'rgba(255,255,255,0.55)' },
  optionText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
  footer: { marginTop: 'auto', paddingTop: 12 },
  action: { minHeight: 56 },
});
