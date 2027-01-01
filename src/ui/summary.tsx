// SPDX-License-Identifier: Apache-2.0
import { missingInput } from './announcement.ts';
import { FilePath } from './file-path.tsx';
import { LongList } from './long-list.tsx';
import { Counts } from './severity.tsx';
import type { AppState } from './state.ts';
import { formatCount, NO_PROBLEMS, SCOPE } from './text.ts';
import type { View } from './view.ts';

interface Props {
  state: AppState;
  view: View;
  onExport(format: 'json' | 'markdown'): void;
  onClear(): void;
}

export function Summary({ state, view, onExport, onClear }: Props) {
  const current = state.entries.find(({ id }) => id === state.currentId);
  return (
    <section class="panel summary" aria-labelledby="summary-heading">
      <h2 id="summary-heading">Summary</h2>
      {state.checker === 'stopped' && <Stopped current={current?.path} notChecked={view.notChecked} />}
      {view.phase === 'needs-input' && (
        <>
          {view.total > 0 && <p>{formatCount(view.total, 'file')} added.</p>}
          <ul class="missing">
            {missingInput(state).map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </>
      )}
      {view.phase === 'checking' && (
        <>
          <p>
            <label for="progress">
              Checked {view.checked} of {formatCount(view.total, 'file')}
            </label>
          </p>
          <progress id="progress" max={view.total} value={view.checked} />
        </>
      )}
      {view.phase === 'done' && view.counts.error === 0 && <p class="verdict">{NO_PROBLEMS}</p>}
      {view.phase !== 'needs-input' && <Counts counts={view.counts} />}
      {view.phase === 'done' && (
        <p class="muted">
          Checked {formatCount(view.total, 'file')}. {SCOPE}
        </p>
      )}
      {view.total > 0 && (
        <div class="actions">
          {(view.phase === 'done' || view.phase === 'stopped') && (
            <>
              <button type="button" onClick={() => onExport('markdown')}>
                Download Markdown report
              </button>
              <button type="button" onClick={() => onExport('json')}>
                Download JSON report
              </button>
            </>
          )}
          <button type="button" onClick={onClear}>
            Clear all
          </button>
        </div>
      )}
    </section>
  );
}

function Stopped({ current, notChecked }: { current: string | undefined; notChecked: string[] }) {
  return (
    <div class="notice">
      <h3>Checking stopped</h3>
      <p>
        {current === undefined ? (
          'The part of this page that reads files stopped working. Reload the page to check files again.'
        ) : (
          <>
            This page could not finish reading <FilePath path={current} />. Reload the page, then add
            your files again without this one.
          </>
        )}
      </p>
      {notChecked.length > 0 && (
        <>
          <p>{formatCount(notChecked.length, 'file')} not checked:</p>
          <LongList class="paths" items={notChecked}>
            {(path) => (
              <li key={path}>
                <FilePath path={path} />
              </li>
            )}
          </LongList>
        </>
      )}
    </div>
  );
}
