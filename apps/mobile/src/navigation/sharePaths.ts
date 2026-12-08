const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export function linkId(value?: string) {
  return value && uuid.test(value) ? value.toLowerCase() : null;
}

function tariffQuery(tariff?: string) {
  return tariff ? `?tariff=${encodeURIComponent(tariff)}` : '';
}

export const tariffPath = (esimId: string, tariff?: string) =>
  `/tariffs/${encodeURIComponent(esimId)}${tariffQuery(tariff)}`;
export const regionPath = (title: string, tariff?: string) =>
  `/regions/${encodeURIComponent(title)}${tariffQuery(tariff)}`;
export const orderPath = (orderId: string, details?: boolean) =>
  `/orders/${encodeURIComponent(orderId)}${details ? '?details=1' : ''}`;
export const worldPath = '/world';
export const invitePath = '/invite';
export const appLink = (path: string) => `tursim://${path.slice(1)}`;

export function publicShareOrigin() {
  const configured = process.env.EXPO_PUBLIC_SHARE_ORIGIN?.trim();
  if (!configured) return null;
  try {
    const url = new URL(configured);
    return url.protocol === 'https:' && url.href === url.origin + '/' ? url.origin : null;
  } catch { return null; }
}

export function shareUrl(path: string) {
  const origin = publicShareOrigin();
  return origin ? origin + path : appLink(path);
}
