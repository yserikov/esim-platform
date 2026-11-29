import { colors } from '../theme';
import { fonts, StyleSheet } from '../ui/design';
import { View } from '../ui/Surface';
import { Text } from '../ui/Text';

export function TariffHeroHeading({ title, subtitle, subtitleTestID }: { title: string; subtitle: string; subtitleTestID?: string }) {
  return <View style={styles.heading}>
    <Text style={styles.title} accessibilityRole="header">{title}</Text>
    <Text style={styles.subtitle} testID={subtitleTestID}>{subtitle}</Text>
  </View>;
}

const styles = StyleSheet.create({
  heading: { alignItems: 'center', gap: 6, paddingHorizontal: 12 },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 36, fontWeight: '900', letterSpacing: -0.56, color: colors.text, textAlign: 'center' },
  subtitle: { fontFamily: fonts.text, fontSize: 14, lineHeight: 20, letterSpacing: -0.056, color: 'rgba(255,255,255,0.55)', textAlign: 'center' },
});
