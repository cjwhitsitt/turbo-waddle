// SPDX-License-Identifier: Apache-2.0

export interface Picked {
  path: string;
  file: File;
}

export interface Intake {
  picked: Picked[];
  /** Files and folders that could not be opened. */
  failed: string[];
}

/** Browsers give relative paths. This makes sure that nothing else gets into a report. */
function cleanPath(path: string): string {
  const windows = /^[a-z]:[\\/]/i.test(path);
  const relative = windows ? path.slice(2).replaceAll('\\', '/') : path;
  return relative
    .split('/')
    .filter((part) => part !== '' && part !== '.' && part !== '..')
    .join('/');
}

const { compare } = new Intl.Collator('en', { numeric: true });

/** Browsers list a folder in different orders. */
function inOrder(picked: Picked[]): Picked[] {
  return picked.sort((a, b) => compare(a.path, b.path));
}

/** The files chosen with a file or folder button. */
export function fromInput(files: FileList): Intake {
  const picked = Array.from(files, (file) => ({
    path: cleanPath(file.webkitRelativePath || file.name),
    file,
  }));
  return { picked: inOrder(picked), failed: [] };
}

/** The dropped files, and those in dropped folders at any depth. */
export async function fromDrop(data: DataTransfer): Promise<Intake> {
  // The browser empties `data` after the event, so take everything out before the first await.
  const sources = Array.from(data.items)
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry() ?? item.getAsFile());

  const intakes = await Promise.all(
    sources.map((source): Intake | Promise<Intake> => {
      if (!source) return { picked: [], failed: ['Dropped item without a name'] };
      if (!('fullPath' in source)) {
        return { picked: [{ path: cleanPath(source.name), file: source }], failed: [] };
      }
      return readEntry(source);
    }),
  );
  const { picked, failed } = merge(intakes);
  return { picked: inOrder(picked), failed };
}

function merge(intakes: Intake[]): Intake {
  return {
    picked: intakes.flatMap((intake) => intake.picked),
    failed: intakes.flatMap((intake) => intake.failed),
  };
}

async function readEntry(entry: FileSystemEntry): Promise<Intake> {
  const path = cleanPath(entry.fullPath);
  if (entry.isDirectory) return readFolder(entry as FileSystemDirectoryEntry, path);
  try {
    const file = await new Promise<File>((resolve, reject) => {
      (entry as FileSystemFileEntry).file(resolve, reject);
    });
    return { picked: [{ path, file }], failed: [] };
  } catch {
    return { picked: [], failed: [path] };
  }
}

async function readFolder(folder: FileSystemDirectoryEntry, path: string): Promise<Intake> {
  const intakes: Intake[] = [];
  try {
    const reader = folder.createReader();
    for (;;) {
      // A browser may list only part of a folder each time. An empty list means the end.
      const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      if (entries.length === 0) break;
      for (const intake of await Promise.all(entries.map(readEntry))) intakes.push(intake);
    }
  } catch {
    intakes.push({ picked: [], failed: [path] });
  }
  return merge(intakes);
}
