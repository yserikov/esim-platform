import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import { useState } from 'react';

import { ProfileSubscreen, profileSubscreenStyles as shared } from '../components/ProfileSubscreen';
import type { RootStackParamList } from '../navigation/stack';
import { colors } from '../theme';
import { StyleSheet } from '../ui/design';
import { Pressable, View } from '../ui/Surface';
import { Text } from '../ui/Text';

const arrow = require('../../assets/profile-details/chevron.svg');

const questions = [
  {
    id: 'connection',
    title: 'Нет интернета после прилёта',
    answer: 'Проверьте, что eSIM включена в настройках, а для неё включён «Роуминг данных». Если не помогло, перезагрузите телефон. Не заработало — напишите нам, разберёмся',
  },
  {
    id: 'installation',
    title: 'Когда устанавливать eSIM?',
    answer: 'Установите eSIM до поездки, когда есть стабильный Wi‑Fi. Проверьте условия активации вашего тарифа. По прилёте выберите туристическую eSIM для мобильных данных.',
  },
  {
    id: 'compatibility',
    title: 'Какие телефоны поддерживают eSIM?',
    answer: 'Поддержка eSIM зависит от модели и региона продажи. Проверьте характеристики вашей модели или найдите пункт «Добавить eSIM» в настройках SIM-карт.',
  },
  {
    id: 'hotspot',
    title: 'Можно ли раздавать интернет?',
    answer: 'Раздача зависит от тарифа и настроек телефона. Если тариф поддерживает раздачу, выберите туристическую eSIM для мобильных данных и включите режим модема или точку доступа.',
  },
  {
    id: 'number',
    title: 'Сохранится ли мой обычный номер?',
    answer: 'Да. Оставьте основную SIM включённой для звонков и СМС, а туристическую eSIM выберите для мобильных данных.',
  },
  {
    id: 'top-up',
    title: 'Как докупить трафик?',
    answer: 'Откройте «Мои eSIM», выберите нужную eSIM и нажмите «Докупить», если кнопка доступна. Затем выберите пакет.',
  },
  {
    id: 'refund',
    title: 'Как вернуть деньги?',
    answer: 'Откройте заказ в «Мои eSIM» и сохраните его номер. Условия возврата зависят от состояния пакета. Автоматический возврат сейчас недоступен.',
  },
] as const;

type QuestionId = typeof questions[number]['id'];

export function SupportFaqScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'SupportFaq'>) {
  const [expanded, setExpanded] = useState<QuestionId | null>(route.params?.installation ? 'installation' : null);

  return <ProfileSubscreen title="Частые вопросы" onBack={navigation.goBack} testID="screen-support-faq">
    <View style={styles.list}>
      {questions.map(({ id, title, answer }) => {
        const open = expanded === id;
        return <View key={id} style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityLabel={title}
            aria-expanded={open} testID={`support-faq-${id}`}
            onPress={() => setExpanded(current => current === id ? null : id)}
            style={({ pressed }) => [styles.row, pressed && shared.pressed]}>
            <Text style={[shared.body, styles.question]}>{title}</Text>
            <Image source={arrow} style={[styles.arrow, open ? styles.arrowUp : styles.arrowDown]} accessible={false} />
          </Pressable>
          {open && <Text style={styles.answer}>{answer}</Text>}
        </View>;
      })}
    </View>
  </ProfileSubscreen>;
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  card: { backgroundColor: colors.surface, borderRadius: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, padding: 16 },
  question: { flex: 1, minWidth: 0, fontWeight: '500' },
  arrow: { width: 24, height: 24, flexShrink: 0 },
  arrowUp: { transform: [{ rotate: '-90deg' }] },
  arrowDown: { transform: [{ rotate: '90deg' }] },
  answer: { color: 'rgba(255,255,255,0.6)', fontSize: 14, lineHeight: 20, marginTop: -8, paddingHorizontal: 16, paddingBottom: 16 },
});
