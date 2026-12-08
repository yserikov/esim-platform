const { linkPaths, shareHost } = require('./link-config.cjs');

module.exports = ({ config }) => {
  const host = shareHost(process.env.EXPO_PUBLIC_SHARE_ORIGIN);
  if (!host) return config;

  return {
    ...config,
    ios: {
      ...config.ios,
      associatedDomains: [...(config.ios.associatedDomains ?? []), `applinks:${host}`],
    },
    android: {
      ...config.android,
      intentFilters: [...(config.android.intentFilters ?? []), {
        action: 'VIEW',
        autoVerify: true,
        category: ['BROWSABLE', 'DEFAULT'],
        data: linkPaths.map(path => ({ scheme: 'https', host, ...path })),
      }],
    },
  };
};
