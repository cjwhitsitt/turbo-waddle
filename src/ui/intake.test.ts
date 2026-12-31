// SPDX-License-Identifier: Apache-2.0
import { expect, it } from 'vitest';
import { fromDrop, fromInput } from './intake.ts';

type Fake = { fullPath: string; isDirectory: boolean };

const fileEntry = (fullPath: string): Fake & Pick<FileSystemFileEntry, 'file'> => ({
  fullPath,
  isDirectory: false,
  file: (resolve) => setTimeout(() => resolve(new File(['x'], fullPath.split('/').at(-1)!))),
});
const lockedEntry = (fullPath: string): Fake => ({
  ...fileEntry(fullPath),
  file: (_: unknown, reject: (error: Error) => void) => reject(new Error('locked')),
} as Fake);

/** Lists at most 100 entries at a time, as Chromium does, and then fails if asked to. */
const folderEntry = (fullPath: string, entries: Fake[], fails = false): Fake =>
  ({
    fullPath,
    isDirectory: true,
    createReader() {
      let position = 0;
      return {
        readEntries(resolve: (batch: Fake[]) => void, reject: (error: Error) => void) {
          const batch = entries.slice(position, position + 100);
          position += batch.length;
          if (batch.length === 0 && fails) reject(new Error('gone'));
          else resolve(batch);
        },
      };
    },
  }) as Fake;

/** Like the browser's, it holds nothing once the drop event is over. */
function transfer(items: { entry?: Fake | null; file?: File | null; kind?: string }[]): DataTransfer {
  const data = {
    items: items.map(({ entry = null, file = null, kind = 'file' }) => ({
      kind,
      webkitGetAsEntry: () => entry,
      getAsFile: () => file,
    })),
  };
  queueMicrotask(() => {
    data.items.length = 0;
  });
  return data as unknown as DataTransfer;
}

const paths = (picked: { path: string }[]) => picked.map(({ path }) => path);

function fileList(files: { name: string; webkitRelativePath?: string }[]): FileList {
  return files.map(({ name, webkitRelativePath = '' }) =>
    Object.defineProperty(new File(['x'], name), 'webkitRelativePath', { value: webkitRelativePath }),
  ) as unknown as FileList;
}

it('takes the path in the chosen folder, or the name of a chosen file', () => {
  const { picked, failed } = fromInput(
    fileList([{ name: 'b.png' }, { name: 'a.png', webkitRelativePath: 'shots/en-US/a.png' }]),
  );
  expect(paths(picked)).toEqual(['b.png', 'shots/en-US/a.png']);
  expect(picked[0]?.file.name).toBe('b.png');
  expect(failed).toEqual([]);
});

it.each([
  ['/shots/a.png', 'shots/a.png'],
  ['../../shots/./a.png', 'shots/a.png'],
  ['C:\\Users\\me\\a.png', 'Users/me/a.png'],
  ['C:/a.png', 'a.png'],
  ['a..b.png', 'a..b.png'],
  ['back\\slash.png', 'back\\slash.png'],
])('makes %s relative', (path, expected) => {
  expect(paths(fromInput(fileList([{ name: 'x', webkitRelativePath: path }])).picked)).toEqual([expected]);
});

it('sorts numbers by value', () => {
  const { picked } = fromInput(fileList([{ name: '10.png' }, { name: '9.png' }]));
  expect(paths(picked)).toEqual(['9.png', '10.png']);
});

it('collects several dropped items, although the browser takes them back', async () => {
  const { picked, failed } = await fromDrop(
    transfer([
      { entry: folderEntry('/en-US', [folderEntry('/en-US/iphone', [fileEntry('/en-US/iphone/a.png')])]) },
      { entry: fileEntry('/b.png') },
      { file: new File(['x'], 'c.png') },
      { kind: 'string' },
    ]),
  );
  expect(paths(picked)).toEqual(['b.png', 'c.png', 'en-US/iphone/a.png']);
  expect(failed).toEqual([]);
});

it('reads a folder until the browser lists nothing more', async () => {
  const entries = Array.from({ length: 250 }, (_, i) => fileEntry(`/shots/${i}.png`));
  const { picked } = await fromDrop(transfer([{ entry: folderEntry('/shots', entries) }]));
  expect(picked).toHaveLength(250);
  expect(new Set(paths(picked)).size).toBe(250);
});

it('reports what could not be opened and keeps the rest', async () => {
  const { picked, failed } = await fromDrop(
    transfer([
      { entry: folderEntry('/shots', [lockedEntry('/shots/a.png'), fileEntry('/shots/b.png')]) },
      { entry: folderEntry('/gone', [fileEntry('/gone/c.png')], true) },
      {},
    ]),
  );
  expect(paths(picked)).toEqual(['gone/c.png', 'shots/b.png']);
  expect(failed).toEqual(['shots/a.png', 'gone', 'Dropped item without a name']);
});

it('finds nothing in an empty folder', async () => {
  expect(await fromDrop(transfer([{ entry: folderEntry('/empty', []) }]))).toEqual({
    picked: [],
    failed: [],
  });
});
