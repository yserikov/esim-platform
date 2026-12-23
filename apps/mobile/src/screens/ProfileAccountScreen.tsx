import { SwipeDialog } from '../components/SwipeDialog';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Image, type ImageSource } from 'expo-image';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, Pressable as NativePressable } from 'react-native';
import { ScrollView } from '../ui/ScrollView';
import { Pressable, View } from '../ui/Surface';
import { fonts, StyleSheet } from '../ui/design';
import { Text } from '../ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AuthUser } from '../../../../packages/shared/contracts/auth';
import { fetchNotificationPreferences } from '../api/auth';
import { useAuth } from '../auth/AuthProvider';
import { useOnline } from '../service/connectivity';
import { useSavingsBalance } from '../hooks/useSavingsBalance';
import { formatBonuses } from '../catalog/bonusPricing';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/stack';
import type { RootTabParamList } from '../navigation/tabs';
import { colors, getTabBarBottom, tabBarLayout } from '../theme';

const assets = {
  avatar: require('../../assets/profile-account/avatar.svg'),
  edit: require('../../assets/profile-account/edit-pencil.svg'),
  chevron: require('../../assets/profile-account/chevron.svg'),
  esims: require('../../assets/profile-account/esims.svg'),
  invite: require('../../assets/profile-account/invite.svg'),
  notifications: require('../../assets/profile-account/notifications.svg'),
  language: require('../../assets/profile-account/language.svg'),
  install: require('../../assets/profile-account/install.svg'),
  support: require('../../assets/profile-account/support.svg'),
  documents: require('../../assets/profile-account/documents.svg'),
  mascot: require('../../assets/savings/mascot-coins.png'),
};
const SavingsPressable = Platform.OS === 'web' ? Pressable : NativePressable;

type Notice = { title: string; message: string };
type RowProps = {
  label: string;
  icon: ImageSource;
  testID: string;
  detail?: string;
  accent?: boolean;
  divider?: boolean;
  onPress: () => void;
};

function AccountRow({ label, icon, detail, accent, divider, testID, onPress }: RowProps) {
  return <Pressable accessibilityRole="button" accessibilityLabel={detail ? label + ', ' + detail : label} onPress={onPress} testID={testID} style={({ pressed }) => [styles.row, divider && styles.divider, pressed && styles.pressed]}>
    <View style={styles.iconSlot}>
      <Image source={icon} style={styles.icon} contentFit="contain" accessible={false} />
    </View>
    <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
    {detail && <Text style={[styles.detail, accent && styles.detailAccent]}>{detail}</Text>}
    <Image source={assets.chevron} style={styles.icon} contentFit="contain" accessible={false} />
  </Pressable>;
}

export function ProfileAccountScreen({ user }: { user: AuthUser }) {
  const auth = useAuth();
  const online = useOnline();
  const { accessToken } = auth;
  const [notificationDetail, setNotificationDetail] = useState<string>();
  useFocusEffect(useCallback(() => {
    if (!accessToken || !online) return;
    let active = true;
    fetchNotificationPreferences(accessToken).then(({ essential, marketing }) => {
      if (active) setNotificationDetail(essential || marketing ? 'вкл' : 'выкл');
    }).catch(() => { if (active) setNotificationDetail(undefined); });
    return () => { active = false; };
  }, [accessToken, online]));
  const { state: savings } = useSavingsBalance();
  const program = savings.status === "ready" ? savings.data.program : undefined;
  const balance = formatBonuses(savings.status === 'ready' ? savings.amount : 0);
  const balanceHint = savings.status === 'error' ? 'Баланс пока недоступен' : null;
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const stack = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const [notice, setNotice] = useState<Notice | null>(null);
  const label = user.display_name || user.email.split('@')[0] || 'Пользователь';
  const topInset = Platform.OS === 'web' ? 48 : insets.top;
  const bottomInset = getTabBarBottom(insets.bottom, Platform.OS === 'web');
  const unavailable = (title: string, message: string) => setNotice({ title, message });
  return <View style={styles.screen} testID="screen-profile">
    <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false} bounces={false} overScrollMode="never" testID="profile-account-scroll" contentContainerStyle={[styles.content, { paddingTop: topInset + 12, paddingHorizontal: Math.max(12, insets.left, insets.right), paddingBottom: Math.max(120, bottomInset + tabBarLayout.height + 20) }]}>
      <Pressable onPress={() => stack.navigate('ProfileEdit')} accessibilityRole="button" accessibilityLabel="Редактировать профиль" style={styles.header} testID="profile-account-header">
        <View style={styles.avatar} accessible={false}>
          <Image source={user.avatar ? { uri: user.avatar } : assets.avatar}
            style={user.avatar ? styles.avatarPhoto : styles.avatarIcon} accessible={false} />
          <View style={styles.editBadge}>
            <Image source={assets.edit} style={styles.pencil} accessible={false} />
          </View>
        </View>
        <View style={styles.identity}>
          <Text style={styles.name} numberOfLines={1} testID="profile-name">{label}</Text>
          <Text style={styles.email} numberOfLines={1} selectable testID="profile-email">{user.email}</Text>
        </View>
        <Image source={assets.chevron} style={styles.icon} />
      </Pressable>

      <SavingsPressable onPress={() => navigation.navigate('Savings')} accessibilityRole="button"
        accessibilityLabel={['Копилка', balance, balanceHint].filter(Boolean).join('. ')}
        accessibilityState={{ busy: savings.status === 'loading' }} testID="profile-savings"
        style={({ pressed }) => [styles.savings, pressed && styles.pressed]}>
        <Text style={styles.savingsLabel}>Копилка</Text>
        {savings.status === 'loading'
          ? <ActivityIndicator size="small" color={colors.ink} style={styles.balanceLoading} accessible={false} />
          : <Text style={styles.balance} numberOfLines={1} adjustsFontSizeToFit testID="profile-savings-balance">{balance}</Text>}
        <View style={styles.cashback}>
          <Text style={styles.cashbackText} numberOfLines={1} adjustsFontSizeToFit>{balanceHint ?? `${program?.cashback_percent ?? 10}% с каждой покупки`}</Text>
        </View>
        <Image source={assets.mascot} style={styles.mascot} contentFit="contain" transition={0} accessible={false} />
      </SavingsPressable>

      <View style={styles.card} testID="profile-purchases">
        <View style={styles.cardHeading}><Text style={styles.cardTitle} accessibilityRole="header">Покупки</Text></View>
        <AccountRow label="Мои eSIM" icon={assets.esims} testID="profile-my-esims" divider onPress={() => navigation.navigate('MyEsims')} />
        <AccountRow label="Пригласить друга" icon={assets.invite} detail={`+${program?.referral_reward ?? 200} бонусов`} accent testID="profile-invite" onPress={() => stack.navigate('Loyalty', { mode: 'invite' })} />
      </View>

      <View style={styles.card} testID="profile-settings">
        <View style={styles.cardHeading}><Text style={styles.cardTitle} accessibilityRole="header">Настройки</Text></View>
        <AccountRow label="Уведомления" icon={assets.notifications} detail={online ? notificationDetail : undefined} testID="profile-notifications" divider onPress={() => stack.navigate('ProfileNotifications')} />
        <AccountRow label="Язык и валюта" icon={assets.language} detail="RU · ₽" testID="profile-language" onPress={() => unavailable('Язык и валюта', 'Сейчас интерфейс доступен на русском языке. Выбор языка и валюты появится позже.')} />
      </View>

      <View style={styles.card} testID="profile-help">
        <View style={styles.cardHeading}><Text style={styles.cardTitle} accessibilityRole="header">Помощь</Text></View>
        <AccountRow label="Как поставить eSIM" icon={assets.install} testID="profile-install" divider onPress={() => stack.navigate('EsimGuide')} />
        <AccountRow label="Написать в поддержку" icon={assets.support} detail="24/7" testID="profile-support" divider onPress={() => stack.navigate('Help')} />
        <AccountRow label="Документы" icon={assets.documents} testID="profile-documents"
          onPress={() => stack.navigate('ProfileDocuments')} />
      </View>

      {auth.restoreError && <Pressable onPress={() => void auth.retryRestore().catch(() => {})} accessibilityRole="button" testID="profile-restore-retry"><Text style={styles.noticeText}>{auth.restoreError} Нажмите, чтобы повторить.</Text></Pressable>}
    </ScrollView>

    {notice !== null && <SwipeDialog style={styles.modalCard} onClose={() => setNotice(null)}
      title={<Text style={styles.cardTitle} accessibilityRole="header">{notice.title}</Text>}>
      <Text style={styles.noticeText}>{notice.message}</Text>
      <Pressable onPress={() => setNotice(null)} accessibilityRole="button" testID="profile-notice-close" style={({ pressed }) => [styles.close, pressed && styles.pressed]}><Text style={styles.closeText}>Понятно</Text></Pressable>
    </SwipeDialog>}
  </View>;
}

const fontFamily = fonts.text;
const displayFont = fonts.display;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', gap: 12 },
  header: { minHeight: 72, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  avatarPhoto: { width: 64, height: 64, borderRadius: 32 },
  avatarIcon: { width: 29.9, height: 30.321 },
  editBadge: { position: 'absolute', left: 39, top: 39, width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: colors.background, backgroundColor: colors.tariffAccent, alignItems: 'center', justifyContent: 'center' },
  pencil: { width: 14, height: 14 },
  identity: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontFamily: displayFont, fontSize: 26, lineHeight: 29, fontWeight: '900', letterSpacing: -0.52, color: colors.text, includeFontPadding: false },
  email: { fontFamily, fontSize: 14, lineHeight: 20, letterSpacing: -0.056, color: colors.mutedText, includeFontPadding: false },
  savings: { height: 132, borderRadius: 24, cornerSmoothing: 0.6, overflow: 'hidden', backgroundColor: colors.lime },
  savingsLabel: { position: 'absolute', left: 18, top: 18, fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: -0.056, color: colors.mutedInk, includeFontPadding: false },
  balance: { position: 'absolute', left: 16, top: 38, right: 136, fontFamily: fonts.accent, fontSize: 26, lineHeight: 32, fontWeight: '900', letterSpacing: -0.78, color: colors.ink, includeFontPadding: false },
  balanceLoading: { position: 'absolute', top: 38, left: 16, height: 32 },
  cashback: { position: 'absolute', left: 16, top: 86, maxWidth: '57%', backgroundColor: 'rgba(0,0,0,0.1)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  cashbackText: { fontFamily, fontSize: 13, lineHeight: 20, fontWeight: '600', letterSpacing: -0.052, color: '#121214', includeFontPadding: false },
  mascot: { position: 'absolute', right: -6, top: 1, width: 174, height: 174 },
  card: { paddingTop: 16, paddingBottom: 4, borderRadius: 24, cornerSmoothing: 0.6, backgroundColor: colors.surface, overflow: 'hidden' },
  cardHeading: { paddingHorizontal: 16, paddingBottom: 6 },
  cardTitle: { fontFamily: displayFont, fontSize: 20, lineHeight: 25, fontWeight: '900', letterSpacing: -0.4, color: colors.text, includeFontPadding: false },
  row: { minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  iconSlot: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  icon: { width: 20, height: 20, flexShrink: 0 },
  rowLabel: { flex: 1, minWidth: 0, fontFamily, fontSize: 16, lineHeight: 22, letterSpacing: -0.064, color: colors.text, includeFontPadding: false },
  detail: { fontFamily, fontSize: 14, lineHeight: 20, letterSpacing: -0.056, color: 'rgba(255,255,255,0.45)', includeFontPadding: false },
  detailAccent: { color: colors.lime },
  pressed: { opacity: 0.8 },
  modalCard: { width: '100%', maxWidth: 400, padding: 24, borderRadius: 24, borderCurve: 'continuous', gap: 20, backgroundColor: colors.surface },
  noticeText: { fontFamily, fontSize: 16, lineHeight: 22, color: colors.text },
  close: { minHeight: 48, padding: 12, borderRadius: 16, borderCurve: 'continuous', backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
});
