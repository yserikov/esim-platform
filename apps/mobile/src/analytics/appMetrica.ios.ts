import { isRunningInExpoGo } from 'expo';

let started = false;

export function startAppMetrica() {
  const apiKey = process.env.EXPO_PUBLIC_APPMETRICA_IOS_API_KEY?.trim();
  if (started || !apiKey || isRunningInExpoGo()) return;

  try {
    // Loading the SDK requires the native module to be present in the iOS build.
    const { default: AppMetrica } = require('@appmetrica/react-native-analytics') as typeof import('@appmetrica/react-native-analytics');
    AppMetrica.activate({
      apiKey,
      activationAsSessionStart: true,
      sessionsAutoTracking: true,
      locationTracking: false,
      advIdentifiersTracking: false,
      appOpenTrackingEnabled: false,
      crashReporting: false,
      revenueAutoTrackingEnabled: false,
    });
    started = true;
  } catch {
    if (__DEV__) console.warn('Не удалось запустить AppMetrica в этой iOS-сборке.');
  }
}
