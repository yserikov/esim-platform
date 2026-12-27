import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import ts from 'typescript';

const require = createRequire(import.meta.url);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const country = { id: 'turkey', country_iso2: 'TR', display_name: 'Турция', image_url: null, min_price_amount: 700, min_price_currency: 'RUB' };
const popularCountries = [country, ...[['AE', 'ОАЭ'], ['TH', 'Таиланд'], ['GE', 'Грузия'], ['JP', 'Япония']].map(([code, name]) => ({ ...country, id: code, country_iso2: code, display_name: name }))];
const bundle = { ...country, id: 'world', country_iso2: 'XG', display_name: 'Весь мир' };
const regions = [
  { title: 'Европа', esims: [popularCountries[0], popularCountries[3], { ...country, id: 'tr-duplicate' }, { ...bundle, country_iso2: 'XE' }] },
  { title: 'Азия', esims: [popularCountries[0], popularCountries[1], popularCountries[2], popularCountries[4]] },
  { title: 'Африка', esims: [{ ...country, id: 'EG', country_iso2: 'EG', display_name: 'Египет' }] },
  { title: 'Южная Америка', esims: [
    { ...country, id: 'BR', country_iso2: 'BR', display_name: 'Бразилия' },
    { ...country, id: 'XL', country_iso2: 'XL', display_name: 'Латинская Америка' },
  ] },
];

class ApiRequestError extends Error {
  constructor(status) {
    super('Тарифы недоступны');
    this.status = status;
  }
}

async function mount(state, requestTariffs, requestBanners = async () => ({ data: [] })) {
  const navigations = [];
  const openedLinks = [];
  const appStateListeners = new Set();
  let retries = 0;
  const cache = new Map();
  const host = type => props => React.createElement(type, {
    ...props, style: typeof props.style === 'function' ? props.style({ pressed: false }) : props.style,
  }, props.children);
  const mocks = {
    'react-native': {
      Platform: { OS: 'web' }, useWindowDimensions: () => ({ width: 375, height: 812 }),
      Linking: { openURL: async url => { openedLinks.push(url); } },
      AppState: { currentState: 'active', addEventListener: (_, listener) => {
        appStateListeners.add(listener);
        return { remove: () => appStateListeners.delete(listener) };
      } },
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ left: 0, right: 0, top: 48, bottom: 34 }) },
    '@react-navigation/native': {
      useNavigation: () => ({ navigate: (...args) => navigations.push(args) }),
      useFocusEffect: effect => React.useEffect(effect, [effect]),
    },
    'expo-image': { Image: 'Image' },
    '/ui/design': { fonts: { display: 'System', text: 'System', accent: 'InterTightBlack' }, StyleSheet: { create: s => s } },
    '/ui/Surface': { View: host('View'), Pressable: host('Pressable') },
    '/ui/Text': { Text: 'Text' },
    '/ui/ScrollView': { ScrollView: host('ScrollView') },
    './Skeleton': { SkeletonBlock: 'SkeletonBlock', SkeletonGroup: 'SkeletonGroup' },
    '/components/Skeleton': { SkeletonBlock: 'SkeletonBlock', SkeletonGroup: 'SkeletonGroup' },
    '/hooks/useCatalogCategories': { useCatalogCategories: () => ({ state, reload: () => { retries++; } }) },
    '/service/connectivity': { useOnline: () => true },
    '/api/client': { ApiRequestError, requestApi: requestBanners, getApiBaseUrl: () => 'https://api.example.test' },
    ...(requestTariffs ? {
      '/api/catalog': { getCatalogTariffs: requestTariffs },
    } : {
      '/hooks/useCatalogTariffs': { useCatalogTariffs: id => ({ state: { status: 'ready', data: { esim: { id }, tariffs: [{ price_amount_minor: 701, price_currency: 'RUB', data_amount: { amount: 2, unit: 'GB' }, is_unlimited: false }] } } }) },
    }),
  };
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const localRequire = name => {
      for (const [key, value] of Object.entries(mocks)) if (name === key || (key.startsWith('/') && name.endsWith(key))) return value;
      if (/\.(svg|png)$/.test(name)) return name;
      if (name.startsWith('.')) {
        const target = path.resolve(path.dirname(file), name);
        return load([target + '.tsx', target + '.ts'].find(fs.existsSync));
      }
      return require(name);
    };
    new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
    return module.exports;
  }
  const { HomeScreen } = load(path.resolve(import.meta.dirname, '../src/screens/HomeScreen.tsx'));
  let renderer;
  await act(async () => { renderer = TestRenderer.create(React.createElement(HomeScreen)); });
  const node = id => renderer.root.findAll(n => typeof n.type === 'string' && n.props.testID === id)[0];
  return { renderer, node, navigations, openedLinks, retries: () => retries, press: id => act(() => node(id).props.onPress()),
    foreground: () => act(() => { for (const listener of appStateListeners) listener('active'); }) };
}

test('home loads published promotions independently and removes them on refresh', async () => {
  const image = '/api/home/banners/sale/image/version';
  const link = 'https://example.com/sale';
  let published = [
    { id: 'invalid', title: 'Сломанный баннер', tone: 'blue', target_url: { url: link } },
    { id: 'sale', title: 'Скидка на поездку', caption: 'До конца недели', tone: 'blue', target_url: link, image_path: image },
  ];
  const app = await mount({ status: 'loading' }, undefined, async path => {
    assert.equal(path, '/api/home/banners');
    return { data: published };
  });
  try {
    assert.ok(app.node('home-promotions'));
    assert.equal(app.node('home-promotion-invalid'), undefined);
    assert.ok(app.node('home-destination'));
    const banner = app.node('home-promotion-sale');
    const artwork = banner.findByType('Image');
    assert.equal(artwork.props.source.uri, 'https://api.example.test' + image);
    assert.ok(banner.findAllByType('Text').some(text => text.props.children === 'Скидка на поездку'));
    await app.press('home-promotion-sale');
    assert.deepEqual(app.openedLinks, [link]);
    await act(() => artwork.props.onDisplay());
    assert.ok(!banner.findAllByType('Text').some(text => text.props.children === 'Скидка на поездку'));
    await act(() => artwork.props.onError());
    assert.ok(banner.findAllByType('Text').some(text => text.props.children === 'Скидка на поездку'));
    published = [];
    await app.foreground();
    assert.equal(app.node('home-promotions'), undefined);
  } finally { await act(() => app.renderer.unmount()); }
});

test('home places banners at the top or immediately below savings using one request', async () => {
  const content = { title: 'Промо', caption: '', tone: 'blue', target_url: null, image_path: null };
  let published = [
    { ...content, id: 'upper', placement: 'top' },
    { ...content, id: 'lower', placement: 'below_savings' },
  ];
  let requests = 0;
  const app = await mount({ status: 'ready', categories: regions }, undefined, async () => {
    requests++;
    return { data: published };
  });
  try {
    assert.equal(requests, 1);
    assert.ok(app.node('home-promotions').findAllByProps({ testID: 'home-promotion-upper' }).length);
    assert.ok(app.node('home-promotions-below-savings').findAllByProps({ testID: 'home-promotion-lower' }).length);
    const ids = app.node('home-scroll').findAll(node => typeof node.type === 'string').map(node => node.props.testID);
    assert.ok(ids.indexOf('home-destination') < ids.indexOf('home-promotion-upper'));
    assert.ok(ids.indexOf('home-promotion-upper') < ids.indexOf('home-savings-banner'));
    assert.ok(ids.indexOf('home-savings-banner') < ids.indexOf('home-promotion-lower'));
    published = [{ ...content, id: 'upper', placement: 'below_savings' }, published[1]];
    await app.foreground();
    assert.equal(app.node('home-promotions'), undefined);
    assert.ok(app.node('home-promotions-below-savings').findAllByProps({ testID: 'home-promotion-upper' }).length);
  } finally { await act(() => app.renderer.unmount()); }
});

test('home updates banner height without changing placement or the image fallback', async () => {
  const content = { id: 'sized', title: 'Промо', caption: 'Подпись', tone: 'blue', target_url: null,
    placement: 'below_savings', image_path: '/api/home/banners/sized/image/version' };
  let published = { ...content, height: 240 };
  const app = await mount({ status: 'ready', categories: regions }, undefined, async () => ({ data: [published] }));
  try {
    const card = () => app.node('home-promotion-sized');
    const style = () => Object.assign({}, ...card().props.style.filter(Boolean));
    assert.ok(app.node('home-promotions-below-savings'));
    assert.equal(style().height, 240);
    assert.equal(style().aspectRatio, undefined);
    await act(() => card().findByType('Image').props.onError());
    assert.equal(style().height, 240);
    assert.ok(card().findAllByType('Text').some(text => text.props.children === content.title));
    published = { ...content, height: null };
    await app.foreground();
    assert.equal(style().height, undefined);
    assert.equal(style().minHeight, 116);
  } finally { await act(() => app.renderer.unmount()); }
});

test('home opens the search, real world/region/country tariffs and savings; prices come from tariffs', async () => {
  const app = await mount({ status: 'ready', categories: [...regions, { title: 'Мир', esims: [bundle] }] });
  try {
    assert.match(app.node('home-price-TR').props.children.replace(/\s/g, ' '), /^от 351 ₽ за ГБ$/);
    await app.press('home-destination');
    assert.deepEqual(app.navigations.at(-1), ['TripSearch']);
    await app.press('home-world');
    assert.deepEqual(app.navigations.at(-1), ['WorldTariffs', { bundle }]);
    for (const [index, [key, count]] of [['europe', '2 страны'], ['asia', '4 страны'], ['africa', '1 страна']].entries()) {
      assert.equal(app.node('home-region-count-' + key).props.children, count);
      await app.press('home-region-' + key);
      assert.deepEqual(app.navigations.at(-1), ['RegionTariffs', { category: regions[index] }]);
    }
    assert.equal(app.node('home-region-caucasus'), undefined);
    assert.equal(app.node('home-region-south-america'), undefined);
    const africa = app.node('home-region-africa');
    assert.equal(africa.props.accessibilityLabel, 'Африка. 1 страна');
    assert.match(africa.findByType('Image').props.source, /home-v3\/africa\.png$/);
    const thailandStyle = app.node('home-country-TH').props.style;
    for (const destination of popularCountries) {
      assert.deepEqual(app.node('home-country-' + destination.country_iso2).props.style, thailandStyle);
      await app.press('home-country-' + destination.country_iso2);
      assert.equal(app.navigations.at(-1)[0], 'CountryTariffs');
      assert.equal(app.navigations.at(-1)[1].country.id, destination.id);
    }
    const georgiaFlag = app.node('home-country-GE').findByType('Image');
    assert.match(georgiaFlag.props.source, /home-v3\/flag-ge\.svg$/);
    assert.deepEqual(georgiaFlag.props.style, { width: 41, height: 32 });
    const japanFlag = app.node('home-flag-JP');
    assert.equal(japanFlag.props.style.width, 41);
    assert.equal(japanFlag.props.style.height, 32);
    assert.equal(japanFlag.props.style.borderRadius, 12);
    assert.equal(japanFlag.props.style.overflow, 'hidden');
    await app.press('home-savings-banner');
    assert.deepEqual(app.navigations.at(-1), ['Savings']);
  } finally { await act(() => app.renderer.unmount()); }
});

test('an unavailable catalog leaves the new home usable without inventing prices or tariff IDs', async () => {
  const app = await mount({ status: 'error', message: 'Каталог недоступен' });
  try {
    assert.ok(app.node('home-savings-banner'));
    // The tariff hook cannot supply a price for a missing country.
    assert.equal(app.node('home-price-TR').props.children, '—');
    await app.press('home-world');
    assert.deepEqual(app.navigations.at(-1), ['WorldTariffs', { bundle: null }]);
    assert.equal(app.node('home-region-count-europe'), undefined);
    await app.press('home-region-europe');
    assert.deepEqual(app.navigations.at(-1), ['Countries', { section: 'regions' }]);
    await app.press('home-catalog-retry');
    assert.equal(app.retries(), 1);
  } finally { await act(() => app.renderer.unmount()); }
});

test('home shows layout skeletons while leaving search available during catalog loading', async () => {
  const app = await mount({ status: 'loading' });
  try {
    assert.ok(app.node('home-hero'));
    assert.ok(app.node('home-regions-skeleton'));
    assert.ok(app.node('home-popular-skeleton'));
    assert.ok(app.node('home-savings-skeleton'));
    assert.equal(app.node('home-world'), undefined);
    assert.equal(app.node('home-country-TR'), undefined);
    assert.equal(app.node('home-savings-banner'), undefined);
    await app.press('home-destination');
    assert.deepEqual(app.navigations.at(-1), ['TripSearch']);
  } finally { await act(() => app.renderer.unmount()); }
});

test('Japan and Thailand show a price per GB after retrying temporary tariff failures', async () => {
  const pending = new Map();
  const retries = new Set();
  const app = await mount({ status: 'ready', categories: regions }, async id => {
    if (id !== 'JP' && id !== 'TH') throw new ApiRequestError(404);
    if (!retries.has(id)) {
      retries.add(id);
      throw new ApiRequestError(id === 'JP' ? 504 : 502);
    }
    return new Promise(resolve => pending.set(id, resolve));
  });
  try {
    for (const [id, packagePrice, expected] of [['JP', 7059, 235], ['TH', 2599, 87]]) {
      const price = () => app.node('home-price-' + id).props.children.replace(/\s/g, ' ');
      assert.ok(app.node('home-country-' + id).findByType('SkeletonBlock'));
      assert.equal(app.node('home-price-' + id), undefined);
      await act(() => pending.get(id)({
        data: { esim: { id }, tariffs: [{
          price_amount_minor: packagePrice, price_currency: 'RUB', data_amount: { amount: 30, unit: 'GB' }, is_unlimited: false,
        }] },
      }));
      assert.equal(price(), `от ${expected} ₽ за ГБ`);
    }
  } finally { await act(() => app.renderer.unmount()); }
});
