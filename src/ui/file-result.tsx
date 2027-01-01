// SPDX-License-Identifier: Apache-2.0
import { useState } from 'preact/hooks';
import { formatSize } from '../engine/index.ts';
import { FilePath } from './file-path.tsx';
import { FindingItem } from './finding-item.tsx';
import { DEFAULT_LOCALE, normalizeLocale } from './locale.ts';
import type { FileView } from './view.ts';

/** Not a possible locale, so it can stand for typing one. */
const OTHER = '';

export interface FileResultProps {
  file: FileView;
  /** Offered in the locale control. */
  locales: string[];
  /** A control of the file got the focus or was changed. Safari gives no focus to a control that is clicked. */
  onUse(id: string): void;
  /** `controlId` gets the focus back if the file moves to another section. */
  onLocale(id: string, locale: string | null, controlId: string): void;
  onGroup(id: string, groupId: string | null, controlId: string): void;
}

export function FileResult({ file, locales, onUse, onLocale, onGroup }: FileResultProps) {
  const { entry, findings, choices } = file;
  const facts = entry.probe?.ok ? entry.probe.facts : null;
  return (
    <li class="file" onFocusIn={() => onUse(entry.id)} onChange={() => onUse(entry.id)}>
      <p class="file-name">
        <FilePath path={entry.path} />
        <span class="muted">
          {facts && ` ${formatSize(facts.size)}`}
          {findings.length === 0 && ' · No findings'}
        </span>
      </p>
      <div class="controls">
        {choices.length > 1 && <GroupControl file={file} onGroup={onGroup} />}
        <LocaleControl file={file} locales={locales} onLocale={onLocale} />
      </div>
      {findings.length > 0 && (
        <ul class="findings">
          {findings.map((finding) => (
            <FindingItem key={finding.ruleId} finding={finding} />
          ))}
        </ul>
      )}
    </li>
  );
}

function GroupControl({ file, onGroup }: Pick<FileResultProps, 'file' | 'onGroup'>) {
  const { entry, choices } = file;
  const controlId = `group-of-${entry.id}`;
  const chosen = choices.some(({ id }) => id === entry.groupOverride) ? entry.groupOverride : null;
  return (
    <div class="control">
      <label for={controlId}>Display group</label>
      <select
        id={controlId}
        aria-label={`Display group of ${entry.path}`}
        value={chosen ?? ''}
        onChange={(event) => onGroup(entry.id, event.currentTarget.value || null, controlId)}
      >
        <option value="">Not chosen (fits {choices.length})</option>
        {choices.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

function LocaleControl({ file, locales, onLocale }: Pick<FileResultProps, 'file' | 'locales' | 'onLocale'>) {
  const { entry, locale } = file;
  const [isTyping, setIsTyping] = useState(false);
  const [problem, setProblem] = useState('');
  const controlId = `locale-of-${entry.id}`;
  const options = locales.includes(entry.folderLocale) ? locales : [...locales, entry.folderLocale];

  function choose(chosen: string): void {
    setIsTyping(false);
    setProblem('');
    onLocale(entry.id, chosen === entry.folderLocale ? null : chosen, controlId);
  }

  return (
    <div class="control">
      <label for={controlId}>Locale</label>
      <select
        id={controlId}
        aria-label={`Locale of ${entry.path}`}
        value={isTyping ? OTHER : locale}
        onChange={({ currentTarget: { value } }) => {
          if (value === OTHER) setIsTyping(true);
          else choose(value);
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
        <option value={OTHER}>Another locale…</option>
      </select>
      {isTyping && (
        <form
          class="other-locale"
          onSubmit={(event) => {
            event.preventDefault();
            const text = String(new FormData(event.currentTarget).get('locale'));
            const typed = text.trim().toLowerCase() === DEFAULT_LOCALE ? DEFAULT_LOCALE : normalizeLocale(text);
            if (typed) choose(typed);
            else setProblem('Enter a locale code such as fr-FR or ja.');
          }}
        >
          <label for={`${controlId}-text`}>Locale code</label>
          <input
            id={`${controlId}-text`}
            name="locale"
            autocomplete="off"
            aria-invalid={problem !== ''}
            aria-describedby={problem ? `${controlId}-problem` : undefined}
          />
          <button type="submit">Set locale</button>
          {problem && (
            <p id={`${controlId}-problem`} class="problem" role="alert">
              {problem}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
