import { GlassActionButton } from '../components/GlassActionButton';
import { AccountDeletionSheet } from '../components/AccountDeletionSheet';
import { useRef, useState } from 'react';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, manipulateAsync, SaveFormat, type ImageManipulatorContext, type ImageRef } from 'expo-image-manipulator';
import { Keyboard, KeyboardAvoidingView, Platform } from 'react-native';
import { ScrollView } from '../ui/ScrollView';
import { Pressable, View } from '../ui/Surface';
import { fonts, StyleSheet } from '../ui/design';
import { Text, TextInput } from '../ui/Text';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthProvider';
import { useOnline } from '../service/connectivity';
import type { RootStackParamList } from '../navigation/stack';
import { colors } from '../theme';

const avatarSize = 320;
const avatarEncoding = { compress: 0.65, format: SaveFormat.JPEG, base64: true };

async function prepareIosAvatar(uri: string) {
  const source = await Image.loadAsync({ uri }, { maxWidth: 1280, maxHeight: 1280 });
  let context: ImageManipulatorContext | undefined;
  let rendered: ImageRef | undefined;
  try {
    const width = Math.round(source.width * source.scale);
    const height = Math.round(source.height * source.scale);
    const side = Math.min(width, height);
    if (side < 1) throw new Error('Не удалось определить размер фотографии');
    context = ImageManipulator.manipulate(source);
    if (width !== height) context.crop({
      originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side,
    });
    if (side > avatarSize) context.resize({ width: avatarSize });
    rendered = await context.renderAsync();
    return await rendered.saveAsync(avatarEncoding);
  } finally {
    rendered?.release();
    context?.release();
    source.release();
  }
}

export function ProfileEditScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'ProfileEdit'>) {
  const auth = useAuth();
  const online = useOnline();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(auth.user?.display_name || auth.user?.email.split('@')[0] || '');
  const [avatar, setAvatar] = useState(auth.user?.avatar ?? null);
  const [action, setAction] = useState<'save' | 'sign-out' | 'delete' | null>(null);
  const busy = action !== null;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleting = useRef(false);
  const [choosing, setChoosing] = useState(false);
  const choosingPhoto = useRef(false);
  const [error, setError] = useState('');
  const choosePhoto = async () => {
    if (busy || choosingPhoto.current) return;
    choosingPhoto.current = true;
    setChoosing(true);
    setError('');
    try {
      const ios = Platform.OS === 'ios';
      const result = await ImagePicker.launchImageLibraryAsync(ios ? {
        mediaTypes: ['images'], allowsEditing: false, quality: 1,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
      } : { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      if (result.canceled) return;
      const { uri } = result.assets[0];
      const resized = ios ? await prepareIosAvatar(uri) : await manipulateAsync(uri, [{ resize: { width: avatarSize } }], avatarEncoding);
      if (!resized.base64 || resized.base64.length > 266000) throw new Error('Выберите фотографию меньшего размера');
      setAvatar('data:image/jpeg;base64,' + resized.base64);
    } catch { setError('Не удалось выбрать фотографию. Попробуйте другую.'); }
    finally { choosingPhoto.current = false; setChoosing(false); }
  };
  const save = async () => {
    if (busy || choosingPhoto.current || !name.trim()) return;
    setAction('save'); setError('');
    try { await auth.saveProfile(name.trim(), avatar); navigation.goBack(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось сохранить профиль'); }
    finally { setAction(null); }
  };
  const signOut = async () => {
    if (busy || choosingPhoto.current) return;
    setAction('sign-out');
    setError('');
    try { await auth.signOut(); navigation.goBack(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось выйти из аккаунта'); }
    finally { setAction(null); }
  };
  const deleteAccount = async () => {
    if (!online || busy || choosingPhoto.current || deleting.current) return;
    deleting.current = true;
    setAction('delete');
    setError('');
    try {
      await auth.deleteAccount();
      setConfirmDelete(false);
      if (navigation.isFocused()) navigation.goBack();
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось удалить аккаунт'); }
    finally { deleting.current = false; setAction(null); }
  };
  return <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingTop: (Platform.OS === 'web' ? 48 : insets.top) + 8 }]}>
      <View style={s.nav} testID="profile-edit-navbar">
        <View style={s.navSide}>
          <GlassActionButton action="back" onPress={() => navigation.goBack()} />
        </View>
        <Text style={s.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>Профиль</Text>
        <View style={s.navSide}>
          <Pressable disabled={!online || busy || choosing || !name.trim()} onPress={save} accessibilityRole="button" style={s.save}>
            <Text style={s.saveText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
              {action === 'save' ? 'Сохраняем…' : 'Сохранить'}
            </Text>
          </Pressable>
        </View>
      </View>
      <Pressable onPress={choosePhoto} disabled={busy || choosing} accessibilityRole="button" accessibilityLabel="Выбрать фото"
        accessibilityState={{ busy: choosing }} style={[s.avatar, !avatar && s.emptyAvatar]}>
        {avatar ? <Image source={{ uri: avatar }} style={s.avatarImage} accessible={false} /> : <>
          <View style={s.avatarPlaceholder}>
            <Image source={require('../../assets/profile-edit/avatar.svg')} style={s.avatarIcon} accessible={false} />
          </View>
          <View style={s.avatarBadgeBorder}>
            <View style={s.avatarBadge}>
              <Image source={require('../../assets/profile-edit/avatar-pencil.svg')} style={s.avatarPencil} accessible={false} />
            </View>
          </View>
        </>}
      </Pressable>
      {choosing ? <Text style={[s.link, s.center]} accessibilityLiveRegion="polite">Готовим фото…</Text> : avatar && (
        <Pressable onPress={choosePhoto} disabled={busy} accessibilityRole="button">
          <Text style={[s.link, s.center]}>Изменить фото</Text>
        </Pressable>
      )}
      <Text style={s.label}>Имя</Text><TextInput testID="profile-name-input" accessibilityLabel="Имя" value={name} onChangeText={setName} maxLength={80} editable={!busy} style={s.input} selectionColor={colors.accent} />
      <Text style={s.label}>Почта</Text><View style={s.email}><Text style={s.emailText}>{auth.user?.email}</Text><Image source={require('../../assets/mvp/3efc7.svg')} style={s.icon} /></View><Text style={s.hint}>Почта — вход в аккаунт, изменить её нельзя</Text>
      {!!error && !confirmDelete && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <Pressable onPress={() => void signOut()} disabled={busy || choosing} accessibilityRole="button"
        testID="profile-sign-out" style={s.signOut}>
        <Text style={s.signOutText}>{action === 'sign-out' ? 'Выходим…' : 'Выйти из аккаунта'}</Text>
      </Pressable>
      <Pressable onPress={() => { Keyboard.dismiss(); setError(''); setConfirmDelete(true); }} disabled={!online || busy || choosing}
        accessibilityRole="button" accessibilityState={{ busy: action === 'delete' }}
        testID="profile-delete-account" style={s.deleteButton}>
        <Text style={s.deleteText}>{action === 'delete' ? 'Удаляем…' : 'Удалить аккаунт'}</Text>
      </Pressable>
    </ScrollView>
    {confirmDelete && <AccountDeletionSheet accessToken={auth.accessToken} busy={action === 'delete'} online={online}
      error={error} onConfirm={() => void deleteAccount()} onClose={() => {
        if (deleting.current) return;
        setError('');
        setConfirmDelete(false);
      }} />}
  </KeyboardAvoidingView>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { width: '100%', padding: 12, paddingBottom: 40 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 28, paddingHorizontal: 12 },
  navSide: { width: 90, maxWidth: '28%', flexShrink: 0 },
  icon: { width: 20, height: 20 },
  title: { flex: 1, minWidth: 0, fontFamily: fonts.display, fontSize: 20, lineHeight: 25, fontWeight: '900', letterSpacing: -0.4, color: colors.text, textAlign: 'center' },
  save: { minHeight: 40, justifyContent: 'center' },
  saveText: { fontFamily: fonts.display, fontSize: 16, lineHeight: 25, fontWeight: '900', letterSpacing: -0.32, color: colors.accent, textAlign: 'right' },
  signOut: { marginTop: 24, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.surface },
  signOutText: { fontFamily: fonts.text, fontSize: 16, lineHeight: 22, color: colors.mutedText },
  deleteButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontFamily: fonts.text, fontSize: 14, lineHeight: 20, fontWeight: '700', color: '#FF6262' },
  link: { color: colors.accent, fontSize: 16, fontWeight: '700' }, center: { textAlign: 'center', marginBottom: 16 },
  avatar: { alignSelf: 'center', width: 96, height: 96, marginBottom: 16 },
  emptyAvatar: { marginBottom: 4 },
  avatarImage: { width: 96, height: 96, borderRadius: 48 },
  avatarPlaceholder: { width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  avatarIcon: { width: 39.1, height: 39.6503 },
  avatarBadgeBorder: { position: 'absolute', top: 63, left: 63, padding: 3, borderRadius: 19, backgroundColor: colors.background },
  avatarBadge: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.tariffAccent, alignItems: 'center', justifyContent: 'center' },
  avatarPencil: { width: 18, height: 18 },
  label: { color: colors.mutedText, fontSize: 14, fontWeight: '600', marginTop: 20, marginBottom: 12 }, input: { height: 56, borderRadius: 16, borderCurve: 'continuous', borderWidth: 2, borderColor: colors.tariffAccent, backgroundColor: colors.surface, color: colors.text, fontSize: 18, paddingHorizontal: 16 }, email: { height: 56, borderRadius: 16, borderCurve: 'continuous', backgroundColor: colors.surface, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, emailText: { color: colors.mutedText, fontSize: 18 }, hint: { color: colors.mutedText, fontSize: 13, marginTop: 12 }, error: { color: '#ff9999', marginTop: 16 },
});
