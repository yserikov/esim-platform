import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { reportUnauthorized } from '../auth/unauthorized';

export class ApiRequestError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export function getApiBaseUrl(): string {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configuredUrl) return configuredUrl.replace(/\/+$/, '');

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:8000`;
  }

  const developmentHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (developmentHost) return `http://${developmentHost}:8000`;

  throw new Error('Не удалось подключиться к каталогу. Попробуйте позже.');
}

export async function requestApi<T>(path: string, signal: AbortSignal, accessToken?: string, post?: object): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) controller.abort();
  // A cold SDK catalog request includes token issuance; an expired token can add one retry.
  const timeout = setTimeout(abort, 65_000);

  try {
    const response = await fetch(`${getApiBaseUrl()}${path}`, {
      signal: controller.signal,
      method: post ? 'POST' : 'GET',
      body: post ? JSON.stringify(post) : undefined,
      headers: { Accept: 'application/json', ...(post ? { 'Content-Type': 'application/json' } : {}), ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    });
    if (response.status === 401) reportUnauthorized(accessToken);
    const body: unknown = await response.json().catch((error) => {
      if (response.ok) throw error;
      return null;
    });

    if (!response.ok) {
      const error = body as { error?: { message?: unknown; code?: string } } | null;
      throw new ApiRequestError(
        typeof error?.error?.message === 'string'
          ? error.error.message
          : 'Не удалось загрузить направления. Попробуйте ещё раз.',
        response.status, error?.error?.code,
      );
    }

    return body as T;
  } catch (error) {
    if (signal.aborted) throw error;
    if (controller.signal.aborted) {
      throw new Error('Каталог не ответил вовремя. Попробуйте ещё раз.');
    }
    if (error instanceof TypeError || error instanceof SyntaxError) {
      throw new Error('Не удалось загрузить направления. Попробуйте ещё раз.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}
