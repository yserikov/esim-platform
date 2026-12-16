import { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { modalDragStyle, useModalSwipe } from '../hooks/useModalSwipe';
import { colors } from '../theme';
import { StyleSheet } from '../ui/design';
import { ScrollView } from '../ui/ScrollView';
import { AnimatedView, Pressable, View } from '../ui/Surface';
import { Text, TextInput } from '../ui/Text';

export function FriendCodeSheet({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const close = () => { Keyboard.dismiss(); onClose(); };
  const swipe = useModalSwipe(close, { waitForShow: true });
  const apply = () => {
    if (!code.trim()) return;
    Keyboard.dismiss();
    setUnavailable(true);
  };
  return <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onShow={swipe.onShow} onRequestClose={close}>
    <View style={s.overlay}>
      <AnimatedView pointerEvents="none" style={[StyleSheet.absoluteFill, s.backdrop, swipe.backdropStyle]} />
      <Pressable onPress={close} style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Закрыть ввод кода" />
      <KeyboardAvoidingView style={s.bottom} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} pointerEvents="box-none">
        <AnimatedView onLayout={swipe.onLayout} style={[s.sheet, swipe.panelStyle, { marginTop: insets.top }]}
          accessibilityViewIsModal testID="friend-code-sheet">
          <View {...swipe.panHandlers} style={[s.header, modalDragStyle]}>
            <View style={s.handle} />
            <Text style={s.title} accessibilityRole="header">Код друга</Text>
            <Text style={s.description}>Скидка 10% на первую eSIM — вам. 200 бонусов — другу, когда вы потратите у нас 500 ₽</Text>
          </View>
          <ScrollView {...swipe.scrollProps} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
            contentContainerStyle={[s.form, { paddingBottom: Math.max(34, insets.bottom) }]}>
            <View style={s.field}>
              <TextInput value={code} onChangeText={value => { setCode(value.toUpperCase()); setUnavailable(false); }}
                style={s.input} placeholder="Введите код друга" placeholderTextColor={colors.mutedText}
                selectionColor={colors.tariffAccent} accessibilityLabel="Код друга" testID="friend-code-input"
                maxLength={64} autoCapitalize="characters" autoCorrect={false} returnKeyType="done" onSubmitEditing={apply} />
            </View>
            <Text style={s.hint}>Код вводится один раз и только до первой покупки</Text>
            {unavailable && <Text style={s.notice} accessibilityRole="alert">Применение кодов друга пока недоступно.</Text>}
            <Pressable onPress={apply} disabled={!code.trim()} accessibilityRole="button" testID="friend-code-apply"
              style={[s.button, !code.trim() && s.disabled]}>
              <Text style={s.buttonText}>Применить</Text>
            </Pressable>
          </ScrollView>
        </AnimatedView>
      </KeyboardAvoidingView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  overlay: { flex: 1 },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.6)' },
  bottom: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 600, flexShrink: 1, backgroundColor: '#1C1C1F', borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  header: { paddingTop: 10, paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  handle: { width: 36, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.3)', alignSelf: 'center', marginBottom: 14 },
  title: { fontSize: 24, lineHeight: 29, fontWeight: '900', color: colors.text },
  description: { fontSize: 15, lineHeight: 18, color: 'rgba(255,255,255,0.6)' },
  form: { paddingTop: 16, paddingHorizontal: 16, gap: 16 },
  field: { height: 56, borderRadius: 16, backgroundColor: colors.surface, paddingHorizontal: 16, justifyContent: 'center' },
  input: { position: 'relative', height: 28, padding: 0, borderWidth: 0, outlineWidth: 0, fontSize: 17, fontWeight: '600', color: colors.text },
  hint: { fontSize: 13, lineHeight: 16, color: colors.mutedText },
  notice: { fontSize: 13, lineHeight: 16, color: '#FFB59C' },
  button: { minHeight: 52, borderRadius: 16, backgroundColor: colors.tariffAccent, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
  buttonText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
});
