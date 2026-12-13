import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Image, type ImageSource } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Modal, Platform, type ViewToken } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { SupportMessage, SupportMessageRequest, SupportReadRequest, SupportResponse } from '../../../../packages/shared/contracts/support';
import { AuthApiError, authRequest } from '../api/auth';
import { getApiBaseUrl } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { GlassActionButton } from '../components/GlassActionButton';
import { SubscreenHeader } from '../components/ProfileSubscreen';
import { ServiceButton } from '../components/ServiceState';
import type { RootStackParamList } from '../navigation/stack';
import { useOnline } from '../service/connectivity';
import { colors } from '../theme';
import { StyleSheet } from '../ui/design';
import { ScrollView } from '../ui/ScrollView';
import { Pressable, View } from '../ui/Surface';
import { Text, TextInput } from '../ui/Text';

const path = '/api/support/messages';
const refreshInterval = 4_000;
const imageMaxSide = 2048;
const imageMaxBase64 = Math.ceil(4 * 1024 * 1024 / 3) * 4;
const readVisibility = { itemVisiblePercentThreshold: 40, minimumViewTime: 300 };
const assets = {
  shadow: require('../../assets/support/shadow.svg'),
  bubble: require('../../assets/support/bubble.svg'),
  spark: require('../../assets/support/spark.svg'),
  smallSpark: require('../../assets/support/spark-small.svg'),
  dot: require('../../assets/support/dot.svg'),
  chevron: require('../../assets/profile/chevron.svg'),
  plus: require('../../assets/my-esims/plus.svg'),
  send: require('../../assets/mvp/65127.svg'),
};

const time = (value: string) => new Date(value).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

function messageImageSource(id: string, accessToken: string): ImageSource {
  return {
    uri: getApiBaseUrl() + path + '/' + id + '/image',
    headers: { Authorization: 'Bearer ' + accessToken },
  };
}

export function HelpScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'Help'>) {
  const { accessToken, user, loading } = useAuth();
  const insets = useSafeAreaInsets();
  const [webKeyboardInset, setWebKeyboardInset] = useState(0);
  const [compact, setCompact] = useState(false);
  const horizontal = Math.max(12, insets.left, insets.right);
  const bottomInset = Platform.OS === 'web' ? 34 : insets.bottom;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const updateInset = () => setWebKeyboardInset(viewport.scale === 1
      ? Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))
      : 0);
    updateInset();
    viewport.addEventListener('resize', updateInset);
    viewport.addEventListener('scroll', updateInset);
    return () => {
      viewport.removeEventListener('resize', updateInset);
      viewport.removeEventListener('scroll', updateInset);
    };
  }, []);

  const compactChat = compact && !!user && !!accessToken;
  const topInset = Platform.OS === 'web' && !compactChat ? 48 : insets.top;
  return <KeyboardAvoidingView style={[styles.screen, webKeyboardInset > 0 && { paddingBottom: webKeyboardInset }]}
    behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View testID="screen-support" onLayout={({ nativeEvent }) => setCompact(nativeEvent.layout.height < 360)}
      style={[styles.content, {
        paddingTop: topInset + 8,
        paddingHorizontal: horizontal,
        paddingBottom: (webKeyboardInset > 0 ? 0 : bottomInset) + 8,
      }]}>
      <SubscreenHeader title="Поддержка" onBack={navigation.goBack} />
      {!compactChat && <Pressable onPress={() => navigation.navigate('SupportFaq', route.params)}
        accessibilityRole="button" testID="support-open-faq"
        style={({ pressed }) => [styles.faq, pressed && styles.pressed]}>
        <View style={styles.illustration} accessible={false} aria-hidden>
          <Image source={assets.shadow} style={styles.shadow} accessible={false} />
          <Image source={assets.bubble} style={styles.bubbleIcon} accessible={false} />
          <Text style={styles.questionMark}>?</Text>
          <Image source={assets.spark} style={styles.spark} accessible={false} />
          <Image source={assets.smallSpark} style={styles.smallSpark} accessible={false} />
        </View>
        <Text style={styles.faqTitle}>Частые вопросы</Text>
        <Image source={assets.chevron} style={styles.icon} accessible={false} />
      </Pressable>}
      {user && accessToken ? <SupportChat key={user.id} accessToken={accessToken} compact={compactChat} />
        : loading ? <ActivityIndicator color={colors.text} style={styles.loading} />
        : <ScrollView style={styles.fill} contentContainerStyle={styles.guestBody} showsVerticalScrollIndicator={false}>
          <View style={styles.guest} testID="support-guest">
            <Text style={styles.guestTitle} accessibilityRole="header">Войдите, чтобы написать нам</Text>
            <Text style={styles.guestCopy}>{'Так мы сразу увидим ваши eSIM\nи покупки и ответим быстрее'}</Text>
            <ServiceButton label="Войти по почте" onPress={() => navigation.navigate('EmailSignIn')}
              style={styles.signIn} textStyle={styles.signInText} />
          </View>
        </ScrollView>}
    </View>
  </KeyboardAvoidingView>;
}

function SupportChat({ accessToken, compact }: { accessToken: string; compact: boolean }) {
  const online = useOnline();
  const [startedAt] = useState(() => new Date().toISOString());
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [isNewChat, setIsNewChat] = useState<boolean | null>(null);
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<{ uri: string; base64: string } | null>(null);
  const [openedImage, setOpenedImage] = useState<{ id: string } | { uri: string } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [operatorEnabled, setOperatorEnabled] = useState(false);
  const [actionError, setActionError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const sending = useRef(false);
  const pickingImage = useRef(false);
  const scroll = useRef<FlatList<SupportMessage>>(null);
  const visibleUnread = useRef<string[]>([]);
  const markVisible = useRef<() => void>(() => {});
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken<SupportMessage>[] }) => {
    visibleUnread.current = viewableItems
      .filter(({ item }) => item.sender === 'operator' && !item.read_at)
      .map(({ item }) => item.id);
    markVisible.current();
  }).current;

  useFocusEffect(useCallback(() => {
    if (!online) return;
    let active = true;
    let foreground = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    let pending = false;
    let reading = false;
    let timer: ReturnType<typeof setTimeout>;
    const confirmedReads = new Set<string>();

    async function readVisible() {
      if (!active || !foreground || reading) return;
      const message_ids = visibleUnread.current.filter(id => !confirmedReads.has(id)).slice(0, 100);
      if (!message_ids.length) return;
      reading = true;
      try {
        await authRequest<void>(path + '/read', { message_ids } satisfies SupportReadRequest, accessToken);
        for (const id of message_ids) confirmedReads.add(id);
      } catch {
        // A later poll retries receipts that remain visible.
      } finally {
        reading = false;
      }
    }
    markVisible.current = () => void readVisible();

    async function refresh() {
      if (!active || !foreground || pending) return;
      pending = true;
      try {
        const history = await authRequest<SupportResponse>(path, undefined, accessToken);
        if (!active || !foreground) return;
        setMessages(current => {
          const byId = new Map(current.map(message => [message.id, message]));
          let changed = false;
          for (const message of history.messages) {
            const existing = byId.get(message.id);
            if (!existing || (message.read_at && !existing.read_at)) {
              byId.set(message.id, message);
              changed = true;
            }
          }
          return changed ? [...byId.values()] : current;
        });
        setIsNewChat(current => current ?? history.messages.length === 0);
        setOperatorEnabled(history.operator_connected);
        setLoadError(false);
        void readVisible();
      } catch {
        if (active) setLoadError(true);
      } finally {
        pending = false;
        if (active && foreground) timer = setTimeout(() => void refresh(), refreshInterval);
      }
    }

    const subscription = AppState.addEventListener('change', state => {
      foreground = state === 'active';
      clearTimeout(timer);
      if (foreground) void refresh();
    });
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
      subscription.remove();
      markVisible.current = () => {};
    };
  }, [accessToken, attempt, online]));

  async function pickImage() {
    if (pickingImage.current || sending.current) return;
    pickingImage.current = true;
    setPicking(true);
    setActionError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (result.canceled) return;
      const [asset] = result.assets;
      if (!asset) return;
      const resize = Math.max(asset.width, asset.height) > imageMaxSide
        ? [{ resize: asset.width >= asset.height ? { width: imageMaxSide } : { height: imageMaxSide } }]
        : [];
      const image = await manipulateAsync(asset.uri, resize, { compress: 0.85, format: SaveFormat.JPEG, base64: true });
      if (!image.base64 || image.base64.length > imageMaxBase64) {
        setActionError('Изображение слишком большое. Выберите фото до 4 МБ.');
        return;
      }
      setAttachment({ uri: image.uri, base64: image.base64 });
    } catch {
      setActionError('Не удалось открыть фото. Попробуйте ещё раз.');
    } finally {
      pickingImage.current = false;
      setPicking(false);
    }
  }

  async function send() {
    const text = draft.trim();
    if (sending.current || pickingImage.current || !online || (!attachment && !text)) return;
    setActionError('');
    sending.current = true;
    setBusy(true);
    try {
      const body: SupportMessageRequest = { text, image_base64: attachment?.base64 };
      const message = await authRequest<SupportMessage>(path, body, accessToken);
      setMessages(current => current.some(entry => entry.id === message.id) ? current : [...current, message]);
      setDraft(current => current.trim() === text ? '' : current);
      setAttachment(null);
    } catch (error) {
      setActionError(error instanceof AuthApiError && error.code === 'invalid_support_image'
        ? error.message : 'Не удалось отправить сообщение. Попробуйте ещё раз.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const entries = useMemo(() => [...messages].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)), [messages]);
  const viewerSource = useMemo(() => openedImage && ('id' in openedImage
    ? messageImageSource(openedImage.id, accessToken) : openedImage), [accessToken, openedImage]);
  const cannotSubmit = busy || picking || !online || (!attachment && !draft.trim());

  return <>
    {!compact && <Pressable hitSlop={6} onPress={() => setShowInfo(value => !value)} style={styles.status} accessibilityRole="button"
      accessibilityLabel="О доступности поддержки, 24/7" aria-expanded={showInfo}>
      <Image source={assets.dot} style={styles.dot} accessible={false} />
      <Text style={styles.statusText}>24/7</Text>
    </Pressable>}
    {!compact && showInfo && <Text style={styles.info}>{operatorEnabled
      ? 'Отправлять сообщения можно круглосуточно. Ответ оператора появится в этом чате.'
      : 'Текстовые сообщения сохраняются в аккаунте. Ответы оператора пока недоступны.'}</Text>}
    <FlatList ref={scroll} style={styles.fill} contentContainerStyle={styles.messages} data={entries}
      keyExtractor={item => item.id}
      renderItem={({ item }) => <ChatMessage entry={item} accessToken={accessToken}
        onOpenImage={() => setOpenedImage({ id: item.id })} />}
      onViewableItemsChanged={onViewable} viewabilityConfig={readVisibility}
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false} testID="support-messages"
      ListHeaderComponent={loadError || (isNewChat ?? !entries.length) ? <View style={styles.messageHeader}>
      {loadError && <Pressable accessibilityRole="button"
        onPress={() => { setLoadError(false); setAttempt(value => value + 1); }} style={styles.retry} disabled={!online}>
        <Text style={styles.info}>Не удалось загрузить сообщения. Повторить</Text>
      </Pressable>}
      {(isNewChat ?? !entries.length) && <View style={[styles.message, styles.incoming]} testID="support-greeting">
        <Text style={styles.messageText}>Здравствуйте! Опишите, что случилось. Можно приложить скриншот, так разберёмся быстрее</Text>
        <Text style={styles.timestamp}>{time(startedAt)}</Text>
      </View>}
      </View> : null}
    />
    <View style={styles.bottom}>
      {!!actionError && <Text style={styles.actionError} accessibilityRole="alert">{actionError}</Text>}
      {attachment && <View style={styles.preview} testID="support-photo-preview">
        <Pressable onPress={() => setOpenedImage({ uri: attachment.uri })} accessibilityRole="button"
          accessibilityLabel="Открыть прикрепляемое изображение" hitSlop={4}>
          <Image source={{ uri: attachment.uri }} style={styles.thumbnail} contentFit="cover" accessible={false} />
        </Pressable>
        <Text style={styles.previewText}>Фото прикреплено</Text>
        <Pressable onPress={() => setAttachment(null)} disabled={busy} accessibilityRole="button"
          accessibilityLabel="Удалить вложение" hitSlop={8} style={styles.remove}>
          <Text style={styles.removeText}>×</Text>
        </Pressable>
      </View>}
      <View style={styles.composer}>
        <Pressable onPress={() => void pickImage()} disabled={busy || picking} accessibilityRole="button"
          accessibilityLabel="Прикрепить фото" testID="support-attach"
          style={({ pressed }) => [styles.composerButton, styles.attach, pressed && styles.pressed]}>
          <Image source={assets.plus} style={styles.icon} accessible={false} />
        </Pressable>
        <TextInput value={draft} onChangeText={setDraft} placeholder="Сообщение" maxLength={2000}
          placeholderTextColor="rgba(255,255,255,0.4)" style={styles.input} multiline numberOfLines={1}
          accessibilityLabel="Сообщение" testID="support-input" />
        <Pressable onPress={() => void send()} disabled={cannotSubmit} aria-disabled={cannotSubmit}
          accessibilityLabel={attachment ? 'Отправить фото' : 'Отправить сообщение'}
          accessibilityRole="button" testID="support-send"
          style={({ pressed }) => [styles.composerButton, styles.send, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator size="small" color={colors.text} />
            : <Image source={assets.send} style={styles.sendIcon} accessible={false} />}
        </Pressable>
      </View>
    </View>
    {viewerSource && <SupportImageViewer source={viewerSource} onClose={() => setOpenedImage(null)} />}
  </>;
}

function ChatMessage({ entry, accessToken, onOpenImage }: { entry: SupportMessage; accessToken: string; onOpenImage: () => void }) {
  const incoming = entry.sender === 'operator';
  const source = useMemo(() => entry.image ? messageImageSource(entry.id, accessToken) : null,
    [accessToken, entry.id, entry.image]);
  return <View style={[styles.message, incoming ? styles.incoming : styles.outgoing]}
    testID={incoming ? 'support-operator-message' : 'support-saved-message'}>
    {source && <Pressable onPress={onOpenImage} accessibilityRole="button" accessibilityLabel="Открыть изображение"
      testID="support-open-image" style={({ pressed }) => pressed && styles.pressed}>
      <Image source={source} style={styles.photo} contentFit="contain" cachePolicy="none"
        accessible={false} testID="support-message-image" />
    </Pressable>}
    {entry.text.length > 0 && <Text style={styles.messageText}>{entry.text}</Text>}
    <Text style={styles.timestamp}>{incoming ? 'Поддержка' : entry.read_at ? 'Прочитано' : 'Отправлено'} · {time(entry.created_at)}</Text>
  </View>;
}

function SupportImageViewer({ source, onClose }: { source: ImageSource; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState(false);

  return <Modal visible animationType="fade" onRequestClose={onClose}>
    <View testID="support-image-viewer" accessibilityViewIsModal style={[styles.viewer, {
      paddingTop: insets.top + 8,
      paddingBottom: insets.bottom + 12,
      paddingLeft: insets.left + 12,
      paddingRight: insets.right + 12,
    }]}>
      <GlassActionButton action="close" onPress={onClose} accessibilityLabel="Закрыть изображение"
        style={styles.viewerClose} testID="support-close-image" />
      {failed ? <View style={styles.viewerError}>
        <Text style={styles.info} accessibilityRole="alert">Не удалось загрузить изображение.</Text>
        <ServiceButton label="Повторить" onPress={() => setFailed(false)} />
      </View> : <Image source={source} style={styles.fill} contentFit="contain" cachePolicy="none"
        accessibilityLabel="Изображение из чата" onError={() => setFailed(true)} testID="support-viewer-image" />}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 600, gap: 12 },
  fill: { flex: 1 },
  faq: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 10, paddingRight: 12, minHeight: 52,
    borderRadius: 18, backgroundColor: 'rgba(38,38,41,0.85)', boxShadow: '0px 8px 24px rgba(0,0,0,0.25)' },
  faqTitle: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: '500' },
  illustration: { width: 46, height: 40 },
  shadow: { position: 'absolute', top: 7, left: 10, width: 26, height: 27.4902 },
  bubbleIcon: { position: 'absolute', top: 7, left: 10, width: 24, height: 23.5 },
  questionMark: { position: 'absolute', left: 10, width: 24.5, top: 9.75, textAlign: 'center',
    color: colors.lime, fontSize: 17, lineHeight: 20, fontWeight: '900' },
  spark: { position: 'absolute', left: 36, top: 6, width: 4, height: 4 },
  smallSpark: { position: 'absolute', left: 41, top: 13, width: 2.5, height: 2.5 },
  icon: { width: 20, height: 20, flexShrink: 0 },
  pressed: { opacity: 0.75 },
  loading: { marginTop: 16 },
  guestBody: { flexGrow: 1, justifyContent: 'flex-end' },
  guest: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 20, gap: 8, borderRadius: 24, backgroundColor: colors.surface },
  guestTitle: { color: colors.text, fontSize: 20, lineHeight: 24, fontWeight: '900' },
  guestCopy: { color: 'rgba(255,255,255,0.6)', fontSize: 15, lineHeight: 18 },
  signIn: { marginTop: 16, minHeight: 51 },
  signInText: { lineHeight: 19 },
  status: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8 },
  statusText: { color: colors.mutedText, fontSize: 13, lineHeight: 19 },
  info: { color: colors.mutedText, textAlign: 'center', fontSize: 13, lineHeight: 19 },
  retry: { alignSelf: 'center', padding: 8 },
  messages: { gap: 12, paddingHorizontal: 12 },
  messageHeader: { gap: 12 },
  message: { width: 260, maxWidth: '100%', paddingHorizontal: 14, paddingVertical: 10, gap: 4, borderRadius: 20 },
  incoming: { alignSelf: 'flex-start', borderBottomLeftRadius: 6, backgroundColor: colors.surface },
  outgoing: { alignSelf: 'flex-end', borderBottomRightRadius: 6, backgroundColor: colors.tariffAccent },
  messageText: { color: colors.text, fontSize: 15, lineHeight: 21 },
  timestamp: { color: colors.mutedText, fontSize: 11, lineHeight: 17, textAlign: 'right' },
  photo: { width: '100%', height: 220, borderRadius: 12, backgroundColor: colors.background },
  viewer: { flex: 1, backgroundColor: colors.background, gap: 12 },
  viewerClose: { alignSelf: 'flex-end' },
  viewerError: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  bottom: { gap: 8 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, minHeight: 48, borderRadius: 24, backgroundColor: colors.surface },
  composerButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  attach: { backgroundColor: colors.selectedTab },
  send: { backgroundColor: colors.tariffAccent },
  sendIcon: { width: 18, height: 18 },
  input: { position: 'relative', flex: 1, minWidth: 0, minHeight: 36, maxHeight: 120, paddingVertical: 7,
    color: colors.text, fontSize: 16, lineHeight: 22, textAlignVertical: 'center' },
  preview: { minHeight: 48, padding: 8, gap: 8, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 16 },
  thumbnail: { width: 40, height: 40, borderRadius: 8 },
  previewText: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 19 },
  remove: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: colors.text, fontSize: 24, lineHeight: 28 },
  actionError: { color: '#ff9999', fontSize: 13, lineHeight: 19 },
});
