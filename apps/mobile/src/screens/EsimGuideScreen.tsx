import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Platform } from 'react-native';

import { ProfileSubscreen, profileSubscreenStyles as shared } from '../components/ProfileSubscreen';
import { ServiceButton } from '../components/ServiceState';
import type { RootStackParamList } from '../navigation/stack';
import { colors } from '../theme';
import { StyleSheet } from '../ui/design';
import { Pressable, View } from '../ui/Surface';
import { Text } from '../ui/Text';

const devices = ['iPhone', 'Android'] as const;
type Device = typeof devices[number];

const purchase = 'Купите eSIM в приложении, лучше заранее, ещё дома';
const connect = 'По прилёте включите эту eSIM для данных и «Роуминг данных»';
const ready = 'Интернет появится через пару минут, обычный номер останется для звонков и СМС';

const instructions: Record<Device, readonly string[]> = {
  iPhone: [
    'Проверьте, что телефон поддерживает eSIM: Настройки → Основные → Об этом устройстве',
    purchase,
    'Откройте «Мои eSIM» → «Установить»: в один тап, по QR-коду или вручную',
    connect,
    ready,
  ],
  Android: [
    'Проверьте, что в настройках SIM-карт есть пункт «Добавить eSIM». Его название зависит от модели телефона',
    purchase,
    'Откройте «Мои eSIM» → «Установить». В настройках SIM-карт добавьте eSIM по QR-коду или введите данные вручную',
    connect,
    ready,
  ],
};

export function EsimGuideScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'EsimGuide'>) {
  const [device, setDevice] = useState<Device>(Platform.OS === 'android' ? 'Android' : 'iPhone');

  return <ProfileSubscreen title="Инструкция" onBack={navigation.goBack} testID="screen-esim-guide">
    <View style={shared.heading}>
      <Text style={shared.title} accessibilityRole="header">Как поставить eSIM</Text>
      <Text style={[shared.body, styles.muted]}>Займёт пару минут. Ставьте дома по Wi‑Fi, а включайте по прилёте</Text>
    </View>
    <View style={styles.tabs} accessibilityRole="tablist">
      {devices.map(name => <Pressable key={name} onPress={() => setDevice(name)}
        accessibilityRole="tab" aria-selected={device === name}
        style={[styles.tab, device === name && styles.selectedTab]}>
        <Text style={[styles.tabText, device === name && styles.selectedTabText]}>{name}</Text>
      </Pressable>)}
    </View>
    <View style={[styles.card, styles.steps]}>
      {instructions[device].map((step, index) => <View key={index} style={styles.step}>
        <View style={styles.number}>
          <Text style={styles.numberText}>{index + 1}</Text>
        </View>
        <Text style={styles.stepText}>{step}</Text>
      </View>)}
    </View>
    <View style={[styles.card, styles.support]}>
      <Text style={[shared.body, styles.supportTitle]} accessibilityRole="header">Не появился интернет?</Text>
      <Text style={[shared.caption, styles.muted]}>
        Перезагрузите телефон и проверьте «Роуминг данных». Не помогло — напишите нам, ответим 24/7
      </Text>
      <Pressable onPress={() => navigation.navigate('Help')} accessibilityRole="button"
        style={styles.supportLink} hitSlop={8}>
        <Text style={[shared.caption, styles.link]}>Написать в поддержку</Text>
      </Pressable>
    </View>
    <ServiceButton label="Открыть «Мои eSIM»" onPress={() => navigation.popTo('Main', { screen: 'MyEsims' })}
      style={styles.cta} textStyle={shared.body} />
  </ProfileSubscreen>;
}

const styles = StyleSheet.create({
  muted: { color: 'rgba(255,255,255,0.55)' },
  tabs: { backgroundColor: colors.surface, borderRadius: 14, padding: 4, flexDirection: 'row' },
  tab: { flex: 1, minHeight: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  selectedTab: { backgroundColor: colors.text },
  tabText: { color: 'rgba(255,255,255,0.6)', fontSize: 14, lineHeight: 20, fontWeight: '600' },
  selectedTabText: { color: '#121214' },
  card: { backgroundColor: colors.surface, borderRadius: 24, padding: 16 },
  steps: { gap: 16 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  number: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.tariffAccent, alignItems: 'center', justifyContent: 'center' },
  numberText: { color: colors.text, fontSize: 12, lineHeight: 18, fontWeight: '700' },
  stepText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 20 },
  support: { gap: 6 },
  supportTitle: { fontWeight: '600' },
  supportLink: { alignSelf: 'flex-start' },
  link: { color: colors.accent, fontWeight: '500' },
  cta: { minHeight: 56, marginTop: 8 },
});
