import type { PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassActionButton } from './GlassActionButton';
import { colors } from '../theme';
import { StyleSheet } from '../ui/design';
import { ScrollView } from '../ui/ScrollView';
import { View } from '../ui/Surface';
import { Text } from '../ui/Text';

export function SubscreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return <View style={styles.nav}>
    <GlassActionButton action="back" onPress={onBack} />
    <Text style={styles.navTitle} accessibilityRole="header">{title}</Text>
    <View style={styles.spacer} />
  </View>;
}

export function ProfileSubscreen({ title, onBack, testID, children }: PropsWithChildren<{
  title: string;
  onBack: () => void;
  testID: string;
}>) {
  const insets = useSafeAreaInsets();
  return <View style={styles.screen} testID={testID}>
    <ScrollView contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.content, {
        paddingTop: (Platform.OS === 'web' ? 48 : insets.top) + 8,
        paddingLeft: Math.max(12, insets.left),
        paddingRight: Math.max(12, insets.right),
        paddingBottom: (Platform.OS === 'web' ? 34 : insets.bottom) + 12,
      }]}>
      <SubscreenHeader title={title} onBack={onBack} />
      {children}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 20 },
  nav: { paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  navTitle: { flex: 1, textAlign: 'center', color: colors.text, fontSize: 20, lineHeight: 25, fontWeight: '900' },
  spacer: { width: 40 },
});

export const profileSubscreenStyles = StyleSheet.create({
  heading: { paddingHorizontal: 8, gap: 8 },
  title: { color: colors.text, fontSize: 28, lineHeight: 34, fontWeight: '900' },
  list: { backgroundColor: colors.surface, borderRadius: 24, overflow: 'hidden', paddingVertical: 4 },
  row: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  divider: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  body: { color: colors.text, fontSize: 16, lineHeight: 22 },
  caption: { color: 'rgba(255,255,255,0.45)', fontSize: 14, lineHeight: 20 },
  pressed: { opacity: 0.75 },
});
