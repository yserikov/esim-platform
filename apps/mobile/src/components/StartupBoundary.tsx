import { Component, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

// Keep this screen independent of app providers and native UI extensions so it
// also renders when importing the main application fails.
export function StartupScreen({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  if (!error) {
    return <View style={[styles.screen, styles.loading]} testID="startup-screen">
      <Image source={require('../../assets/app-icon.png')} style={styles.logo}
        resizeMode="contain" accessible accessibilityLabel="Гигнали! Запуск приложения" testID="startup-logo" />
    </View>;
  }

  return <View style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Не удалось запустить приложение</Text>
      <Text selectable style={styles.message}>{error}</Text>
      {onRetry && <Pressable accessibilityRole="button" onPress={onRetry} style={styles.button}>
        <Text style={styles.buttonText}>Повторить запуск</Text>
      </Pressable>}
    </ScrollView>
  </View>;
}

function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.trim() || 'Неизвестная ошибка запуска. Повторите запуск приложения.';
}

export function createStartupRoot(load: () => ComponentType): ComponentType {
  try {
    const App = load();
    return function Root() {
      return <StartupBoundary application={App} />;
    };
  } catch (error) {
    // Metro caches failed imports; retrying the same module cannot recover.
    const message = errorMessage(error);
    return function FailedStartup() {
      return <StartupScreen error={message} />;
    };
  }
}

export class StartupBoundary extends Component<{ application: ComponentType }, { error: string | null; attempt: number }> {
  state = { error: null as string | null, attempt: 0 };

  static getDerivedStateFromError(error: unknown) {
    return { error: errorMessage(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application startup failed', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.error) return <StartupScreen error={this.state.error}
      onRetry={() => this.setState(previous => ({ error: null, attempt: previous.attempt + 1 }))} />;
    const Application = this.props.application;
    return <Application key={this.state.attempt} />;
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#141416' },
  loading: { alignItems: 'center', justifyContent: 'center' },
  logo: { width: 144, height: 144, borderRadius: 32, overflow: 'hidden' },
  content: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 64, gap: 24 },
  title: { color: '#ffffff', fontSize: 24, fontWeight: '700', textAlign: 'center' },
  message: { color: '#c4c4c7', fontSize: 15, lineHeight: 22, textAlign: 'center' },
  button: { minHeight: 48, borderRadius: 16, paddingHorizontal: 24, paddingVertical: 14, backgroundColor: '#4d5cff' },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
});
