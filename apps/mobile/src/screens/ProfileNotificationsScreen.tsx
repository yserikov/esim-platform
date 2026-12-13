import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import type { NotificationPreferences } from '../../../../packages/shared/contracts/auth';
import { fetchNotificationPreferences, updateNotificationPreference } from '../api/auth';
import { useAuth } from '../auth/AuthProvider';
import { ProfileSubscreen, profileSubscreenStyles as shared } from '../components/ProfileSubscreen';
import { ServiceButton } from '../components/ServiceState';
import type { RootStackParamList } from '../navigation/stack';
import { useOnline } from '../service/connectivity';
import { colors } from '../theme';
import { StyleSheet } from '../ui/design';
import { Pressable, View } from '../ui/Surface';
import { Text } from '../ui/Text';

const switchOn = require('../../assets/profile-details/switch-on.svg');
const switchOff = require('../../assets/profile-details/switch-off.svg');
const defaults: NotificationPreferences = { essential: true, marketing: false };
const options = [
  { id: 'essential', title: 'Основные уведомления', detail: 'Статус eSIM, остаток трафика, покупки и чеки' },
  { id: 'marketing', title: 'Рекламные уведомления', detail: 'Скидки, акции и новые страны' },
] as const;

export function ProfileNotificationsScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'ProfileNotifications'>) {
  const { accessToken, loading } = useAuth();

  return <ProfileSubscreen title="Уведомления" onBack={navigation.goBack} testID="screen-profile-notifications">
    {accessToken ? <NotificationSettings key={accessToken} accessToken={accessToken} />
      : loading ? <ActivityIndicator color={colors.text} />
      : <ServiceButton label="Войти по почте" onPress={() => navigation.navigate('EmailSignIn')} />}
  </ProfileSubscreen>;
}

function NotificationSettings({ accessToken }: { accessToken: string }) {
  const online = useOnline();
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!online) return;
    let active = true;
    fetchNotificationPreferences(accessToken).then(result => {
      if (active) {
        setPreferences(result);
        setLoadError(false);
      }
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [accessToken, attempt, online]);

  async function toggle(category: keyof NotificationPreferences) {
    if (!preferences || !online || saving) return;
    setSaving(true);
    setSaveError(false);
    try {
      setPreferences(await updateNotificationPreference(accessToken, { category, enabled: !preferences[category] }));
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <View style={shared.list}>
      {options.map(({ id, title, detail }, index) => {
        const enabled = (preferences ?? defaults)[id];
        const disabled = !preferences || !online || saving;
        return <Pressable key={id} accessibilityRole="switch" accessibilityLabel={title} accessibilityHint={detail}
          aria-checked={enabled} aria-disabled={disabled} disabled={disabled}
          testID={`notification-${id}`} onPress={() => void toggle(id)}
          style={({ pressed }) => [shared.row, index === 0 && shared.divider, pressed && shared.pressed]}>
          <View style={styles.copy}>
            <Text style={shared.body}>{title}</Text>
            <Text style={shared.caption}>{detail}</Text>
          </View>
          <Image source={enabled ? switchOn : switchOff} style={styles.switch} contentFit="contain" accessible={false} />
        </Pressable>;
      })}
    </View>
    <Text style={shared.caption}>Основные уведомления лучше не выключать: без них не узнаете, что трафик заканчивается</Text>
    {!online && <Text style={shared.caption} accessibilityLiveRegion="polite">Подключитесь к интернету, чтобы изменить настройки.</Text>}
    {online && loadError && <>
      <Text style={shared.caption} accessibilityRole="alert">Не удалось загрузить настройки уведомлений.</Text>
      <ServiceButton label="Повторить" onPress={() => { setLoadError(false); setAttempt(value => value + 1); }} />
    </>}
    {online && saveError && <Text style={shared.caption} accessibilityRole="alert">Не удалось сохранить настройку. Попробуйте ещё раз.</Text>}
  </>;
}

const styles = StyleSheet.create({
  copy: { flex: 1, minWidth: 0, gap: 2 },
  switch: { width: 51, height: 31 },
});
