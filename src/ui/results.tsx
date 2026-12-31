// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_LOCALE } from './locale.ts';
import { FileResult, type FileResultProps } from './file-result.tsx';
import { FindingItem } from './finding-item.tsx';
import type { FileEntry } from './state.ts';
import { formatCount } from './text.ts';
import type { View } from './view.ts';

interface Props extends Pick<FileResultProps, 'onLocale' | 'onGroup'> {
  entries: FileEntry[];
  view: View;
}

export function Results({ entries, view, onLocale, onGroup }: Props) {
  if (view.phase === 'needs-input') return null;
  const locales = [...new Set([DEFAULT_LOCALE, ...view.locales.map(({ locale }) => locale)])];
  return (
    <section class="results" aria-labelledby="results-heading">
      <h2 id="results-heading">Results</h2>
      {view.setFindings.length > 0 && (
        <section key="set" class="panel" aria-labelledby="set-heading">
          <h3 id="set-heading">Whole set</h3>
          <ul class="findings">
            {view.setFindings.map((finding, index) => (
              <FindingItem
                key={index}
                finding={finding}
                about={entries.filter(({ id }) => finding.itemIds.includes(id))}
              />
            ))}
          </ul>
        </section>
      )}
      {view.locales.map(({ locale, groups }) => (
        <section key={`locale ${locale}`} class="panel" aria-labelledby={`locale-${locale}`}>
          <h3 id={`locale-${locale}`}>Locale: {locale}</h3>
          {groups.map(({ group, files }) => (
            <section key={group?.id ?? ''} class="group">
              <h4>
                {group?.label ?? 'No display group'} <span class="muted">({formatCount(files.length, 'file')})</span>
              </h4>
              <ul class="files">
                {files.map((file) => (
                  <FileResult
                    key={file.entry.id}
                    file={file}
                    locales={locales}
                    onLocale={onLocale}
                    onGroup={onGroup}
                  />
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
    </section>
  );
}
