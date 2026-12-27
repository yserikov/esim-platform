import { ActionSheetIOS, Clipboard, Linking, Platform, Share } from 'react-native';

import type { OrderData } from '../../../../packages/shared/contracts/checkout';
import { getOrderQr } from '../api/checkout';

export async function loadOrderInstallationQr(order: OrderData | null, token: string | null): Promise<Blob> {
  if (!order) throw new Error('Данные установки ещё готовятся.');
  const local = order.provision?.qr_code_url;
  if (local?.startsWith('file:')) return fetch(local).then(response => response.blob());
  if (!token) throw new Error('Войдите в аккаунт, чтобы скачать QR-код.');
  return getOrderQr(order.id, token);
}

export async function copyInstallationValue(value: string): Promise<void> {
  if (!value) throw new Error('Данные ещё готовятся. Обновите заказ.');
  if (Platform.OS === 'web') {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(value); return; }
    const input = document.createElement('textarea');
    input.value = value;
    input.style.position = 'fixed'; input.style.opacity = '0';
    document.body.appendChild(input); input.select();
    try { if (!document.execCommand('copy')) throw new Error('Выделите реквизиты и скопируйте их вручную.'); }
    finally { input.remove(); }
    return;
  }
  // Supported by the project's pinned RN 0.86 on iOS and Android.
  Clipboard.setString(value);
}

async function dataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Не удалось прочитать QR-код.'));
    reader.onerror = () => reject(new Error('Не удалось прочитать QR-код.'));
    reader.readAsDataURL(blob);
  });
}

export async function exportInstallationQr(blob: Blob, intent: 'share' | 'save', fallbackUrl: string): Promise<string | null> {
  const title = 'QR-код для установки eSIM «Гигнали!»';
  if (Platform.OS === 'web') {
    const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
    const file = new File([blob], `esim-qr.${extension}`, { type: blob.type });
    if (intent === 'share' && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title }); } catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) throw error; }
      return null;
    }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = file.name; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return intent === 'share' ? 'QR-код скачан. Его можно отправить как изображение.' : 'QR-код передан браузеру для сохранения.';
  }
  if (Platform.OS === 'ios') {
    const uri = await dataUri(blob);
    const options = intent === 'share' ? { url: uri, subject: title, message: title } : { url: uri, subject: title };
    await new Promise<void>((resolve, reject) => ActionSheetIOS.showShareActionSheetWithOptions(options, reject, () => resolve()));
    return null;
  }
  if (intent === 'share') {
    await Share.share({ message: `${title}\n${fallbackUrl}`, title });
    return null;
  }
  await Linking.openURL(fallbackUrl);
  return 'Сохраните изображение QR-кода в открывшемся браузере.';
}
