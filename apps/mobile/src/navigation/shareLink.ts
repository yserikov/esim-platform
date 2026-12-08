import { Alert, Platform, Share } from 'react-native';
import { shareUrl } from './sharePaths';

export function canShareLink() {
  return Platform.OS !== 'web' || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');
}

export async function shareLink(path: string, summary: string) {
  if (!canShareLink()) return;
  const url = shareUrl(path);
  try {
    if (Platform.OS === 'web') await navigator.share({ text: summary, url });
    else await Share.share(Platform.OS === 'ios' ? { url } : { message: `${summary}\n${url}` });
  } catch (error) {
    if (Platform.OS !== 'web' && !(error instanceof Error && error.name === 'AbortError')) {
      Alert.alert('Не удалось поделиться ссылкой');
    }
  }
}
