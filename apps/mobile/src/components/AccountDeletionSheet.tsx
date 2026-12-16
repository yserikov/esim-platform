import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getOrder, getUserOrders } from '../api/checkout';
import { modalDragStyle, useModalSwipe } from '../hooks/useModalSwipe';
import { useSavingsBalance } from '../hooks/useSavingsBalance';
import { formatBonuses } from '../catalog/bonusPricing';
import { formatTotalRemaining, groupOrders, type DisplayOrder } from '../orders/myEsims';
import { colors } from '../theme';
import { fonts, StyleSheet } from '../ui/design';
import { ScrollView } from '../ui/ScrollView';
import { AnimatedView, Pressable, View } from '../ui/Surface';
import { Text } from '../ui/Text';

type Props = {
  accessToken: string | null;
  busy: boolean;
  online: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
};

const profileIcon = require('../../assets/account-deletion/profile.svg');
const closeIcon = require('../../assets/account-deletion/close.svg');
const number = new Intl.NumberFormat('ru-RU');
const plural = new Intl.PluralRules('ru-RU');

async function loadActiveOrders(token: string, signal: AbortSignal) {
  const orders = new Map<string, DisplayOrder>();
  const cursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const page = await getUserOrders(token, signal, cursor);
    for (const order of page.data) orders.set(order.id, order);
    cursor = page.meta.has_more ? page.meta.next_cursor : null;
    if (cursor && cursors.has(cursor)) throw new Error('Не удалось загрузить список eSIM');
    if (cursor) cursors.add(cursor);
  } while (cursor && !signal.aborted);
  const candidates = [...orders.values()].filter(order =>
    order.state === 'delivered' && ['active', 'activated'].includes(order.esim_status?.trim().toLowerCase() ?? ''));
  const active = [];
  for (const order of candidates) {
    if (signal.aborted) break;
    const details = await getOrder(order.id, token, signal).then(result => result.data, () => order);
    active.push(details);
  }
  return groupOrders(active).active;
}

function activeLabel(orders: DisplayOrder[]) {
  const count = orders.length;
  if (!count) return 'Нет активных eSIM';
  const adjective = plural.select(count) === 'one' ? 'активная' : 'активных';
  const label = `${number.format(count)} ${adjective} eSIM`;
  const remaining = formatTotalRemaining(orders);
  return remaining ? `${label} — ${remaining}` : label;
}

export function AccountDeletionSheet({ accessToken, busy, online, error, onClose, onConfirm }: Props) {
  const insets = useSafeAreaInsets();
  const swipe = useModalSwipe(onClose, { waitForShow: true, canDismiss: () => !busy });
  const { state: savings } = useSavingsBalance();
  const savingsLabel = savings.status === 'ready' ? `${formatBonuses(savings.amount)} в копилке`
    : savings.status === 'loading' ? 'Загружаем баланс копилки…' : 'Баланс копилки недоступен';
  const [active, setActive] = useState<{ token: string; label: string } | null>(null);
  useEffect(() => {
    if (!accessToken || !online) return;
    const controller = new AbortController();
    const { signal } = controller;
    void loadActiveOrders(accessToken, signal).then(orders => {
      if (!signal.aborted) setActive({ token: accessToken, label: activeLabel(orders) });
    }).catch(() => {
      if (!signal.aborted) setActive({ token: accessToken, label: 'Данные об активных eSIM недоступны' });
    });
    return () => controller.abort();
  }, [accessToken, online]);
  const esimLabel = active?.token === accessToken ? active.label
    : online && accessToken ? 'Загружаем активные eSIM…' : 'Данные об активных eSIM недоступны';

  return <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent
    onRequestClose={onClose} onShow={swipe.onShow}>
    <View style={s.overlay}>
      <AnimatedView pointerEvents="none" style={[StyleSheet.absoluteFill, s.backdrop, swipe.backdropStyle]} />
      <AnimatedView onLayout={swipe.onLayout} style={[s.sheet, swipe.panelStyle, { marginTop: insets.top }]}
        accessibilityViewIsModal testID="profile-delete-sheet">
        <View {...swipe.panHandlers} style={[s.header, modalDragStyle]}>
          <View style={s.handle} />
          <View style={s.badge}>
            <Image source={profileIcon} style={s.profileIcon} accessible={false} />
          </View>
          <Text style={s.title} accessibilityRole="header">Удалить аккаунт?</Text>
        </View>
        <ScrollView {...swipe.scrollProps} showsVerticalScrollIndicator={false}
          contentContainerStyle={[s.content, { paddingBottom: Math.max(42, insets.bottom + 8) }]}>
          <View style={s.losses}>
            {[esimLabel, savingsLabel].map((label, index) => <View key={index} style={s.row}>
              <Image source={closeIcon} style={s.closeIcon} accessible={false} />
              <Text style={s.label}>{label}</Text>
            </View>)}
          </View>
          <Text style={s.hint}>Отменить это действие нельзя</Text>
          {!!error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
          <View style={s.actions}>
            <Pressable onPress={onConfirm} disabled={!online || busy} accessibilityRole="button"
              accessibilityState={{ busy }} testID="profile-confirm-delete" style={[s.button, s.confirm, (!online || busy) && s.disabled]}>
              <Text style={s.buttonText}>{busy ? 'Удаляем…' : 'Удалить навсегда'}</Text>
            </Pressable>
            <Pressable onPress={onClose} disabled={busy} accessibilityRole="button" testID="profile-cancel-delete" style={[s.button, s.cancel]}>
              <Text style={s.buttonText}>Оставить аккаунт</Text>
            </Pressable>
          </View>
        </ScrollView>
      </AnimatedView>
    </View>
  </Modal>;
}

const danger = '#FF5959';
const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { width: '100%', maxWidth: 600, flexShrink: 1, backgroundColor: '#1C1C1F', borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' },
  header: { alignItems: 'center', paddingTop: 28, paddingHorizontal: 16, gap: 14 },
  handle: { position: 'absolute', top: 8, width: 36, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)' },
  badge: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,89,89,0.15)', alignItems: 'center', justifyContent: 'center' },
  profileIcon: { width: 27.6114, height: 28 },
  closeIcon: { width: 16, height: 16 },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, fontWeight: '900', textAlign: 'center', color: colors.text },
  content: { paddingHorizontal: 16, paddingTop: 14, gap: 14 },
  losses: { backgroundColor: colors.surface, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flexShrink: 1, fontFamily: fonts.text, fontSize: 15, lineHeight: 21, color: colors.text },
  hint: { fontFamily: fonts.text, fontSize: 14, lineHeight: 20, color: colors.mutedText, textAlign: 'center' },
  error: { fontFamily: fonts.text, fontSize: 14, lineHeight: 20, color: '#FF9999', textAlign: 'center' },
  actions: { gap: 8 },
  button: { minHeight: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  confirm: { backgroundColor: danger },
  cancel: { backgroundColor: colors.selectedTab },
  disabled: { opacity: 0.6 },
  buttonText: { fontFamily: fonts.text, fontSize: 16, lineHeight: 22, fontWeight: '600', textAlign: 'center', color: colors.text },
});
