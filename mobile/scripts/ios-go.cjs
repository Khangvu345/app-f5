// Metro and the API run on the same development computer. No changes to mobile/.env.
const { spawnSync } = require('node:child_process');
const { networkInterfaces } = require('node:os');

const addresses = Object.entries(networkInterfaces())
  .flatMap(([name, entries]) =>
    entries
      .filter((entry) => entry.family === 'IPv4' && !entry.internal)
      .map(({ address }) => ({ name, address })),
  )
  .filter(({ address }) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address));

const wifi = addresses.find(({ name }) => /^(wi-?fi|wl|en0$)/i.test(name));
const host = process.argv[2] || wifi?.address || addresses[0]?.address;
if (!addresses.some(({ address }) => address === host)) {
  console.error(
    'Hãy kết nối Wi-Fi và chọn IPv4 LAN của máy tính. Ví dụ npm run ios:go -- 192.168.1.20',
  );
  process.exit(1);
}

const api = `http://${host}:8080/api/v1`;
process.stdout.write(`Kiểm tra kết nối trên Safari ở ${api}/auth/oauth/google/config\n`);
if (addresses.length > 1) {
  process.stdout.write(
    `Có nhiều địa chỉ mạng. Chọn thủ công bằng npm run ios:go -- <IPv4> (${addresses.map(({ address }) => address).join(', ')}).\n`,
  );
}
const result = spawnSync(
  process.execPath,
  [require.resolve('expo/bin/cli'), 'start', '--go', '--lan'],
  {
    stdio: 'inherit',
    env: { ...process.env, REACT_NATIVE_PACKAGER_HOSTNAME: host, EXPO_PUBLIC_API_BASE_URL: api },
  },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
