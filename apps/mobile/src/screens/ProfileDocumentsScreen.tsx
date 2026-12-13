import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Image } from 'expo-image';

import { ProfileSubscreen, profileSubscreenStyles as shared } from '../components/ProfileSubscreen';
import type { RootStackParamList } from '../navigation/stack';
import { StyleSheet } from '../ui/design';
import { Pressable, View } from '../ui/Surface';
import { Text } from '../ui/Text';

const documents = {
  terms: 'Пользовательское соглашение',
  privacy: 'Политика конфиденциальности',
  offer: 'Публичная оферта',
  refunds: 'Правила возврата',
  consent: 'Согласие на обработку данных',
} as const;

export type ProfileDocumentId = keyof typeof documents;

const entries = Object.entries(documents) as [ProfileDocumentId, string][];
const chevron = require('../../assets/profile-details/chevron.svg');

const privacySections = [
  {
    title: '1. Общие положения',
    text: 'Политика описывает, какие данные собирает приложение «Гигнали!», зачем они нужны и как мы их защищаем. Пользуясь приложением, вы соглашаетесь с этой политикой',
  },
  {
    title: '2. Какие данные мы собираем',
    text: 'Адрес почты для входа, историю покупок eSIM, сведения об устройстве, нужные для установки eSIM, и обращения в поддержку',
  },
  {
    title: '3. Зачем нам эти данные',
    text: 'Чтобы выпускать и продлевать eSIM, присылать чеки и важные уведомления, отвечать в поддержке и улучшать приложение',
  },
];

export function ProfileDocumentsScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'ProfileDocuments'>) {
  return <ProfileSubscreen title="Документы" onBack={navigation.goBack} testID="screen-profile-documents">
    <View style={shared.list}>
      {entries.map(([id, title], index) => <Pressable key={id} accessibilityRole="button"
        testID={`document-${id}`} onPress={() => navigation.navigate('ProfileDocument', { id })}
        style={({ pressed }) => [shared.row, index < entries.length - 1 && shared.divider, pressed && shared.pressed]}>
        <Text style={[shared.body, styles.label]}>{title}</Text>
        <Image source={chevron} style={styles.chevron} contentFit="contain" accessible={false} />
      </Pressable>)}
    </View>
  </ProfileSubscreen>;
}

export function ProfileDocumentScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'ProfileDocument'>) {
  const id = route.params?.id;
  const title = id && Object.prototype.hasOwnProperty.call(documents, id) ? documents[id] : 'Документ';

  return <ProfileSubscreen title="Документ" onBack={navigation.goBack} testID="screen-profile-document">
    <View style={shared.heading}>
      <Text style={shared.title} accessibilityRole="header">{title}</Text>
      {id === 'privacy' && <Text style={shared.caption}>Редакция от 1 ноября 2026</Text>}
    </View>
    {id === 'privacy' ? <View style={styles.sections}>
      {privacySections.map(section => <View key={section.title} style={styles.section}>
        <Text style={[shared.body, styles.sectionTitle]} accessibilityRole="header">{section.title}</Text>
        <Text style={[shared.body, styles.sectionText]}>{section.text}</Text>
      </View>)}
    </View> : <View style={shared.heading}>
      <Text style={[shared.body, styles.sectionText]}>Документ пока не опубликован.</Text>
    </View>}
  </ProfileSubscreen>;
}

const styles = StyleSheet.create({
  label: { flex: 1, minWidth: 0 },
  chevron: { width: 24, height: 24 },
  sections: { paddingHorizontal: 8, gap: 20 },
  section: { gap: 8 },
  sectionTitle: { fontWeight: '600' },
  sectionText: { color: 'rgba(255,255,255,0.7)' },
});
