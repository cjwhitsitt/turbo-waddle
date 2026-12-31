// SPDX-License-Identifier: Apache-2.0
import type { Finding, Platform, RulesData, Severity } from '../contracts/index.ts';
import type { AppState } from './state.ts';
import { formatCount, formatCounts, formatLongDate, NO_PROBLEMS, SCOPE, SEVERITY_LABELS } from './text.ts';
import { compareSeverity, countFindings, type View } from './view.ts';

export interface Report {
  formatVersion: 1;
  /** What the checks don't cover, so that an empty list of findings isn't misread. */
  scope: string;
  /** False if checking stopped early. The set as a whole was not checked then. */
  complete: boolean;
  rulesRetrieved: string;
  platforms: { id: Platform; label: string }[];
  /** Worst first. */
  findings: {
    ruleId: string;
    severity: Severity;
    /** Empty if the finding concerns the whole set. */
    files: { path: string; locale: string }[];
    message: string;
    fix: string;
    /** Null if it is not an Apple rule. */
    sourceUrl: string | null;
  }[];
  notChecked: string[];
}

type ReportFinding = Report['findings'][number];

export function buildReport(state: AppState, view: View, rules: RulesData): Report {
  const files = view.locales.flatMap(({ groups }) => groups.flatMap((group) => group.files));
  const describe = ({ ruleId, severity, itemIds, message, fix, sourceUrl }: Finding): ReportFinding => ({
    ruleId,
    severity,
    files: files
      .filter(({ entry }) => itemIds.includes(entry.id))
      .map(({ entry, locale }) => ({ path: entry.path, locale })),
    message,
    fix,
    sourceUrl,
  });
  return {
    formatVersion: 1,
    scope: SCOPE,
    complete: view.phase === 'done',
    rulesRetrieved: rules.retrieved,
    platforms: rules.platforms.filter(({ id }) => state.platforms.includes(id)),
    findings: [...view.setFindings, ...files.flatMap((file) => file.findings)].sort(compareSeverity).map(describe),
    notChecked: view.notChecked,
  };
}

/**
 * Characters in a file name that could hide or reorder the text around them: controls, line
 * breaks, invisible characters, bidirectional controls and broken surrogate pairs.
 */
const HIDDEN = /[\p{Cc}\p{Cs}\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/gu;

const toEscape = (character: string): string =>
  `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`;

export function toJson(report: Report): string {
  // Reading the file gives the original characters back. The only raw line breaks are the layout's.
  const json = JSON.stringify(report, null, 2);
  return `${json.replace(HIDDEN, (character) => (character === '\n' ? character : toEscape(character)))}\n`;
}

/**
 * Text for a place where Markdown is read. Messages can quote the extension of a file, so they
 * are no more trusted than its name.
 */
export function escapeText(text: string): string {
  return (
    text
      .trim()
      .replace(HIDDEN, toEscape)
      .replace(/[\\`*_[\]<>#~|&$]/g, '\\$&')
      // At the start of a line these would make a list or a heading.
      .replace(/^[-+=]/, '\\$&')
      .replace(/^(\d+)([.)])/, '$1\\$2')
      // Some sites make links from plain addresses and @names, even after a backslash. A word
      // joiner, which is invisible, stops that.
      .replace(/:(?=\S)|www(?=\.)|@/gi, '$&\u2060')
      .replaceAll('@', '\u2060@')
  );
}

/** A file name as code, where nothing in it is Markdown, HTML, a link or a mention. */
export function codeSpan(text: string): string {
  const shown = text.replace(HIDDEN, toEscape);
  const longest = Math.max(0, ...Array.from(shown.matchAll(/`+/g), ([run]) => run.length));
  const fence = '`'.repeat(longest + 1);
  // One space on each side is removed again when the Markdown is read.
  const space = /^[` ]|[` ]$/.test(shown) ? ' ' : '';
  return `${fence}${space}${shown}${space}${fence}`;
}

export function toMarkdown(report: Report): string {
  const counts = countFindings(report.findings);
  const lines = ['# App Store screenshot report', ''];
  if (!report.complete) {
    lines.push('**Checking stopped early, so this report is incomplete.** The set as a whole was not checked.', '');
  } else if (counts.error === 0) {
    lines.push(`**${NO_PROBLEMS}.**`, '');
  }
  lines.push(
    SCOPE,
    '',
    `- Found: ${formatCounts(counts)}`,
    `- Platforms: ${report.platforms.map(({ label }) => escapeText(label)).join(', ')}`,
    `- Rules last checked on ${formatLongDate(report.rulesRetrieved)}`,
  );

  if (report.findings.length > 0) {
    lines.push('', '## Findings');
    for (const finding of mergeSame(report.findings)) lines.push('', ...describeFinding(finding));
  }
  if (report.notChecked.length > 0) {
    lines.push('', `## ${formatCount(report.notChecked.length, 'file')} not checked`, '');
    lines.push(...report.notChecked.map((path) => `- ${codeSpan(path)}`));
  }
  return `${lines.join('\n')}\n`;
}

/** Lists files with exactly the same problem together. */
function mergeSame(findings: ReportFinding[]): ReportFinding[] {
  const merged = new Map<string, ReportFinding>();
  for (const finding of findings) {
    const { files, ...problem } = finding;
    const key = JSON.stringify(problem);
    merged.set(key, { ...problem, files: [...(merged.get(key)?.files ?? []), ...files] });
  }
  return [...merged.values()];
}

function describeFinding({ ruleId, severity, files, message, fix, sourceUrl }: ReportFinding): string[] {
  const source = sourceUrl === null ? 'Not an Apple rule' : `[Apple’s specification](<${sourceUrl}>)`;
  return [
    `- **${SEVERITY_LABELS[severity]}:** ${escapeText(message)}`,
    `  - Fix: ${escapeText(fix)}`,
    `  - Rule: ${codeSpan(ruleId)}. ${source}`,
    ...(files.length === 0
      ? ['  - Concerns the whole set']
      : [
          `  - ${formatCount(files.length, 'file')}:`,
          ...files.map(({ path, locale }) => `    - ${codeSpan(path)} (locale: ${escapeText(locale)})`),
        ]),
  ];
}
