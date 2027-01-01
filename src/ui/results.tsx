// SPDX-License-Identifier: Apache-2.0
import { useRef } from 'preact/hooks';
import type { Finding } from '../contracts/index.ts';
import { DEFAULT_LOCALE } from './locale.ts';
import { FileResult, type FileResultProps } from './file-result.tsx';
import { FindingItem } from './finding-item.tsx';
import { LongList } from './long-list.tsx';
import { Counts } from './severity.tsx';
import type { FileEntry } from './state.ts';
import { formatCount } from './text.ts';
import { countFindings, type FileView, type View } from './view.ts';

/** With more files than this, the ones without findings start closed, so that the others stand out. */
const MANY_FILES = 20;
/** With more notes about the set than this, they start closed. A missing locale can cause dozens. */
const MANY_NOTES = 3;

interface Props extends Pick<FileResultProps, 'onLocale' | 'onGroup'> {
  entries: FileEntry[];
  view: View;
}

export function Results({ entries, view, onLocale, onGroup }: Props) {
  /** The ID of the file that was used last. It stays on the page when it moves down a long list. */
  const inUse = useRef<string | null>(null);
  if (view.phase === 'needs-input') return null;
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const locales = [...new Set([DEFAULT_LOCALE, ...view.locales.map(({ locale }) => locale)])];
  const listFiles = (files: FileView[]) => (
    <LongList class="files" items={files} isInUse={({ entry }) => entry.id === inUse.current}>
      {(file) => (
        <FileResult
          key={file.entry.id}
          file={file}
          locales={locales}
          onUse={(id) => (inUse.current = id)}
          onLocale={onLocale}
          onGroup={onGroup}
        />
      )}
    </LongList>
  );
  const listFindings = (findings: Finding[]) => (
    <ul class="findings">
      {findings.map((finding, index) => (
        <FindingItem
          key={index}
          finding={finding}
          about={finding.itemIds.flatMap((id) => byId.get(id) ?? [])}
        />
      ))}
    </ul>
  );
  const notes = view.setFindings.filter(({ severity }) => severity === 'info');
  const problems = view.setFindings.filter(({ severity }) => severity !== 'info');
  return (
    <section class="results" aria-labelledby="results-heading">
      <h2 id="results-heading">Results</h2>
      {view.setFindings.length > 0 && (
        <section key="set" class="panel" aria-labelledby="set-heading">
          <h3 id="set-heading">Whole set</h3>
          {problems.length > 0 && listFindings(problems)}
          {notes.length > MANY_NOTES ? (
            <details key="notes">
              <summary>{notes.length} info findings</summary>
              {listFindings(notes)}
            </details>
          ) : (
            notes.length > 0 && listFindings(notes)
          )}
        </section>
      )}
      {view.locales.map(({ locale, groups }) => (
        <section key={`locale ${locale}`} class="panel" aria-labelledby={`locale-${locale}`}>
          <div class="locale-heading">
            <h3 id={`locale-${locale}`}>Locale: {locale}</h3>
            <Counts
              counts={countFindings(groups.flatMap(({ files }) => files.flatMap(({ findings }) => findings)))}
              hideZero
            />
          </div>
          {groups.map(({ group, files }) => {
            const isClean = ({ findings }: FileView) => view.total > MANY_FILES && findings.length === 0;
            const clean = files.filter(isClean);
            const shown = files.filter((file) => !isClean(file));
            return (
              <section key={group?.id ?? ''} class="group">
                <h4>
                  {group?.label ?? 'No display group'}{' '}
                  <span class="muted">({formatCount(files.length, 'file')})</span>
                </h4>
                {shown.length > 0 && listFiles(shown)}
                {clean.length > 0 && (
                  <details key="clean">
                    <summary>{formatCount(clean.length, 'file')} without findings</summary>
                    {listFiles(clean)}
                  </details>
                )}
              </section>
            );
          })}
        </section>
      ))}
    </section>
  );
}
