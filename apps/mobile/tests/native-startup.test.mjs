import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import ts from 'typescript';
import { plural } from '../src/tariffs/tariffs.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);

test('AppMetrica starts once on a configured iOS build and skips Expo Go', () => {
  const file = path.resolve(import.meta.dirname, '../src/analytics/appMetrica.ios.ts');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  const env = {};
  const calls = [];
  let expoGo = true;
  let sdkLoads = 0;
  const localRequire = name => {
    if (name === 'expo') return { isRunningInExpoGo: () => expoGo };
    assert.equal(name, '@appmetrica/react-native-analytics');
    sdkLoads++;
    return { default: { activate: config => calls.push(config) } };
  };
  new Function('require', 'module', 'exports', 'process', '__DEV__', code)(localRequire, module, module.exports, { env }, false);
  const { startAppMetrica } = module.exports;
  startAppMetrica();
  env.EXPO_PUBLIC_APPMETRICA_IOS_API_KEY = ' app-key-for-test ';
  startAppMetrica();
  assert.equal(sdkLoads, 0);
  expoGo = false;
  startAppMetrica();
  startAppMetrica();
  assert.equal(sdkLoads, 1);
  assert.deepEqual(calls, [{
    apiKey: 'app-key-for-test', activationAsSessionStart: true, sessionsAutoTracking: true,
    locationTracking: false, advIdentifiersTracking: false, appOpenTrackingEnabled: false,
    crashReporting: false, revenueAutoTrackingEnabled: false,
  }]);
});

test('iOS can import the account deletion sheet without Intl.PluralRules', () => {
  const file = path.resolve(import.meta.dirname, '../src/components/AccountDeletionSheet.tsx');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  const localRequire = name => {
    if (name === '../ui/design') return { fonts: {}, StyleSheet: { create: styles => styles } };
    if (name === '../theme') return { colors: {} };
    if (name === '../tariffs/tariffs') return { plural };
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    return {};
  };
  const hermesIntl = Object.create(Intl, { PluralRules: { value: undefined } });
  new Function('require', 'module', 'exports', 'Intl', code)(localRequire, module, module.exports, hermesIntl);
  assert.equal(typeof module.exports.AccountDeletionSheet, 'function');
});

function loadHook(name, platform, api, appState, useOnline = () => true) {
  const file = path.resolve(import.meta.dirname, `../src/hooks/${name}.ts`);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  const localRequire = name => {
    if (name === 'react-native') return { Platform: { OS: platform }, AppState: appState };
    if (name === '../api/catalog') return api;
    if (name === '../api/client') return { ApiRequestError: class extends Error {} };
    if (name === '../service/connectivity') return { useOnline };
    if (name === '@react-navigation/native') return { useFocusEffect: callback => React.useEffect(callback, [callback]) };
    return require(name);
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports[name];
}

for (const platform of ['ios', 'android']) {
  test(`${platform}: opening the home search does not require browser event methods`, async () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    // React Native aliases window to global, without DOM event methods.
    Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true });
    let renderer;
    try {
      assert.equal(typeof window.addEventListener, 'undefined');
      const useTripTariffs = loadHook('useTripTariffs', platform, {}, {});
      function HomeSearch() { useTripTariffs([], false); return null; }
      await act(() => { renderer = TestRenderer.create(React.createElement(HomeSearch)); });
    } finally {
      if (renderer) await act(() => renderer.unmount());
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else delete globalThis.window;
    }
  });

  test(`${platform}: an unavailable catalog stays recoverable and retries on app activation`, async () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true });
    let renderer, state, onChange, calls = 0, removed = 0;
    try {
      const useCatalogCategories = loadHook('useCatalogCategories', platform, {
        getCatalogCategories: async () => {
          calls++;
          if (calls === 1) throw new Error('Server unavailable');
          return { data: [] };
        },
      }, {
        addEventListener(event, callback) {
          assert.equal(event, 'change'); onChange = callback;
          return { remove() { removed++; } };
        },
      });
      function Catalog() { state = useCatalogCategories().state; return null; }
      await act(async () => { renderer = TestRenderer.create(React.createElement(Catalog)); });
      assert.equal(state.status, 'error');
      await act(async () => onChange('active'));
      assert.equal(state.status, 'ready');
      assert.equal(calls, 2);
      assert.equal(removed, 1);
    } finally {
      if (renderer) await act(() => renderer.unmount());
      if (previous) Object.defineProperty(globalThis, 'window', previous);
      else delete globalThis.window;
    }
  });
}

test('web: startup offline, offline banner and reconnection preserve the running app', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const browser = new EventTarget();
  browser.navigator = { onLine: false };
  const removed = [];
  const remove = browser.removeEventListener.bind(browser);
  browser.removeEventListener = (event, listener) => { removed.push(event); remove(event, listener); };
  Object.defineProperty(globalThis, 'window', { value: browser, configurable: true });
  let renderer, completeStatusCheck, calls = 0, openedEsims = 0;
  try {
    const context = React.createContext(true);
    const appState = { addEventListener() { return { remove() {} }; } };
    const useTripTariffs = loadHook('useTripTariffs', 'web', {
      getCatalogTariffs: async id => { calls++; return { data: { esim: { id }, tariffs: [] } }; },
    }, appState, () => React.useContext(context) !== false);
    const serviceFile = path.resolve(import.meta.dirname, '../src/service/ServiceGate.tsx');
    const code = ts.transpileModule(fs.readFileSync(serviceFile, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const module = { exports: {} };
    const localRequire = name => ({
      'expo-network': {},
      'react-native': { View: 'View', Platform: { OS: 'web' },
        AppState: appState, StyleSheet: { create: styles => styles, absoluteFill: {} } },
      '../components/ServiceState': { ServiceState: 'ServiceState', OfflineBanner: 'OfflineBanner' },
      '../components/StartupBoundary': { StartupScreen: 'StartupScreen' },
      './appStatus': { getAppStatus: () => new Promise(resolve => { completeStatusCheck = resolve; }) },
      './connectivity': { ConnectivityContext: context },
    })[name] ?? require(name);
    new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
    const { ServiceGate } = module.exports;
    function Search() { useTripTariffs([{ id: 'country' }], true); return null; }
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(ServiceGate, {
        supportOpen: false, onSupport() {}, onEsims() { openedEsims++; return true; },
      }, React.createElement(Search)));
    });
    assert.equal(renderer.root.findByType('ServiceState').props.kind, 'offline');
    assert.equal(calls, 0);
    await act(() => renderer.root.findByType('ServiceState').props.secondary.onPress());
    assert.equal(openedEsims, 1);
    assert.equal(renderer.root.findAllByType('OfflineBanner').length, 1);
    browser.navigator.onLine = true;
    await act(async () => browser.dispatchEvent(new Event('online')));
    assert.equal(renderer.root.findAllByType('StartupScreen').length, 1);
    await act(async () => completeStatusCheck({ status: 'ok' }));
    assert.equal(renderer.root.findAllByType('StartupScreen').length, 0);
    assert.equal(calls, 1);
    assert.equal(renderer.root.findAllByType('OfflineBanner').length, 0);
    browser.navigator.onLine = false;
    await act(async () => browser.dispatchEvent(new Event('offline')));
    assert.equal(renderer.root.findAllByType('ServiceState').length, 0);
    assert.equal(renderer.root.findAllByType('OfflineBanner').length, 1);
    browser.navigator.onLine = true;
    await act(async () => browser.dispatchEvent(new Event('online')));
    assert.equal(calls, 2);
    await act(async () => completeStatusCheck({ status: 'ok' }));
    await act(() => renderer.unmount());
    renderer = null;
    browser.dispatchEvent(new Event('online'));
    assert.equal(calls, 2);
    assert.deepEqual(removed, ['online', 'offline']);
  } finally {
    if (renderer) await act(() => renderer.unmount());
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  }
});

for (const failure of ['import', 'render', 'empty-message']) {
test(`native entry shows ${failure} failures without a blank screen`, async () => {
  const file = path.resolve(import.meta.dirname, '../src/components/StartupBoundary.tsx');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  let fail = true;
  const localRequire = name => {
    if (name === 'react-native') return {
      Image: 'Image', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
      StyleSheet: { create: styles => styles },
    };
    if (name === '../../assets/app-icon.png') return name;
    if (name === '../../App') {
      if (fail && failure === 'import') throw new Error('Native module could not be loaded');
      return { default: () => {
        if (fail) throw new Error(failure === 'empty-message' ? '' : 'Rendering failed');
        return React.createElement('ReadyApp');
      } };
    }
    return require(name);
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  const savedError = console.error;
  console.error = () => {};
  let renderer;
  try {
    if (failure === 'import') {
      await act(() => { renderer = TestRenderer.create(React.createElement(module.exports.StartupScreen)); });
      const logo = renderer.root.findByType('Image');
      assert.equal(logo.props.source, '../../assets/app-icon.png');
      assert.deepEqual(logo.props.style, { width: 144, height: 144, borderRadius: 32, overflow: 'hidden' });
      assert.equal(logo.props.accessibilityLabel, 'Гигнали! Запуск приложения');
      await act(() => renderer.unmount());
    }
    const Root = module.exports.createStartupRoot(() => localRequire('../../App').default);
    await act(() => { renderer = TestRenderer.create(React.createElement(Root)); });
    const message = failure === 'import' ? 'Native module could not be loaded'
      : failure === 'render' ? 'Rendering failed' : 'Неизвестная ошибка запуска. Повторите запуск приложения.';
    assert.ok(renderer.root.findAllByType('Text').some(node => node.props.children === message));
    if (failure === 'import') {
      assert.equal(renderer.root.findAllByType('Pressable').length, 0);
    } else {
      fail = false;
      await act(() => renderer.root.findByType('Pressable').props.onPress());
      assert.equal(renderer.root.findAllByType('ReadyApp').length, 1);
    }
  } finally {
    if (renderer) await act(() => renderer.unmount());
    console.error = savedError;
  }
});
}
