// SPDX-License-Identifier: Apache-2.0
import type { Finding, Severity } from '../contracts/index.ts';
import type { FileEntry } from './state.ts';
import { formatCount } from './text.ts';

const SEVERITY_LABELS: Record<Severity, string> = { error: 'Error', warning: 'Warning', info: 'Info' };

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
        <strong class="severity">{SEVERITY_LABELS[severity]}</strong> {message}
      </p>
      <p>
        <strong>Fix:</strong> {fix}
      </p>
      {about?.length === 0 && <p class="muted">Concerns the whole set</p>}
      {about && about.length > 0 && (
        // Long lists start closed, so that they don't push the other results away.
        <details open={about.length <= 20}>
          <summary>{formatCount(about.length, 'file')}</summary>
          <ul class="paths">
            {about.map(({ id, path }) => (
              <li key={id}>
                <bdi class="path">{path}</bdi>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p class="muted">
        {sourceUrl === null ? (
          'Not an Apple rule'
        ) : (
          // In a new tab, because leaving this page clears the results.
          <a href={sourceUrl} target="_blank" rel="noreferrer">
            Apple’s specification (opens in a new tab)
          </a>
        )}
      </p>
    </li>
  );
}
