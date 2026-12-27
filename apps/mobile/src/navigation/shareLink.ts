import { Alert, Platform, Share } from 'react-native';
import type { CatalogTariff } from '../../../../packages/shared/contracts/catalog';
import { formatDataAmount, formatDuration, formatTariffPrice } from '../tariffs/tariffs';
import { shareUrl } from './sharePaths';

export function canShareLink() {
  return Platform.OS !== 'web' || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');
}

export async function shareLink(path: string, title: string, details?: string) {
  if (!canShareLink()) return;
  const url = shareUrl(path);
  const caption = details ? `${title}\n${details}` : title;
  try {
    if (Platform.OS === 'web') {
      await navigator.share({ title, text: caption, url });
    } else if (Platform.OS === 'ios') {
      // A standalone custom-scheme URL can replace the caption in iOS share targets.
      const content = url.startsWith('https://') ? { message: caption, url } : { message: `${caption}\n${url}` };
      await Share.share(content, { subject: title });
    } else {
      await Share.share({ title, message: `${caption}\n${url}` });
    }
  } catch (error) {
    if (Platform.OS !== 'web' && !(error instanceof Error && error.name === 'AbortError')) {
      Alert.alert('Не удалось поделиться ссылкой');
    }
  }
}

export function shareTariff(path: string, destination: string, tariff?: CatalogTariff | null, price?: string) {
  const title = tariff ? `Гигнали! · eSIM — ${destination}` : `Гигнали! · Тарифы eSIM — ${destination}`;
  const details = tariff
    ? [formatDataAmount(tariff), formatDuration(tariff.duration), price ?? formatTariffPrice(tariff)].join(' · ')
    : undefined;
  return shareLink(path, title, details);
}
