import { GlassActionButton } from './GlassActionButton';
import { modalDragStyle, useModalSwipe } from '../hooks/useModalSwipe';
import { Image } from 'expo-image';
import { useOnline } from '../service/connectivity';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Linking, Platform, type LayoutChangeEvent } from 'react-native';
import { ScrollView } from '../ui/ScrollView';
import { AnimatedView, Pressable, View } from '../ui/Surface';
import { fonts, StyleSheet } from '../ui/design';
import { Text } from '../ui/Text';
import type { OrderData } from '../../../../packages/shared/contracts/checkout';
import { appleInstallationUrl, manualDetails, supportsQuickInstall, type InstallationMethod } from '../orders/installation';
import { copyInstallationValue, exportInstallationQr } from '../orders/installationActions';
import { colors } from '../theme';

const assets = {
  heading: require('../../assets/installation/install-heading.svg'),
  phone: require('../../assets/installation/phone.svg'),
  download: require('../../assets/installation/download.svg'),
};
const methods = [{ id: 'quick', label: 'Быстро' }, { id: 'qr', label: 'QR-код' }, { id: 'manual', label: 'Вручную' }] as const;
const steps = ['Настройки → Сотовая связь', 'Добавить eSIM → Ввести вручную', 'Вставьте адрес и код'];

type Props = {
  order: OrderData | null; topInset: number; bottomInset: number; onClose: () => void;
  onRefresh: () => void; refreshing: boolean; loadQr: () => Promise<Blob>;
  initialMethod?: InstallationMethod; previewQuickSupported?: boolean;
  statusError?: string | null;
};

function QrLoader() {
  return <ActivityIndicator animating color={colors.tariffAccent} size="large" accessible
    accessibilityRole="progressbar" accessibilityLabel="Загружаем QR-код" accessibilityState={{ busy: true }}
    testID="installation-qr-loader" />;
}

function QrPreview({ url, onError }: { url: string; onError: () => void }) {
  const [displayed, setDisplayed] = useState(false);
  return <>
    <Image source={{ uri: url }} cachePolicy="none" style={styles.qrImage} contentFit="contain"
      transition={{ duration: 240, effect: 'cross-dissolve', timing: 'ease-out' }}
      onDisplay={() => setDisplayed(true)} onError={onError} accessible={displayed}
      accessibilityLabel="QR-код для установки вашей eSIM" testID="installation-qr-image" />
    {!displayed && <View pointerEvents="none" style={styles.qrLoadingOverlay}><QrLoader /></View>}
  </>;
}

export function InstallationSheet({ order, topInset, bottomInset, onClose, onRefresh, refreshing, loadQr, initialMethod = 'quick', previewQuickSupported, statusError }: Props) {
  const [method, setMethod] = useState<InstallationMethod>(initialMethod);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [instruction, setInstruction] = useState(false);
  const contentScroll = useRef<ScrollView>(null);
  const revealInstruction = useRef(false);
  const instructionLayout = useRef<{ y: number; height: number } | null>(null);
  const scrollLayout = useRef({ viewport: 0, content: 0 });
  const online = useOnline();
  const [failedQrUrl, setFailedQrUrl] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  const exporting = useRef(false);
  const detail = order ? manualDetails(order) : { address: '', matchingId: '' };
  const quickUrl = order ? appleInstallationUrl(order) : null;
  const quickSupported = previewQuickSupported ?? supportsQuickInstall(Platform.OS, Platform.Version,
    Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.userAgent : '', Platform.OS === 'ios' && Platform.isPad);
  const qrUrl = order?.provision?.qr_code_url;
  const expires = order?.provision?.qr_code_url_expires;
  const qrReady = !!qrUrl && failedQrUrl !== qrUrl && (!expires || Date.parse(expires) > Date.now());
  const waitingForQr = refreshing || (!qrUrl && online && !statusError);
  const canExportQr = qrReady && (qrUrl?.startsWith('file:') ? Platform.OS === 'ios' : online);

  useEffect(() => {
    mounted.current = true;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    const browser = Platform.OS === 'web' && typeof document !== 'undefined' ? document : null;
    browser?.addEventListener('keydown', escape);
    return () => { mounted.current = false; clearTimeout(copyTimer.current); back.remove(); browser?.removeEventListener('keydown', escape); };
  }, [onClose]);

  const copy = async (key: string, value: string) => {
    setFailure(null);
    try {
      await copyInstallationValue(value);
      if (!mounted.current) return;
      setCopied(key); clearTimeout(copyTimer.current); copyTimer.current = setTimeout(() => setCopied(null), 2000);
    } catch (error) { if (mounted.current) setFailure(error instanceof Error ? error.message : 'Не удалось скопировать. Выделите текст и скопируйте вручную.'); }
  };
  const exportQr = async (intent: 'share' | 'save') => {
    if (exporting.current || !canExportQr || !qrUrl) return;
    exporting.current = true; setWorking(true); setFailure(null); setFeedback(null);
    try {
      const blob = await loadQr();
      if (!mounted.current) return;
      const message = await exportInstallationQr(blob, intent, qrUrl);
      if (mounted.current) setFeedback(message);
    } catch (error) { if (mounted.current) setFailure(error instanceof Error ? error.message : 'Не удалось сохранить QR-код. Повторите попытку.'); }
    finally { exporting.current = false; if (mounted.current) setWorking(false); }
  };
  const quickInstall = async () => {
    setFailure(null);
    if (!quickSupported) { setMethod('qr'); return; }
    if (!quickUrl) { setFailure('Данные для быстрой установки ещё готовятся. Обновите заказ или выберите QR-код.'); return; }
    try { await Linking.openURL(quickUrl); }
    catch { setFailure('Не удалось открыть установку. Попробуйте QR-код или ручной способ.'); }
  };
  const swipe = useModalSwipe(onClose);
  const toggleInstruction = () => {
    revealInstruction.current = !instruction;
    instructionLayout.current = null;
    setInstruction(!instruction);
  };
  const scrollToInstruction = () => {
    const layout = instructionLayout.current;
    const { viewport, content } = scrollLayout.current;
    // The child and scroll content can report their new sizes in either order.
    if (!revealInstruction.current || !layout || !viewport || content + 1 < layout.y + layout.height) return;
    revealInstruction.current = false;
    const y = Math.max(0, Math.min(layout.y - 14, content - viewport));
    contentScroll.current?.scrollTo({ y, animated: true });
  };
  const onInstructionLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    instructionLayout.current = layout;
    scrollToInstruction();
  };
  const waiting = <View style={styles.waiting}><Text style={styles.muted}>Данные установки ещё готовятся.</Text><Pressable onPress={onRefresh} disabled={!online || refreshing} accessibilityRole="button" testID="installation-refresh"><Text style={styles.link}>{refreshing ? 'Обновляем…' : 'Обновить данные'}</Text></Pressable></View>;

  return <View style={[styles.overlay, { paddingTop: Math.max(topInset + 8, 54) }]} testID="installation-overlay" accessibilityViewIsModal>
    <AnimatedView pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, swipe.backdropStyle]} />
    <Pressable onPress={onClose} style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Закрыть установку" />
    <Animated.View onLayout={swipe.onLayout} style={[styles.sheet, styles.sheetCorners, swipe.panelStyle]} testID="installation-sheet">
      <View {...swipe.panHandlers} style={[styles.dragArea, modalDragStyle]}>
        <View style={styles.handle} pointerEvents="none" />
        <View style={styles.header}>
          <View style={styles.headingSlot} accessibilityRole="header" accessibilityLabel="Установить eSIM"><Image source={assets.heading} style={styles.heading} contentFit="contain" accessible={false} /></View>
          <GlassActionButton action="close" onPress={onClose} accessibilityLabel="Закрыть установку" testID="installation-close" />
        </View>
      </View>
      <ScrollView {...swipe.scrollProps} ref={contentScroll} style={styles.scroll} testID="installation-scroll" showsVerticalScrollIndicator={false}
        onLayout={event => { scrollLayout.current.viewport = event.nativeEvent.layout.height; scrollToInstruction(); }}
        onContentSizeChange={(_width, height) => { scrollLayout.current.content = height; scrollToInstruction(); }}
        contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.content}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {methods.map(item => <Pressable key={item.id} onPress={() => { setMethod(item.id); setFailure(null); setFeedback(null); revealInstruction.current = false; setInstruction(false); }} style={[styles.tab, method === item.id && styles.selectedTab]} accessibilityRole="tab" accessibilityState={{ selected: method === item.id }} testID={`installation-tab-${item.id}`}>
            <Text style={[styles.tabText, method === item.id && styles.selectedText]}>{item.label}</Text>
          </Pressable>)}
        </View>
        {method === 'quick' && <>
          <View style={styles.quickCard} testID="installation-quick-card">
            <View style={styles.phoneSlot}><Image source={assets.phone} style={styles.phone} contentFit="contain" accessible={false} /></View>
            <Text style={styles.quickTitle}>В один тап на этом iPhone</Text>
            <Text style={styles.muted}>{quickSupported ? 'iOS 17.4 и новее. Откроются настройки — останется нажать «Продолжить»' : 'На iPhone с iOS 17.4 и новее. На другом устройстве используйте QR-код или ручную установку'}</Text>
          </View>
          <Pressable onPress={() => void quickInstall()} disabled={quickSupported && !online} style={({ pressed }) => [styles.primary, pressed && styles.pressed]} accessibilityRole="button" testID="installation-quick-install"><Text style={styles.primaryText}>{quickSupported ? 'Установить на этот iPhone' : 'Открыть QR-код'}</Text></Pressable>
        </>}
        {method === 'qr' && <>
          <View style={styles.qrCard} testID="installation-qr-card">
            <View style={styles.qrWhite} testID="installation-qr-frame">
              {qrReady ? <QrPreview key={qrUrl} url={qrUrl} onError={() => setFailedQrUrl(qrUrl)} />
                : waitingForQr ? <QrLoader />
                : <Pressable onPress={() => { setFailedQrUrl(null); onRefresh(); }} disabled={!online} accessibilityRole="button" testID="installation-qr-refresh">
                  <Text style={styles.qrRetry}>Обновить QR-код</Text>
                </Pressable>}
            </View>
            <Text style={styles.muted}>Отсканируйте камерой с телефона, на который ставите eSIM</Text>
          </View>
          <View style={styles.actions}>
            <GlassActionButton action="share" onPress={() => void exportQr('share')} disabled={!canExportQr || working} busy={working}
              testID="installation-share" style={styles.qrAction} caption={<Text style={styles.actionText}>Поделиться</Text>} />
            <Pressable onPress={() => void exportQr('save')} disabled={!canExportQr || working} accessibilityRole="button" accessibilityLabel="Сохранить"
              accessibilityState={{ disabled: !canExportQr || working, busy: working }} testID="installation-save"
              style={({ pressed }) => [styles.qrAction, styles.secondary, (!canExportQr || working || pressed) && styles.pressed]}>
              {working ? <ActivityIndicator color={colors.text} size="small" /> : <Image source={assets.download} style={styles.icon} contentFit="contain" accessible={false} />}
              <Text style={styles.actionText}>Сохранить</Text>
            </Pressable>
          </View>
        </>}
        {method === 'manual' && <>
          <View style={styles.manualCard} testID="installation-manual-card">
            {([{ key: 'address', label: 'SM-DP+ адрес', value: detail.address }, { key: 'code', label: 'Код активации', value: detail.matchingId }] as const).map((field, index) => <View key={field.key} style={[styles.field, index === 0 && styles.divider]}>
              <View style={styles.fieldCopy}><Text style={styles.fieldLabel}>{field.label}</Text><Text style={styles.fieldValue} selectable testID={`installation-${field.key}`}>{field.value || 'Ещё готовится'}</Text></View>
              <Pressable onPress={() => void copy(field.key, field.value)} disabled={!field.value} accessibilityRole="button" accessibilityLabel={`Копировать ${field.label}`} testID={`installation-copy-${field.key}`} style={[styles.copyButton, !field.value && styles.pressed]}><Text style={styles.copyText}>{copied === field.key ? 'Скопировано' : 'Копировать'}</Text></Pressable>
            </View>)}
          </View>
          {(!detail.address || !detail.matchingId) && waiting}
          <View style={styles.steps}>{steps.map((step, index) => <View key={step} style={styles.step}><View style={styles.stepNumber}><Text style={styles.stepNumberText}>{index + 1}</Text></View><Text style={styles.stepText}>{Platform.OS === 'android' && index === 0 ? 'Настройки → Сеть и интернет → SIM' : step}</Text></View>)}</View>
          <View style={styles.spacer} />
        </>}
        {(failure || statusError) && <Text style={styles.error} accessibilityRole="alert">{failure ?? statusError}</Text>}
        {feedback && <Text style={styles.feedback} accessibilityLiveRegion="polite">{feedback}</Text>}
        {instruction && <View style={styles.instructions} onLayout={onInstructionLayout} testID="installation-instruction-content"><Text style={styles.instructionTitle}>Как установить eSIM</Text><Text style={styles.instructionText}>1. Подключитесь к Wi-Fi.{ '\n' }2. Откройте настройки сотовой связи и выберите добавление eSIM.{ '\n' }3. Отсканируйте QR-код с другого экрана или введите SM-DP+ адрес и код активации из вкладки «Вручную».{ '\n' }4. Подтвердите добавление eSIM и следуйте подсказкам телефона.</Text></View>}
      </ScrollView>
      <View style={[styles.instructionFooter, { paddingBottom: bottomInset }]}>
        <Pressable onPress={toggleInstruction} hitSlop={8} accessibilityRole="button" accessibilityState={{ expanded: instruction }}
          testID="installation-instructions"><Text style={styles.link}>{instruction ? 'Свернуть инструкцию' : 'Подробная инструкция'}</Text></Pressable>
      </View>
    </Animated.View>
  </View>;
}

const fontFamily = fonts.text;
const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { width: '100%', height: 594, flexShrink: 1, backgroundColor: '#1C1C1F', borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' },
  sheetCorners: { borderCurve: 'continuous' },
  dragArea: { flexShrink: 0, paddingTop: 28, paddingHorizontal: 12 },
  scroll: { flex: 1, minHeight: 0 },
  content: { flexGrow: 1, paddingTop: 14, paddingBottom: 14, paddingHorizontal: 12, gap: 14 },
  handle: { position: 'absolute', top: 8, left: '50%', marginLeft: -18, width: 36, height: 5, borderRadius: 3, borderCurve: 'continuous', backgroundColor: 'rgba(255,255,255,0.25)' },
  header: { height: 40, flexShrink: 0, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' },
  headingSlot: { flex: 1, height: 40 },
  heading: { position: 'absolute', left: 0.45703125, top: 11.796875, width: 193, height: 18 },
  icon: { width: 20, height: 20 },
  tabs: { flexDirection: 'row', flexShrink: 0, padding: 4, borderRadius: 14, borderCurve: 'continuous', backgroundColor: colors.surface },
  tab: { flex: 1, height: 36, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  selectedTab: { backgroundColor: colors.text },
  tabText: { fontFamily, fontSize: 14, lineHeight: 20, letterSpacing: -0.056, fontWeight: '600', color: 'rgba(255,255,255,0.6)' },
  selectedText: { color: colors.ink },
  quickCard: { flexShrink: 0, paddingHorizontal: 16, paddingBottom: 20, borderRadius: 24, borderCurve: 'continuous', gap: 12, alignItems: 'center', backgroundColor: colors.surface },
  phoneSlot: { width: '100%', height: 200, overflow: 'hidden', alignItems: 'center' },
  phone: { width: 319, height: 200 },
  quickTitle: { fontFamily, fontSize: 18, lineHeight: 24, letterSpacing: -0.072, fontWeight: '600', color: colors.text, textAlign: 'center' },
  muted: { fontFamily, fontSize: 14, lineHeight: 20, letterSpacing: -0.056, color: 'rgba(255,255,255,0.55)', textAlign: 'center' },
  primary: { flexShrink: 0, height: 56, borderRadius: 16, borderCurve: 'continuous', backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily, fontSize: 16, lineHeight: 22, letterSpacing: -0.064, fontWeight: '600', color: colors.ink },
  qrCard: { flexGrow: 1, flexShrink: 0, minHeight: 308, paddingHorizontal: 16, paddingVertical: 20, gap: 14, alignItems: 'center', borderRadius: 24, borderCurve: 'continuous', backgroundColor: colors.surface },
  qrWhite: { width: 204, height: 204, alignItems: 'center', justifyContent: 'center', borderRadius: 20, borderCurve: 'continuous', backgroundColor: '#FFFFFF' },
  qrImage: { width: 176, height: 176 },
  qrLoadingOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  qrRetry: { fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  actions: { flexDirection: 'row', flexShrink: 0, gap: 8 },
  qrAction: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondary: { borderRadius: 16, borderCurve: 'continuous', backgroundColor: colors.selectedTab },
  actionText: { fontFamily, fontSize: 16, lineHeight: 22, letterSpacing: -0.064, fontWeight: '600', color: colors.text },
  manualCard: { flexShrink: 0, paddingHorizontal: 16, paddingVertical: 4, borderRadius: 24, borderCurve: 'continuous', backgroundColor: colors.surface },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  divider: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  fieldCopy: { flex: 1, minWidth: 0, gap: 2 },
  fieldLabel: { fontFamily, fontSize: 13, lineHeight: 19, letterSpacing: -0.052, color: colors.mutedText },
  fieldValue: { fontFamily, fontSize: 16, lineHeight: 22, letterSpacing: -0.064, fontWeight: '600', color: colors.text },
  copyButton: { height: 32, paddingHorizontal: 12, borderRadius: 14, borderCurve: 'continuous', backgroundColor: colors.selectedTab, justifyContent: 'center' },
  copyText: { fontFamily, fontSize: 13, lineHeight: 19, letterSpacing: -0.052, fontWeight: '600', color: colors.text },
  steps: { flexShrink: 0, padding: 16, borderRadius: 24, borderCurve: 'continuous', gap: 8, backgroundColor: colors.surface },
  step: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  stepNumber: { width: 24, height: 24, borderRadius: 12, borderCurve: 'continuous', backgroundColor: colors.tariffAccent, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { fontFamily, fontSize: 12, lineHeight: 18, fontWeight: '700', letterSpacing: -0.048, color: colors.text },
  stepText: { flex: 1, fontFamily, fontSize: 14, lineHeight: 20, letterSpacing: -0.056, color: colors.text },
  spacer: { flexGrow: 1 },
  link: { fontFamily, fontSize: 14, lineHeight: 20, letterSpacing: -0.056, fontWeight: '600', color: '#99A6FF', textAlign: 'center' },
  waiting: { padding: 12, gap: 12, alignItems: 'center', justifyContent: 'center', minHeight: 160 },
  error: { fontFamily, fontSize: 13, lineHeight: 19, color: '#FFB59C', textAlign: 'center' },
  feedback: { fontFamily, fontSize: 13, lineHeight: 19, color: colors.lime, textAlign: 'center' },
  instructionFooter: { flexShrink: 0, paddingTop: 14, paddingHorizontal: 12 },
  instructions: { flexShrink: 0, padding: 16, borderRadius: 24, borderCurve: 'continuous', gap: 12, backgroundColor: colors.surface },
  instructionTitle: { fontFamily, fontSize: 18, lineHeight: 24, fontWeight: '700', color: colors.text },
  instructionText: { fontFamily, fontSize: 14, lineHeight: 22, color: colors.text },
  pressed: { opacity: 0.6 },
});
