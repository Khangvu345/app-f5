import { File } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

import { shareAccountExport } from './share-account-export';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'export-id' }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  Directory: jest.fn().mockImplementation((...parts: string[]) => ({
    uri: parts.join('/'),
    create: jest.fn(),
  })),
  File: jest.fn(),
}));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

const write = jest.fn();
const create = jest.fn();
const deleteFile = jest.fn();
const uri = 'file:///cache/giftmate-exports/42/giftmate-export-id.json';
const json = '{"data":[{"id":"9007199254740993"}]}';

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(isAvailableAsync).mockResolvedValue(true);
  jest.mocked(File).mockImplementation(() =>
    Object.assign(Object.create(File.prototype), {
      exists: true,
      uri,
      create,
      write,
      delete: deleteFile,
    }),
  );
});

test('writes a JSON file, shares its file URI as JSON, and removes the cache copy', async () => {
  jest.mocked(shareAsync).mockImplementation(async () => {
    expect(create).toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith(json);
    expect(deleteFile).not.toHaveBeenCalled();
  });

  await shareAccountExport('42', json, () => {});

  expect(shareAsync).toHaveBeenCalledWith(uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
  });
  expect(deleteFile).toHaveBeenCalledTimes(1);
});

test('does not present the file if the active account changed while the write was in progress', async () => {
  let isCurrent = true;
  write.mockImplementationOnce(async () => {
    isCurrent = false;
  });

  await expect(
    shareAccountExport('42', json, () => {
      if (!isCurrent) throw new Error('Changed');
    }),
  ).rejects.toThrow('Changed');

  expect(shareAsync).not.toHaveBeenCalled();
  expect(deleteFile).toHaveBeenCalledTimes(1);
});
