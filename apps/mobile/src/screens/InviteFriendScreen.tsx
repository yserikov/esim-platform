import { Image } from 'expo-image';
import { Platform } from 'react-native';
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
  share: require('../../assets/mvp/f4b30.svg'),
};
const labelWeight = Platform.OS === 'web' ? '500' : '600';

function InviteArtwork() {
  return <View style={styles.artwork} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Image source={artwork.connection} style={styles.connection} contentFit="contain" accessible={false} />
    <View style={[styles.avatar, styles.firstAvatar]}>
      <Image source={artwork.cats} style={[styles.catImage, styles.firstCat]} contentFit="fill" accessible={false} />
    </View>
    <View style={[styles.avatar, styles.secondAvatar]}>
      <Image source={artwork.cats} style={[styles.catImage, styles.secondCat]} contentFit="fill" accessible={false} />
    </View>
    <View style={[styles.bonus, styles.firstBonus]}>
      <Image source={artwork.bonus} style={styles.bonusImage} accessible={false} />
      <Text style={styles.bonusText}>−10%</Text>
    </View>
    <View style={[styles.bonus, styles.secondBonus]}>
      <Image source={artwork.bonus} style={styles.bonusImage} accessible={false} />
      <Text style={styles.bonusText}>+200 бонусов</Text>
    </View>
  </View>;
}

export function InviteFriendScreen({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const top = (Platform.OS === 'web' ? 48 : insets.top) + 8;

  return <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}
    testID="screen-invite-friend" contentContainerStyle={[styles.content, {
      paddingTop: top, paddingBottom: Math.max(42, insets.bottom + 8),
      paddingHorizontal: Math.max(12, insets.left, insets.right),
    }]}>
    <View style={styles.inset}><GlassActionButton action="back" onPress={onBack} /></View>
    <View style={styles.heading} accessibilityRole="header" accessibilityLabel="Зовите друзей — по 200 бонусов за друга">
      <Text style={styles.title}>Зовите друзей —</Text>
      <View style={styles.stickerSlot}>
        <View style={styles.sticker}>
          <Image source={artwork.heading} style={styles.stickerImage} contentFit="fill" accessible={false} />
          <Text style={[styles.title, styles.stickerText]} numberOfLines={1} adjustsFontSizeToFit>по 200 бонусов за друга</Text>
        </View>
      </View>
    </View>
    <View style={[styles.card, styles.banner]}>
      <Text style={styles.bannerTitle} accessibilityRole="header">Вам и другу</Text>
      <Text style={styles.bannerText}>
        Другу — скидка 10% на первую eSIM. Вам — 200 бонусов в копилку, когда друг потратит у нас 500 ₽ на eSIM
      </Text>
      <InviteArtwork />
    </View>
    <View style={[styles.card, styles.codeCard]}>
      <View style={styles.code}>
        <Text style={styles.codeLabel}>Ваш код</Text>
        <Text style={styles.codeValue}>—</Text>
      </View>
      <Pressable disabled accessibilityRole="button" accessibilityState={{ disabled: true }}
        accessibilityHint="Код приглашения пока недоступен" style={styles.copy}>
        <Text style={styles.copyText}>Скопировать</Text>
      </Pressable>
    </View>
    <View style={styles.stats}>
      <View style={[styles.card, styles.stat]}>
        <Text style={styles.statValue}>—</Text>
        <Text style={styles.statLabel}>друзей копят</Text>
      </View>
      <View style={[styles.card, styles.stat]}>
        <Text style={styles.statValue}>—</Text>
        <Text style={styles.statLabel}>уже получено</Text>
      </View>
    </View>
    <View style={styles.footer}>
      <Pressable accessibilityRole="button" disabled={!canShareLink()} onPress={() => void shareLink(invitePath, 'ТурСим — пригласить друга')}
        accessibilityHint="Общая ссылка на экран приглашения" testID="invite-share" style={styles.share}>
        <Image source={artwork.share} style={styles.shareIcon} contentFit="contain" accessible={false} />
        <Text style={styles.shareText}>Поделиться ссылкой</Text>
      </Pressable>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, gap: 12 },
  inset: { paddingHorizontal: 12, alignItems: 'flex-start' },
  heading: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8, gap: 2 },
  title: { fontFamily: fonts.display, fontSize: Platform.OS === 'ios' ? 28 : 27, lineHeight: 36, fontWeight: '900', letterSpacing: -0.56, color: colors.text },
  stickerSlot: { width: 267, maxWidth: '100%', height: 48, justifyContent: 'center' },
  sticker: { height: 41, transform: [{ rotate: '1.5deg' }], justifyContent: 'center' },
  stickerImage: { position: 'absolute', width: 266, height: 41 },
  stickerText: { marginHorizontal: 12, fontSize: Platform.OS === 'ios' ? 28 : 25, color: colors.ink },
  card: { borderRadius: 24, cornerSmoothing: 0.6, backgroundColor: colors.surface },
  banner: { minHeight: 248, backgroundColor: colors.tariffAccent, overflow: 'hidden', padding: 18, paddingBottom: 124 },
  bannerTitle: { fontFamily: fonts.accent, fontSize: 34, lineHeight: 42, fontWeight: '900', letterSpacing: -1.02, color: colors.text },
  bannerText: { fontSize: 14, lineHeight: 20, fontWeight: labelWeight, letterSpacing: -0.056, color: 'rgba(255,255,255,0.8)' },
  artwork: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 108, width: '100%', maxWidth: 351, alignSelf: 'center' },
  connection: { position: 'absolute', width: 240, height: 70, alignSelf: 'center', marginLeft: 9, top: 0 },
  avatar: { position: 'absolute', top: 34, width: 60, height: 60, borderRadius: 30, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.15)', borderWidth: 2, borderStyle: 'dashed', borderColor: colors.text },
  firstAvatar: { left: 40 },
  secondAvatar: { right: 32 },
  catImage: { position: 'absolute' },
  firstCat: { width: 122.19, height: 91.64, left: -0.18, top: -6.56 },
  secondCat: { width: 111.22, height: 83.41, left: -51.56, top: -7.18 },
  bonus: { position: 'absolute', width: 62, height: 21, justifyContent: 'center' },
  firstBonus: { left: 31, top: 17.65, transform: [{ rotate: '4deg' }] },
  secondBonus: { right: 38, top: 14.3, transform: [{ rotate: '-4deg' }] },
  bonusImage: { position: 'absolute', width: 62, height: 21 },
  bonusText: { marginLeft: 7, fontFamily: fonts.display, fontSize: 14, lineHeight: 18, fontWeight: '900', letterSpacing: -0.28, color: colors.ink },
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
  share: { minHeight: 56, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderRadius: 16, cornerSmoothing: 0.6, backgroundColor: colors.tariffAccent },
  shareIcon: { width: 20, height: 20 },
  shareText: { fontSize: 16, lineHeight: 22, fontWeight: labelWeight, color: colors.text },
});
