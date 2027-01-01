// SPDX-License-Identifier: Apache-2.0
import type { Finding } from '../contracts/index.ts';
import { FilePath } from './file-path.tsx';
import { LongList } from './long-list.tsx';
import { SeverityIcon } from './severity.tsx';
import type { FileEntry } from './state.ts';
import { escapeHidden, formatCount, SEVERITY_LABELS } from './text.ts';

interface Props {
  finding: Finding;
  /** For a finding about the set: the files it names. Leave it out below the file itself. */
  about?: FileEntry[];
}

export function FindingItem({ finding, about }: Props) {
  const { severity, message, fix, sourceUrl } = finding;
  return (
    <li class={`finding ${severity}`}>
      <p>
        <strong class="severity">
          <SeverityIcon severity={severity} /> {SEVERITY_LABELS[severity]}
        </strong>{' '}
        {/* It can quote the extension of a file, which is no more trusted than its name. */}
        {escapeHidden(message)}
      </p>
      <p>
        <strong>Fix:</strong> {escapeHidden(fix)}
      </p>
      {about?.length === 0 && <p class="muted">Concerns the whole set</p>}
      {about && about.length > 0 && (
        // Long lists start closed, so that they don't push the other results away.
        <details open={about.length <= 20}>
          <summary>{formatCount(about.length, 'file')}</summary>
          <LongList class="paths" items={about}>
            {({ id, path }) => (
              <li key={id}>
                <FilePath path={path} />
              </li>
            )}
          </LongList>
        </details>
      )}
      <p class="muted">
        {sourceUrl === null ? (
          'Not an Apple rule'
        ) : (
          // In a new tab, because leaving this page clears the results.
          <a class="source" href={sourceUrl} target="_blank" rel="noreferrer">
            Apple’s specification (opens in a new tab)
          </a>
        )}
      </p>
    </li>
  );
}
