const linkPaths = [
  { pathPrefix: '/tariffs/' },
  { pathPrefix: '/regions/' },
  { pathPrefix: '/orders/' },
  { path: '/world' },
  { path: '/invite' },
];

function shareHost(value) {
  if (!value?.trim()) return null;
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.href !== url.origin + '/' || url.port) {
    throw new Error('EXPO_PUBLIC_SHARE_ORIGIN must be an HTTPS origin without a path or a custom port');
  }
  return url.hostname;
}

module.exports = { linkPaths, shareHost };
