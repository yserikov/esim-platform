const { mkdirSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { expo } = require('../app.json');
const { linkPaths, shareHost } = require('../link-config.cjs');

const output = path.resolve(process.argv[2] ?? 'dist-links');
if (!shareHost(process.env.EXPO_PUBLIC_SHARE_ORIGIN)) {
  throw new Error('Set EXPO_PUBLIC_SHARE_ORIGIN before generating app links');
}
const team = process.env.SHARE_APPLE_TEAM_ID?.trim();
const fingerprints = process.env.SHARE_ANDROID_SHA256?.split(',').map(value => value.trim().toUpperCase()) ?? [];
if (!team && !fingerprints.length) throw new Error('Provide an Apple Team ID or Android signing certificate fingerprint');
if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error('Invalid Apple Team ID');
if (fingerprints.some(value => !/^([A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(value))) {
  throw new Error('Invalid Android SHA-256 certificate fingerprint');
}

const directory = path.join(output, '.well-known');
mkdirSync(directory, { recursive: true });

function writeAssociation(name, content) {
  const destination = path.join(directory, name);
  if (content) writeFileSync(destination, JSON.stringify(content, null, 2) + '\n');
  else rmSync(destination, { force: true });
}

writeAssociation('apple-app-site-association', team && {
  applinks: {
    apps: [],
    details: [{
      appID: `${team}.${expo.ios.bundleIdentifier}`,
      paths: linkPaths.map(item => item.path ?? `${item.pathPrefix}*`),
    }],
  },
});
writeAssociation('assetlinks.json', fingerprints.length > 0 && [{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: expo.android.package, sha256_cert_fingerprints: fingerprints },
}]);
