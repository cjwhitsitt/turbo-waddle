// SPDX-License-Identifier: Apache-2.0
import { useLayoutEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { appStoreRules as rules } from '../rules-data/index.ts';
import { type Checker, startChecker } from '../worker/client.ts';
import { DropZone } from './drop-zone.tsx';
import type { Intake } from './intake.ts';
import { localeFromPath } from './locale.ts';
import { PlatformPicker } from './platform-picker.tsx';
import { Results } from './results.tsx';
import { type Action, type FileEntry, INITIAL_STATE, reduce, replacedIds } from './state.ts';
import { Summary } from './summary.tsx';
import { buildView, formatDate } from './view.ts';

/** Results can arrive faster than the page can be drawn, so it is drawn once for all of these. */
const COLLECT_MS = 50;

let lastId = 0;

function createEntry(path: string, bytes: number, probe: FileEntry['probe']): FileEntry {
  lastId += 1;
  return {
    id: `file-${lastId}`,
    path,
    bytes,
    folderLocale: localeFromPath(path),
    localeOverride: null,
    groupOverride: null,
    probe,
  };
}

export function App() {
  const [state, dispatch] = useReducer(reduce, INITIAL_STATE);
  const [notice, setNotice] = useState('');
  const checker = useRef<Checker | null>(null);
  /** Counts how often the files were cleared. */
  const clears = useRef(0);
  const chooseFiles = useRef<HTMLButtonElement>(null);
  /** The ID of a control that may move to another section, where it would lose the focus. */
  const refocus = useRef<string | null>(null);

  // Before the first paint, so that the worker loads with the page.
  useLayoutEffect(() => {
    let collected: Action[] = [];
    function collect(action: Action): void {
      if (collected.length === 0) {
        setTimeout(() => {
          const actions = collected;
          collected = [];
          for (const each of actions) dispatch(each);
        }, COLLECT_MS);
      }
      collected.push(action);
    }
    checker.current = startChecker({
      onReady: () => {
        dispatch({ type: 'checker', status: 'ready' });
        document.documentElement.dataset.ready = '';
      },
      onStart: (id) => collect({ type: 'started', id }),
      onResult: (id, probe) => collect({ type: 'probed', id, probe }),
      onStopped: () => collect({ type: 'checker', status: 'stopped' }),
    });
  }, []);

  useLayoutEffect(() => {
    if (refocus.current === null) return;
    document.getElementById(refocus.current)?.focus();
    refocus.current = null;
  });

  const today = formatDate(new Date());
  const view = useMemo(() => buildView(state, rules, today), [state, today]);

  // `add` waits for a folder to be listed, and the files may change in the meantime.
  const latest = useRef(state.entries);
  latest.current = state.entries;

  async function add(intake: Intake | Promise<Intake>): Promise<void> {
    const clearsBefore = clears.current;
    const { picked, failed } = await intake;
    // Cleared while a dropped folder was still being listed
    if (clears.current !== clearsBefore) return;

    // The same path can come twice, from two dropped folders with the same name.
    const files = new Map(picked.map(({ path, file }) => [path, file]));
    const added = [...files].map(([path, file]) => ({ entry: createEntry(path, file.size, null), file }));
    const unopened = failed.map((path) =>
      createEntry(path, 0, { ok: false, reason: 'corrupt', detail: 'It could not be opened.' }),
    );
    const entries = [...added.map(({ entry }) => entry), ...unopened];
    setNotice(entries.length === 0 ? 'There were no files in what you added.' : '');
    if (entries.length === 0) return;

    checker.current?.remove(replacedIds(latest.current, entries));
    dispatch({ type: 'added', entries });
    checker.current?.add(added.map(({ entry, file }) => ({ id: entry.id, file })));
  }

  function clear(): void {
    clears.current += 1;
    checker.current?.clear();
    dispatch({ type: 'clear' });
    setNotice('');
    // The button that was used disappears.
    chooseFiles.current?.focus();
  }

  return (
    <main class="page">
      <header>
        <h1>Media Validator</h1>
        <p>
          Checks App Store screenshots before you upload them. Your files stay on this device. App
          previews (videos) are not checked yet.
        </p>
      </header>
      <PlatformPicker
        platforms={rules.platforms}
        selected={state.platforms}
        onChange={(platforms) => dispatch({ type: 'platforms', platforms })}
      />
      <DropZone chooseFiles={chooseFiles} notice={notice} onAdd={add} />
      <Summary state={state} view={view} onClear={clear} />
      <Results
        entries={state.entries}
        view={view}
        onLocale={(id, locale, controlId) => {
          refocus.current = controlId;
          dispatch({ type: 'locale', id, locale });
        }}
        onGroup={(id, groupId, controlId) => {
          refocus.current = controlId;
          dispatch({ type: 'group', id, groupId });
        }}
      />
    </main>
  );
}
