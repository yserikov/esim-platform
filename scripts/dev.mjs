import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiRoot = join(root, 'apps', 'api');
const mobileRoot = join(root, 'apps', 'mobile');
const adminRoot = join(root, 'apps', 'admin');
const windows = process.platform === 'win32';
const python = join(apiRoot, '.venv', windows ? 'Scripts/python.exe' : 'bin/python');
const expo = join(mobileRoot, 'node_modules', 'expo', 'bin', 'cli');
const vite = join(adminRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const admin = process.argv.includes('--admin');
let noApi = admin && process.argv.includes('--no-api');
const args = process.argv.slice(2).filter(arg => arg !== '--admin' && !(admin && arg === '--no-api'));
const frontendEnv = { ...process.env };
// Use the browser's hostname for local API requests so SameSite cookies work
// with both localhost and 127.0.0.1. An explicit API URL still overrides this.
if (args.includes('--web') && !frontendEnv.EXPO_PUBLIC_API_URL?.trim()) {
  delete frontendEnv.EXPO_PUBLIC_API_URL;
  frontendEnv.EXPO_NO_DOTENV = '1';
}

if (args.includes('--help') || args.includes('-h')) {
  console.log(`Запуск API и Expo с автоматическим обновлением:
  npm run dev                Expo Go
  npm run dev:web            Браузер
  npm run dev -- --android   Android
  npm run dev -- --ios       iOS Simulator (macOS)
  npm run dev:admin          Админка и API
  npm run dev:admin -- --no-api  Админка с уже запущенным API

Дополнительные аргументы передаются в Expo или Vite. Ctrl+C останавливает запущенные процессы.`);
  process.exit(0);
}

if (admin && !noApi && existsSync(vite)) {
  const require = createRequire(join(adminRoot, 'package.json'));
  const { loadEnv } = await import(pathToFileURL(require.resolve('vite')).href);
  const env = loadEnv('development', root, 'API_');
  const apiUrl = `http://127.0.0.1:${env.API_PORT || '8000'}`;

  try {
    const response = await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(3000) });
    const health = response.ok ? await response.json() : null;
    if (health?.status !== 'ok' || typeof health.catalog_configured !== 'boolean') {
      throw new Error('Ответ не соответствует API ТурСим.');
    }
    noApi = true;
    console.log(`API уже запущен на ${apiUrl}. Подключаем админку к нему.`);
  } catch (error) {
    if (error.cause?.code !== 'ECONNREFUSED') {
      console.error(`Не удалось проверить API на ${apiUrl}: ${error.message}`);
      process.exit(1);
    }
  }
}

if ((!noApi && !existsSync(python)) || !existsSync(admin ? vite : expo)) {
  console.error('Сначала установите зависимости из README.md:');
  if (!noApi && !existsSync(python)) {
    console.error('  Создайте apps/api/.venv и установите Python-зависимости (apps/api/README.md).');
  }
  if (admin && !existsSync(vite)) {
    console.error('  npm ci --prefix apps/admin');
  } else if (!admin && !existsSync(expo)) {
    console.error('  npm ci --prefix apps/mobile');
  }
  process.exit(1);
}

const children = new Set();
let stopping = false;
let forceTimer;

function signalTree(child, signal) {
  if (!child.pid) return;
  if (windows) {
    // taskkill also terminates Uvicorn's reload worker and Expo's child processes.
    const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
    killer.on('error', () => child.kill());
  } else {
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      if (error.code !== 'ESRCH') console.error(`Не удалось остановить процесс: ${error.message}`);
    }
  }
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  const running = [...children];
  for (const child of running) signalTree(child, 'SIGTERM');
  // Allow graceful shutdown, then remove any remaining reload/Metro workers.
  forceTimer = setTimeout(() => {
    for (const child of running) signalTree(child, 'SIGKILL');
  }, 5000);
  forceTimer.unref();
}

function start(name, command, commandArgs, cwd, interactive = false, env = process.env) {
  const child = spawn(command, commandArgs, {
    cwd,
    env,
    detached: !windows,
    stdio: [interactive ? 'inherit' : 'ignore', 'inherit', 'inherit'],
  });
  children.add(child);
  child.on('error', (error) => {
    console.error(`[${name}] Ошибка запуска: ${error.message}`);
    children.delete(child);
    stop(1);
  });
  child.on('exit', (code, signal) => {
    children.delete(child);
    if (!stopping) {
      console.error(`[${name}] Процесс завершился (${signal ?? code}). Останавливаем приложение.`);
      // The process leader may have left workers behind.
      signalTree(child, 'SIGTERM');
      stop(code || 1);
    }
    if (children.size === 0) clearTimeout(forceTimer);
  });
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

if (admin) {
  console.log(`Запускаем ${noApi ? 'админку' : 'API и админку'}: http://127.0.0.1:4175/. Для остановки нажмите Ctrl+C.`);
  if (!noApi) start('API', python, ['-m', 'app.cli'], apiRoot);
  start('Vite', process.execPath, [vite, '--host', '127.0.0.1', '--port', '4175', '--strictPort', '--open', ...args], adminRoot, true);
} else {
  console.log('Запускаем API (автоперезапуск) и Expo (Fast Refresh). Для остановки нажмите Ctrl+C.');
  start('API', python, ['-m', 'app.cli'], apiRoot);
  start('Expo', process.execPath, [expo, 'start', ...args], mobileRoot, true, frontendEnv);
}
