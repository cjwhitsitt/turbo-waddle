// SPDX-License-Identifier: Apache-2.0
import { formatCount } from './text.ts';
import type { AppState } from './state.ts';
import type { View } from './view.ts';

interface Props {
  state: AppState;
  view: View;
  onClear(): void;
}

export function Summary({ state, view, onClear }: Props) {
  const current = state.entries.find(({ id }) => id === state.currentId);
  return (
    <section class="panel summary" aria-labelledby="summary-heading">
      <h2 id="summary-heading">Summary</h2>
      {state.checker === 'stopped' && <Stopped current={current?.path} notChecked={view.notChecked} />}
      {view.phase === 'needs-input' && (
        <>
          {view.total > 0 && <p>{formatCount(view.total, 'file')} added.</p>}
          <ul class="missing">
            {state.platforms.length === 0 && <li>Select at least one platform.</li>}
            {view.total === 0 && <li>Add screenshots.</li>}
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
      {view.phase === 'done' && <p>Checked {formatCount(view.total, 'file')}.</p>}
      {view.phase !== 'needs-input' && (
        <ul class="counts">
          <li>{formatCount(view.counts.error, 'error')}</li>
          <li>{formatCount(view.counts.warning, 'warning')}</li>
          <li>{view.counts.info} info</li>
        </ul>
      )}
      {view.total > 0 && (
        <button type="button" onClick={onClear}>
          Clear all
        </button>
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
            This page could not finish reading <bdi class="path">{current}</bdi>. Reload the page, then add
            your files again without this one.
          </>
        )}
      </p>
      {notChecked.length > 0 && (
        <>
          <p>{formatCount(notChecked.length, 'file')} not checked:</p>
          <ul class="paths">
            {notChecked.map((path) => (
              <li key={path}>
                <bdi class="path">{path}</bdi>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
