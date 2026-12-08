import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../auth/AuthProvider';
import { FriendCodeSheet } from '../components/FriendCodeSheet';
import { LoadFailure, ServiceButton } from '../components/ServiceState';
import { SkeletonBlock } from '../components/Skeleton';
import { useSavingsBalance } from '../hooks/useSavingsBalance';
import { useSkeletonGate } from '../hooks/useSkeletonGate';
import type { RootStackParamList } from '../navigation/stack';
import { useOnline } from '../service/connectivity';
import { colors, getTabBarBottom, tabBarLayout } from '../theme';
import { ScrollView } from '../ui/ScrollView';
import { Pressable, View } from '../ui/Surface';
import { Text } from '../ui/Text';
import { fonts, StyleSheet } from '../ui/design';
import type { SavingsBalance } from '../../../../packages/shared/contracts/savings';

const rules = [
  ['5% с каждой eSIM', 'Возвращаем рублями, когда eSIM заработает в поездке'],
  ['+200 ₽ за друга', 'Когда друг по вашему коду потратит у нас 500 ₽ на eSIM. Ему — скидка 10% на первую eSIM'],
  ['Обмен на eSIM целиком', 'Хватает копилки на тариф — eSIM выходит бесплатно'],
] as const;
const labelWeight = Platform.OS === 'web' ? '500' : '600';
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });
const referralGoal = 500;
const gift = require('../../assets/savings/referral-gift.svg');

function ReferralCard({ referral, onOpenCode }: { referral: SavingsBalance['referral']; onOpenCode: () => void }) {
  const heading = <View style={styles.referralRow}>
    <View style={styles.giftSlot}><Image source={gift} style={styles.gift} accessible={false} /></View>
    <View style={styles.referralCopy}>
      <Text style={styles.ruleTitle}>{referral ? 'Вас пригласили' : 'Меня пригласил друг'}</Text>
      <Text style={styles.ruleDescription}>{referral?.state === 'discount_used' ? 'Скидка 10% за приглашение уже использована'
        : referral ? 'Скидка 10% ждёт вас в оформлении первой eSIM' : 'Введите код друга — скидка 10% на первую eSIM'}</Text>
    </View>
    {!referral && <Image source={require('../../assets/savings/referral-chevron.svg')} style={styles.chevron} accessible={false} />}
  </View>;
  if (!referral) return <Pressable onPress={onOpenCode} accessibilityRole="button" testID="savings-friend-code"
    style={[styles.card, styles.referralCard]}>{heading}</Pressable>;

  const spent = Math.min(referralGoal, referral.spent_rub);
  return <View style={[styles.card, styles.referralCard]} testID="savings-referral-progress">
    {heading}
    <View style={styles.progressRow}>
      <Text style={styles.ruleDescription}>Потрачено</Text>
      <Text style={styles.progressValue}>{number.format(spent)} из {referralGoal} ₽</Text>
    </View>
    <View style={styles.progressTrack} accessibilityRole="progressbar"
      accessibilityLabel="Потрачено на eSIM" accessibilityValue={{ min: 0, max: referralGoal, now: spent }}>
      <View style={[styles.progressFill, { width: `${spent / referralGoal * 100}%` }]} />
    </View>
    <Text style={styles.historyDate}>{spent === referralGoal ? 'Вы потратили 500 ₽ на eSIM'
      : `Когда наберёте 500 ₽ на eSIM, друг получит 200 ₽. Осталось ${number.format(referralGoal - spent)} ₽`}</Text>
  </View>;
}

function SavingsHistory({ history }: { history: SavingsBalance['history'] }) {
  return <View style={styles.card} testID="savings-history">
    <Text style={styles.cardTitle} accessibilityRole="header">История</Text>
    {history?.length ? history.map(entry => {
      const timestamp = Date.parse(entry.occurred_at);
      const when = Number.isFinite(timestamp) ? date.format(timestamp).replace(/\.$/, '') : '';
      const amount = entry.amount_kopecks === undefined ? entry.amount_rub : entry.amount_kopecks / 100;
      return <View key={entry.id} style={styles.historyRow}>
        <View style={styles.referralCopy}>
          <Text style={styles.historyTitle}>{entry.title}</Text>
          <Text style={styles.historyDate}>{[when, entry.pending ? 'в обработке' : ''].filter(Boolean).join(', ')}</Text>
        </View>
        <Text style={[styles.historyAmount, entry.pending && styles.historyDate]}>
          {amount > 0 ? '+' : ''}{number.format(amount)} ₽
        </Text>
      </View>;
    }) : <Text style={[styles.ruleDescription, styles.historyEmpty]}>
      {history ? 'Начислений пока нет' : 'История начислений пока недоступна'}
    </Text>}
  </View>;
}

export function SavingsScreen() {
  const auth = useAuth();
  const online = useOnline();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const balance = useSavingsBalance();
  const [codeOpen, setCodeOpen] = useState(false);
  const loading = auth.loading || (!!auth.user && balance.state.status === 'loading');
  const gate = useSkeletonGate(loading);
  const failed = !!auth.user && (balance.state.status === 'error' || (loading && gate.timedOut));
  const guest = !auth.user;
  const topInset = Platform.OS === 'web' ? 48 : insets.top;
  const bottomInset = getTabBarBottom(insets.bottom, Platform.OS === 'web');
  const horizontalPadding = Math.max(12, insets.left, insets.right);
  const illustrationSize = Math.min(222, (width - 2 * horizontalPadding) * 222 / 351);
  const savings = balance.state.status === 'ready' ? balance.state.data : undefined;
  const amount = balance.state.status === 'ready' ? balance.state.amount : 0;
  const pending = savings?.pending_kopecks === undefined ? savings?.pending_amount_rub ?? 0 : savings.pending_kopecks / 100;
  const pendingOnly = amount === 0 && pending > 0;
  const displayAmount = pendingOnly ? pending : amount;
  const signIn = () => navigation.navigate('EmailSignIn');

  return <View style={styles.screen} testID="screen-savings">
    <ScrollView style={styles.screen} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never"
      testID="savings-scroll" contentContainerStyle={[styles.content, {
        paddingTop: topInset + 8, paddingHorizontal: horizontalPadding,
        paddingBottom: Math.max(120, bottomInset + tabBarLayout.height + 20),
      }]}>
      <View style={styles.header}>
        <View style={styles.heading} accessibilityRole="header" accessibilityLabel="Тут копят рубли">
          <Text style={styles.headingText}>Тут копят</Text>
          <View style={styles.stickerSlot}>
            <Image source={require('../../assets/savings/title-sticker.svg')} style={styles.stickerImage} contentFit="contain" accessible={false} />
            <Text style={styles.stickerText}>рубли</Text>
          </View>
        </View>
      </View>

      {failed ? <LoadFailure title="Копилка не загрузилась" top={56} testID="savings-load-error"
        onRetry={() => { gate.restart(); balance.reload(); }} />
        : loading ? gate.visible ? <SkeletonBlock style={styles.loading} /> : null
        : <>
          <View style={styles.balanceCard} testID="savings-balance-card">
            <Image source={require('../../assets/savings/mascot-coins.png')}
              style={[styles.illustration, { width: illustrationSize, height: illustrationSize }]}
              contentFit="contain" accessible={false} />
            <View style={styles.balanceCopy}>
              <Text style={styles.balanceLabel}>{guest ? 'Копилка' : 'В копилке'}</Text>
              <Text style={styles.balanceAmount} numberOfLines={1} adjustsFontSizeToFit testID="savings-balance">
                {guest ? '5%' : `${number.format(displayAmount)} ₽`}
              </Text>
              <Text style={styles.balanceHint}>{guest ? 'Возвращаем рублями\nс каждой eSIM'
                : pendingOnly ? 'В обработке, пока eSIM не заработает'
                : pending > 0 ? `Ещё ${number.format(pending)} ₽ в обработке`
                : amount > 0 ? 'Копите на бесплатную eSIM' : 'С первой покупки вернём 5% в копилку'}</Text>
            </View>
          </View>
          {guest ? <ServiceButton label="Войти по почте" onPress={signIn} disabled={!online} style={styles.action} textStyle={styles.actionLabel} />
            : <>
              {(amount > 0 || !savings?.referral) && <ServiceButton label="Обменять на бесплатную eSIM"
                onPress={() => navigation.navigate('Loyalty', { mode: 'exchange' })} style={styles.action} textStyle={styles.actionLabel} />}
              <ReferralCard referral={savings?.referral} onOpenCode={() => setCodeOpen(true)} />
            </>}
          <View style={styles.card} testID="savings-how-it-works">
            <Text style={styles.cardTitle} accessibilityRole="header">Как работает</Text>
            {rules.map(([label, copy]) => <View key={label} style={styles.rule}>
              <Text style={styles.ruleTitle}>{label}</Text>
              <Text style={styles.ruleDescription}>{copy}</Text>
            </View>)}
          </View>
          {!guest && (savings?.referral?.state !== 'discount_pending' || !!savings.history?.length) && <SavingsHistory history={savings?.history} />}
        </>}
    </ScrollView>
    {codeOpen && !guest && <FriendCodeSheet onClose={() => setCodeOpen(false)} />}
  </View>;
}

const fontFamily = fonts.text;
const displayFont = fonts.display;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', gap: 12 },
  header: { paddingTop: 4, paddingBottom: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  heading: { gap: 8, flexDirection: 'row', alignItems: 'center' },
  headingText: { fontFamily: displayFont, fontSize: 28, lineHeight: 36, fontWeight: '900', letterSpacing: Platform.OS === 'web' ? -1 : -0.56, color: colors.text, includeFontPadding: false },
  stickerSlot: { width: 104, height: 41, transform: [{ rotate: '0.16deg' }] },
  stickerImage: { width: 104, height: 41 },
  stickerText: { position: 'absolute', left: 11, top: 3, fontFamily: displayFont, fontSize: 28, lineHeight: 36, fontWeight: '900', letterSpacing: -0.56, color: colors.text, includeFontPadding: false },
  balanceCard: { minHeight: 184, borderRadius: 24, cornerSmoothing: 0.6, overflow: 'hidden', backgroundColor: colors.lime },
  balanceCopy: { width: '56%', paddingTop: 18, paddingBottom: 20, paddingLeft: 18 },
  balanceLabel: { fontFamily, fontSize: 14, lineHeight: 20, fontWeight: labelWeight, letterSpacing: -0.056, color: colors.mutedInk, includeFontPadding: false },
  balanceAmount: { marginTop: 2, marginLeft: -2, fontFamily: fonts.accent, fontSize: 56, lineHeight: 58, fontWeight: '900', letterSpacing: -1.68, color: colors.ink, includeFontPadding: false },
  balanceHint: { marginTop: 20, fontFamily, fontSize: 14, lineHeight: 20, letterSpacing: -0.056, color: 'rgba(10,10,13,0.7)', includeFontPadding: false },
  illustration: { position: 'absolute', right: -17, top: 11.71 },
  action: { minHeight: 52, backgroundColor: colors.tariffAccent, cornerSmoothing: 0.6 },
  actionLabel: { fontWeight: labelWeight, lineHeight: 22 },
  card: { paddingTop: 16, paddingBottom: 8, paddingHorizontal: 16, borderRadius: 24, cornerSmoothing: 0.6, backgroundColor: colors.surface, overflow: 'hidden' },
  cardTitle: { fontFamily: displayFont, fontSize: 20, lineHeight: 24, fontWeight: '900', color: colors.text, includeFontPadding: false },
  rule: { paddingVertical: 12, gap: 2 },
  ruleTitle: { fontFamily, fontSize: 16, lineHeight: 19, fontWeight: labelWeight, color: colors.text, includeFontPadding: false },
  ruleDescription: { fontFamily, fontSize: 14, lineHeight: 17, color: 'rgba(255,255,255,0.55)', includeFontPadding: false },
  referralCard: { paddingVertical: 14, paddingLeft: 16, paddingRight: 12, gap: 8 },
  referralRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  referralCopy: { flex: 1, minWidth: 0, gap: 2 },
  giftSlot: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  gift: { width: 30.7826, height: 29.697, transform: [{ rotate: '-10deg' }] },
  chevron: { width: 20, height: 20 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  progressValue: { fontSize: 14, lineHeight: 17, fontWeight: '600', color: colors.text },
  progressTrack: { height: 8, borderRadius: 4, marginRight: 12, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden' },
  progressFill: { height: 8, minWidth: 8, borderRadius: 4, backgroundColor: colors.lime },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  historyTitle: { fontSize: 16, lineHeight: 19, color: colors.text },
  historyDate: { fontSize: 13, lineHeight: 16, color: colors.mutedText },
  historyAmount: { fontSize: 16, lineHeight: 20, fontWeight: '600', color: colors.lime },
  historyEmpty: { paddingVertical: 12 },
  loading: { width: '100%', height: 184, borderRadius: 24 },
});
