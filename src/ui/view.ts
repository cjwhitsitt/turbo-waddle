// SPDX-License-Identifier: Apache-2.0
import type { DisplayGroup, Finding, MediaItem, RulesData, Severity } from '../contracts/index.ts';
import { assignedGroup, matchingGroups, validate } from '../engine/index.ts';
import { DEFAULT_LOCALE } from './locale.ts';
import type { AppState, FileEntry } from './state.ts';

export interface FileView {
  entry: FileEntry;
  locale: string;
  group: DisplayGroup | null;
  /** Offer a group control when there is more than one. */
  choices: DisplayGroup[];
  findings: Finding[];
}

export interface View {
  phase: 'needs-input' | 'checking' | 'done' | 'stopped';
  /** Only files that were checked. In each group, those with the worst findings come first. */
  locales: { locale: string; groups: { group: DisplayGroup | null; files: FileView[] }[] }[];
  /** Worst first. Filled only when the phase is 'done', because one more file can change them all. */
  setFindings: Finding[];
  counts: Record<Severity, number>;
  checked: number;
  total: number;
  /** Paths of files without a result. */
  notChecked: string[];
  rulesStale: boolean;
}

const SEVERITY_ORDER: Severity[] = ['error', 'warning', 'info'];
const MS_PER_DAY = 86_400_000;

/** A local date as YYYY-MM-DD. */
export function formatDate(date: Date): string {
  const pad = (value: number, length: number) => String(value).padStart(length, '0');
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

/** Sorts the worst first. */
export function compareSeverity(a: { severity: Severity }, b: { severity: Severity }): number {
  return SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
}

export function countFindings(findings: { severity: Severity }[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const { severity } of findings) counts[severity] += 1;
  return counts;
}

/** Everything that the page shows, worked out from the state alone. */
export function buildView(state: AppState, rules: RulesData, today: string): View {
  const { platforms, entries } = state;
  const phase = phaseOf(state);
  const files: FileView[] = [];
  let setFindings: Finding[] = [];

  if (phase !== 'needs-input') {
    const items: MediaItem[] = [];
    const byId = new Map<string, FileView>();
    for (const entry of entries) {
      if (!entry.probe) continue;
      const { id, path, bytes, groupOverride, probe } = entry;
      const locale = entry.localeOverride ?? entry.folderLocale;
      const item = { id, path, bytes, locale, groupOverride, probe };
      const file = {
        entry,
        locale,
        group: assignedGroup(item, platforms, rules),
        choices: matchingGroups(item, platforms, rules),
        findings: [],
      };
      items.push(item);
      files.push(file);
      byId.set(id, file);
    }

    const findings = validate(items, platforms, rules, today);
    for (const finding of findings) {
      if (isSetFinding(finding)) continue;
      for (const id of finding.itemIds) byId.get(id)?.findings.push(finding);
    }
    if (phase === 'done') {
      setFindings = findings.filter(isSetFinding).sort(compareSeverity);
    }
  }

  const notChecked = entries.filter(({ probe }) => !probe).map(({ path }) => path);
  return {
    phase,
    locales: groupFiles(files, rules),
    setFindings,
    counts: countFindings([...files.flatMap((file) => file.findings), ...setFindings]),
    checked: entries.length - notChecked.length,
    total: entries.length,
    notChecked,
    rulesStale: Date.parse(today) - Date.parse(rules.retrieved) > rules.staleAfterDays * MS_PER_DAY,
  };
}

const isSetFinding = ({ ruleId }: Finding): boolean => ruleId.startsWith('set.');

function phaseOf({ platforms, entries, checker }: AppState): View['phase'] {
  if (platforms.length === 0 || entries.length === 0) return 'needs-input';
  if (checker === 'stopped') return 'stopped';
  return entries.every(({ probe }) => probe) ? 'done' : 'checking';
}

/** The place of a file by its worst finding. A file without findings comes last. */
const rankOf = ({ findings }: FileView): number =>
  Math.min(SEVERITY_ORDER.length, ...findings.map(({ severity }) => SEVERITY_ORDER.indexOf(severity)));

/** The default locale first and the others by name. Groups in rules order, then files with none. */
function groupFiles(files: FileView[], rules: RulesData): View['locales'] {
  const names = [...new Set(files.map(({ locale }) => locale))].sort(
    (a, b) => Number(b === DEFAULT_LOCALE) - Number(a === DEFAULT_LOCALE) || (a < b ? -1 : 1),
  );
  return names.map((locale) => {
    const inLocale = files.filter((file) => file.locale === locale).sort((a, b) => rankOf(a) - rankOf(b));
    const groups = [...rules.groups, null]
      .map((group) => ({ group, files: inLocale.filter((file) => file.group === group) }))
      .filter((section) => section.files.length > 0);
    return { locale, groups };
  });
}
