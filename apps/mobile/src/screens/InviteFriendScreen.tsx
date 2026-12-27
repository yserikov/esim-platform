import { Image } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';
import { Platform, useWindowDimensions } from 'react-native';
import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import { useProgramSettings } from '../hooks/useProgramSettings';
import { useAuth } from '../auth/AuthProvider';
import { requestApi } from '../api/client';
import type { ReferralSummary } from '../../../../packages/shared/contracts/savings';
import { FriendCodeSheet } from '../components/FriendCodeSheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassActionButton } from '../components/GlassActionButton';
import { canShareLink, shareLink } from '../navigation/shareLink';
import { invitePath } from '../navigation/sharePaths';
import { colors } from '../theme';
import { fonts, StyleSheet } from '../ui/design';
import { ScrollView } from '../ui/ScrollView';
import { Pressable, View } from '../ui/Surface';
import { Text } from '../ui/Text';

const artwork = {
  heading: require('../../assets/invite/heading-sticker.svg'),
  cats: require('../../assets/invite/cats.png'),
  connection: require('../../assets/invite/connection.svg'),
  bonus: require('../../assets/invite/bonus-sticker.svg'),
};
const labelWeight = Platform.OS === 'web' ? '500' : '600';

function InviteArtwork({ percent, reward }: { percent: number; reward: number }) {
  return <View style={styles.artwork} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Image source={artwork.connection} style={styles.connection} contentFit="contain" accessible={false} />
    {(['first', 'second'] as const).map(position => (
      <View key={position} style={[styles.avatar, position === 'first' ? styles.firstAvatar : styles.secondAvatar]}>
        <View style={styles.catCrop}>
          <Image source={artwork.cats} style={[styles.catImage, position === 'first' ? styles.firstCat : styles.secondCat]}
            contentFit="fill" accessible={false} />
        </View>
        <Svg width={60} height={60} style={styles.avatarOutline} pointerEvents="none">
          <Circle cx={30} cy={30} r={29} fill="none" stroke={colors.text} strokeWidth={2} strokeDasharray={[5, 4]}
            testID="invite-avatar-outline" />
        </Svg>
      </View>
    ))}
    <View style={[styles.bonus, styles.firstBonus]}>
      <Image source={artwork.bonus} style={styles.bonusImage} accessible={false} />
      <Text style={styles.bonusText} numberOfLines={1} adjustsFontSizeToFit>+{percent}%</Text>
    </View>
    <View style={[styles.bonus, styles.secondBonus]}>
      <Image source={artwork.bonus} style={styles.bonusImage} accessible={false} />
      <Text style={styles.bonusText} numberOfLines={1} adjustsFontSizeToFit>+{reward}</Text>
    </View>
  </View>;
}

export function InviteFriendScreen({ onBack, onSignIn, initialCode }: { onBack: () => void; onSignIn?: () => void; initialCode?: string }) {
  const { accessToken } = useAuth();
  const [data, setData] = useState<ReferralSummary | null>(null);
  const [error, setError] = useState('');
  const [codeOpen, setCodeOpen] = useState(false);
  useFocusEffect(useCallback(() => {
    setData(null);
    setError('');
    if (!accessToken) return;
    const controller = new AbortController();
    void requestApi<ReferralSummary>('/api/me/referrals', controller.signal, accessToken)
      .then(summary => { if (!controller.signal.aborted) setData(summary); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Не удалось загрузить код.'); });
    return () => controller.abort();
  }, [accessToken]));
  const program = useProgramSettings();
  const reward = data?.reward_bonuses ?? program?.referral_reward ?? 200;
  const percent = data?.friend_percent ?? program?.friend_percent ?? 10;
  const goal = data?.goal_rub ?? program?.referral_goal ?? 500;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const stickerWidth = Math.min(313, width - 2 * Math.max(12, insets.left, insets.right) - 24);
  const stickerLabel = `${reward} бонусов за друга`;
  const stickerTextWidth = Math.max(0, stickerWidth - 24);
  let stickerFontSize = 28 * stickerTextWidth / 289;
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const context = document.createElement('canvas').getContext('2d');
    if (context) {
      context.font = `28px "${fonts.accent}"`;
      const measuredWidth = context.measureText(stickerLabel).width;
      const availableWidth = Math.max(0, stickerTextWidth - 2);
      if (measuredWidth > 0) stickerFontSize = Math.min(28, 28 * availableWidth / measuredWidth);
    }
  }
  const top = (Platform.OS === 'web' ? 48 : insets.top) + 8;
  const shareInvitation = () => {
    if (!data) return;
    void shareLink(`${invitePath}?code=${encodeURIComponent(data.code)}`, 'Приглашение в «Гигнали!»',
      `Код друга: ${data.code}\n${percent}% бонусами за первую eSIM`);
  };

  return <><ScrollView style={styles.screen} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}
    testID="screen-invite-friend" contentContainerStyle={[styles.content, {
      paddingTop: top, paddingBottom: Math.max(42, insets.bottom + 8),
      paddingHorizontal: Math.max(12, insets.left, insets.right),
    }]}>
    <View style={styles.inset}><GlassActionButton action="back" onPress={onBack} /></View>
    <View style={styles.heading} accessibilityRole="header" accessibilityLabel={`Зовите друзей — ${reward} бонусов за друга`}>
      <Text style={styles.title}>Зовите друзей —</Text>
      <View style={[styles.stickerSlot, { width: stickerWidth }]}>
        <View style={styles.sticker}>
          <Image source={artwork.heading} style={styles.stickerImage} contentFit="fill" accessible={false} />
          <Text style={[styles.title, styles.stickerText, { fontSize: stickerFontSize }]} numberOfLines={1} adjustsFontSizeToFit>{stickerLabel}</Text>
        </View>
      </View>
    </View>
    <View style={[styles.card, styles.banner]}>
      <Text style={styles.bannerTitle} accessibilityRole="header">Вам и другу</Text>
      <Text style={styles.bannerText}>
        Другу — {percent}% баллами за первую eSIM. Вам — {reward} бонусов в копилку, когда друг потратит у нас {goal} ₽ на eSIM
      </Text>
      <InviteArtwork percent={percent} reward={reward} />
    </View>
    <View style={[styles.card, styles.codeCard]}>
      <View style={styles.code}>
        <Text style={styles.codeLabel}>Ваш код</Text>
        <Text style={styles.codeValue} selectable numberOfLines={1} adjustsFontSizeToFit>{data?.code ?? "—"}</Text>
      </View>
      <Pressable disabled={!data} accessibilityRole="button" accessibilityState={{ disabled: !data }}
        onPress={() => { if (data) void Clipboard.setStringAsync(data.code); }} style={styles.copy}>
        <Text style={styles.copyText}>Скопировать</Text>
      </Pressable>
    </View>
    <View style={styles.stats}>
      <View style={[styles.card, styles.stat]}>
        <Text style={styles.statValue}>{data?.saving_friends ?? "—"}</Text>
        <Text style={styles.statLabel}>друзей копят</Text>
      </View>
      <View style={[styles.card, styles.stat]}>
        <Text style={styles.statValue}>{data?.received_bonuses ?? "—"}</Text>
        <Text style={styles.statLabel}>уже получено</Text>
      </View>
    </View>
    <View style={styles.footer}>
      {error && <Text style={styles.codeLabel}>{error}</Text>}
      {initialCode && <Pressable onPress={() => accessToken ? setCodeOpen(true) : onSignIn?.()} style={[styles.share, styles.applyCode]}><Text style={styles.shareText}>{accessToken ? `Применить код ${initialCode}` : "Войти и применить код"}</Text></Pressable>}
      <GlassActionButton action="share" disabled={!data || !canShareLink()} onPress={shareInvitation}
        accessibilityLabel="Поделиться ссылкой" accessibilityHint="Общая ссылка на экран приглашения"
        testID="invite-share" style={styles.share} caption={<Text style={styles.shareText}>Поделиться ссылкой</Text>} />
    </View>
  </ScrollView>{codeOpen && <FriendCodeSheet initialCode={initialCode} onClose={() => setCodeOpen(false)} />}</>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, gap: 12 },
  inset: { paddingHorizontal: 12, alignItems: 'flex-start' },
  heading: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8, gap: 2 },
  title: { fontFamily: Platform.OS === 'ios' ? fonts.display : fonts.accent, fontSize: 28, lineHeight: 36, fontWeight: '900', letterSpacing: -0.56, color: colors.text },
  stickerSlot: { maxWidth: '100%', height: 49.179, justifyContent: 'center' },
  sticker: { height: 41, transform: [{ rotate: '1.5deg' }], justifyContent: 'center' },
  stickerImage: { position: 'absolute', width: '100%', height: 41 },
  stickerText: { position: 'absolute', left: 12, right: 12, top: 3, fontWeight: Platform.OS === 'ios' ? '900' : 'normal', color: colors.ink },
  card: { borderRadius: 24, cornerSmoothing: 0.6, backgroundColor: colors.surface },
  banner: { minHeight: 248, backgroundColor: colors.tariffAccent, overflow: 'hidden', padding: 18, paddingBottom: 124 },
  bannerTitle: { fontFamily: fonts.accent, fontSize: 34, lineHeight: 42, fontWeight: '900', letterSpacing: -1.02, color: colors.text },
  bannerText: { fontSize: 14, lineHeight: 20, fontWeight: labelWeight, letterSpacing: -0.056, color: 'rgba(255,255,255,0.8)' },
  artwork: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 108, width: '100%', maxWidth: 351, alignSelf: 'center' },
  connection: { position: 'absolute', width: 240, height: 70, alignSelf: 'center', marginLeft: 9, top: 0 },
  avatar: { position: 'absolute', top: 34, width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.15)' },
  catCrop: { position: 'absolute', top: 2, left: 2, width: 56, height: 56, borderRadius: 28, overflow: 'hidden' },
  avatarOutline: { position: 'absolute', top: 0, left: 0 },
  firstAvatar: { left: 40 },
  secondAvatar: { right: 32 },
  catImage: { position: 'absolute' },
  firstCat: { width: 122.19, height: 91.64, left: -0.18, top: -6.56 },
  secondCat: { width: 111.22, height: 83.41, left: -51.56, top: -7.18 },
  bonus: { position: 'absolute', width: 62, height: 21, justifyContent: 'center' },
  firstBonus: { left: 31, top: 17.65, transform: [{ rotate: '4deg' }] },
  secondBonus: { right: 38, top: 14.3, transform: [{ rotate: '-4deg' }] },
  bonusImage: { position: 'absolute', width: 62, height: 21 },
  bonusText: { marginLeft: 7, marginRight: 7, fontFamily: fonts.display, fontSize: 14, lineHeight: 18, fontWeight: '900', letterSpacing: -0.28, color: colors.ink },
  codeCard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 16, paddingRight: 12 },
  code: { flex: 1, minWidth: 0 },
  codeLabel: { fontSize: 12, lineHeight: 18, color: colors.mutedText },
  codeValue: { fontFamily: fonts.accent, fontSize: 24, lineHeight: 29, fontWeight: '900', color: colors.text },
  copy: { minHeight: 40, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.selectedTab, justifyContent: 'center' },
  copyText: { fontSize: 14, lineHeight: 20, fontWeight: labelWeight, color: colors.text },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, minWidth: 0, paddingVertical: 14, paddingHorizontal: 16, gap: 2 },
  statValue: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, fontWeight: '900', letterSpacing: -0.48, color: colors.text },
  statLabel: { fontSize: 14, lineHeight: 20, color: colors.mutedText },
  footer: { marginTop: 'auto', paddingTop: 8 },
  share: { minHeight: 56, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  applyCode: { borderRadius: 16, cornerSmoothing: 0.6, backgroundColor: colors.tariffAccent },
  shareText: { fontSize: 16, lineHeight: 22, fontWeight: labelWeight, color: colors.text },
});
