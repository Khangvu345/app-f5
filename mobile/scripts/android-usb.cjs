// Local development on a physical Android device. Leave emulator and release settings alone.
const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { join } = require('node:path');

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
const binary = process.platform === 'win32' ? 'adb.exe' : 'adb';
const adbPath = sdk && join(sdk, 'platform-tools', binary);
const adb = adbPath && existsSync(adbPath) ? adbPath : binary;
const isGo = process.argv.includes('--go');

function start() {
  // -d selects a single USB device even when an emulator is also running.
  const serial = execFileSync(adb, ['-d', 'get-serialno'], { encoding: 'utf8' }).trim();
  if (!serial || serial === 'unknown') throw new Error('Không nhận được mã thiết bị USB.');
  for (const port of ['tcp:8080', 'tcp:8081']) {
    execFileSync(adb, ['-s', serial, 'reverse', port, port], { stdio: 'inherit' });
  }

  const args = isGo
    ? ['start', '--go', '--localhost', '--port', '8081']
    : ['run:android', '--device', serial, '--port', '8081'];
  // Metro advertises 127.0.0.1 in its manifest even on hosts that resolve localhost to ::1.
  const result = spawnSync(
    process.execPath,
    ['--dns-result-order=ipv4first', require.resolve('expo/bin/cli'), ...args],
    {
      stdio: 'inherit',
      env: { ...process.env, EXPO_PUBLIC_API_BASE_URL: 'http://127.0.0.1:8080/api/v1' },
    },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

try {
  start();
} catch (error) {
  console.error(error.message);
  console.error(
    'Kiểm tra Android SDK Platform Tools, USB debugging và xác nhận đúng một điện thoại qua adb devices.',
  );
  process.exitCode = 1;
}
