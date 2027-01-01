// SPDX-License-Identifier: Apache-2.0
import type { Platform, ProbeResult } from '../contracts/index.ts';

export interface FileEntry {
  /** Unique for the page's lifetime, never reused. */
  id: string;
  /** Relative: no leading '/', drive letter or '..'. */
  path: string;
  bytes: number;
  /** From the path, or 'default'. */
  folderLocale: string;
  localeOverride: string | null;
  /** Kept when its platform is deselected, in case it is selected again. */
  groupOverride: string | null;
  /** Null until it is checked. */
  probe: ProbeResult | null;
}

/** Holds facts and choices, never a file. So no change of a choice can read one again. */
export interface AppState {
  platforms: Platform[];
  entries: FileEntry[];
  checker: 'starting' | 'ready' | 'stopped';
  /** The file that is being read, or was when the checker stopped. */
  currentId: string | null;
}

export type Action =
  | { type: 'platforms'; platforms: Platform[] }
  | { type: 'added'; entries: FileEntry[] }
  | { type: 'started'; id: string }
  /** All that came in since the last time, by ID, so that the entries are copied only once. */
  | { type: 'probed'; probes: ReadonlyMap<string, ProbeResult> }
  | { type: 'locale'; id: string; locale: string | null }
  | { type: 'group'; id: string; groupId: string | null }
  | { type: 'checker'; status: 'ready' | 'stopped' }
  | { type: 'clear' };

export const INITIAL_STATE: AppState = {
  platforms: [],
  entries: [],
  checker: 'starting',
  currentId: null,
};

/**
 * The entries that new ones replace: those with the same path, and a folder that could not be
 * opened before but now can.
 */
export function replacedIds(entries: FileEntry[], added: FileEntry[]): string[] {
  const paths = new Set<string>();
  for (const { path } of added) {
    paths.add(path);
    for (let end = path.lastIndexOf('/'); end > 0; end = path.lastIndexOf('/', end - 1)) {
      paths.add(path.slice(0, end));
    }
  }
  return entries.filter(({ path }) => paths.has(path)).map(({ id }) => id);
}

export function reduce(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'platforms':
      return { ...state, platforms: action.platforms };
    case 'added': {
      const replaced = new Set(replacedIds(state.entries, action.entries));
      return {
        ...state,
        entries: [...state.entries.filter(({ id }) => !replaced.has(id)), ...action.entries],
        currentId: state.currentId !== null && replaced.has(state.currentId) ? null : state.currentId,
      };
    }
    case 'started':
      return { ...state, currentId: action.id };
    case 'probed':
      return {
        ...state,
        // An unknown ID changes nothing, as in `update`.
        entries: state.entries.map((entry) => {
          const probe = action.probes.get(entry.id);
          return probe ? { ...entry, probe } : entry;
        }),
        currentId: state.currentId !== null && action.probes.has(state.currentId) ? null : state.currentId,
      };
    case 'locale':
      return update(state, action.id, { localeOverride: action.locale });
    case 'group':
      return update(state, action.id, { groupOverride: action.groupId });
    case 'checker':
      return { ...state, checker: action.status };
    case 'clear':
      return { ...state, entries: [], currentId: null };
  }
}

/** An unknown ID changes nothing: the file was cleared or replaced in the meantime. */
function update(state: AppState, id: string, change: Partial<FileEntry>): AppState {
  return {
    ...state,
    entries: state.entries.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)),
  };
}
