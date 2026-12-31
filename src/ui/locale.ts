// SPDX-License-Identifier: Apache-2.0

export const DEFAULT_LOCALE = 'default';

/** ISO 639-1. Without this list, any folder with a two-letter name would be a locale. */
const LANGUAGES = new Set(
  `aa ab ae af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de
  dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id
  ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu
  lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu
  rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr
  ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu`.split(/\s+/),
);

/** The usual spelling of a locale, such as `pt-BR` for `PT_br`. Null if it isn't one. */
export function normalizeLocale(text: string): string | null {
  const match = /^([a-z]{2})(?:[-_]([a-z]{4}))?(?:[-_]([a-z]{2}|\d{3}))?$/i.exec(text.trim());
  const language = match?.[1]?.toLowerCase();
  if (!language || !LANGUAGES.has(language)) return null;
  const script = match?.[2];
  const parts = [
    language,
    script && script.charAt(0).toUpperCase() + script.slice(1).toLowerCase(),
    match?.[3]?.toUpperCase(),
  ];
  return parts.filter(Boolean).join('-');
}

/** The locale of the nearest folder that is named like one, or `default`. */
export function localeFromPath(path: string): string {
  const folders = path.split('/').slice(0, -1);
  for (const folder of folders.reverse()) {
    const locale = normalizeLocale(folder);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}
