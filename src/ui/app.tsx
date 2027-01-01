// SPDX-License-Identifier: Apache-2.0
import { useLayoutEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import type { ProbeResult } from '../contracts/index.ts';
import { appStoreRules as rules } from '../rules-data/index.ts';
import { type Checker, startChecker } from '../worker/client.ts';
import { announcement } from './announcement.ts';
import { download } from './download.ts';
import { DropZone } from './drop-zone.tsx';
import type { Intake } from './intake.ts';
import { localeFromPath } from './locale.ts';
import { PlatformPicker } from './platform-picker.tsx';
import { buildReport, toJson, toMarkdown } from './report.ts';
import { Results } from './results.tsx';
import { type Action, type FileEntry, INITIAL_STATE, reduce, replacedIds } from './state.ts';
import { Summary } from './summary.tsx';
import { formatLongDate } from './text.ts';
import { buildView, formatDate } from './view.ts';

/** Results can arrive faster than the page can be drawn, so it is drawn once for all of these. */
const COLLECT_MS = 50;
/** Each time, everything is worked out again. With very many files, that has to happen less often. */
const COLLECT_MS_PER_FILE = 0.01;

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

  /** Counts changes of a platform, group or locale. */
  const choices = useRef(0);

  // Before the first paint, so that the worker loads with the page.
  useLayoutEffect(() => {
    let probes = new Map<string, ProbeResult>();
    let startedId: string | null = null;
    let isWaiting = false;
    function flush(): void {
      isWaiting = false;
      if (probes.size > 0) dispatch({ type: 'probed', probes });
      if (startedId !== null && !probes.has(startedId)) dispatch({ type: 'started', id: startedId });
      probes = new Map();
      startedId = null;
    }
    function flushSoon(): void {
      if (isWaiting) return;
      isWaiting = true;
      setTimeout(flush, Math.max(COLLECT_MS, latest.current.length * COLLECT_MS_PER_FILE));
    }
    checker.current = startChecker({
      onReady: () => {
        dispatch({ type: 'checker', status: 'ready' });
        document.documentElement.dataset.ready = '';
      },
      onStart: (id) => {
        startedId = id;
        flushSoon();
      },
      onResult: (id, probe) => {
        probes.set(id, probe);
        flushSoon();
      },
      onStopped: () => {
        flush();
        dispatch({ type: 'checker', status: 'stopped' });
      },
    });
  }, []);

  useLayoutEffect(() => {
    if (refocus.current === null) return;
    const control = document.getElementById(refocus.current);
    // It can't have the focus in a list that is closed.
    const list = control?.closest('details');
    if (list) list.open = true;
    control?.focus();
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

  /** For what the user chooses. It is announced even if the counts stay the same. */
  function change(action: Action, controlId: string | null = null): void {
    refocus.current = controlId;
    choices.current += 1;
    dispatch(action);
  }

  function exportReport(format: 'json' | 'markdown'): void {
    const report = buildReport(state, view, rules);
    if (format === 'json') download('media-validator-report.json', 'application/json', toJson(report));
    else download('media-validator-report.md', 'text/markdown', toMarkdown(report));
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
    <div class="page">
      <header>
        <h1>Media Validator</h1>
        <p>
          Checks App Store screenshots before you upload them. Your files stay on this device. App
          previews (videos) are not checked yet.
        </p>
        <p class="muted">
          Rules last checked on <time dateTime={rules.retrieved}>{formatLongDate(rules.retrieved)}</time>
        </p>
      </header>
      <main>
        {view.rulesStale && (
          <p key="stale" class="notice">
            These rules may be out of date. They were last compared with Apple’s pages more than{' '}
            {rules.staleAfterDays} days ago.
          </p>
        )}
        <PlatformPicker
          platforms={rules.platforms}
          selected={state.platforms}
          onChange={(platforms) => change({ type: 'platforms', platforms })}
        />
        <DropZone chooseFiles={chooseFiles} notice={notice} onAdd={add} />
        <Summary state={state} view={view} onExport={exportReport} onClear={clear} />
        <Results
          entries={state.entries}
          view={view}
          onLocale={(id, locale, controlId) => change({ type: 'locale', id, locale }, controlId)}
          onGroup={(id, groupId, controlId) => change({ type: 'group', id, groupId }, controlId)}
        />
      </main>
      <footer class="muted">
        <p>Media Validator is not affiliated with Apple or endorsed by it.</p>
      </footer>
      {/* Screen readers announce a new paragraph even if its text is the same as before. */}
      <div role="status" class="visually-hidden">
        <p key={choices.current}>
          {notice && `${notice} `}
          {announcement(state, view)}
        </p>
      </div>
    </div>
  );
}
