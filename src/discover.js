import { readdirSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, sep } from 'node:path';

const SKIPPED = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'vendor', '.dart_tool', 'target', '.next']);
const FORMATS = new Set(['.json', '.arb', '.properties', '.po', '.pot']);
const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });

// "pt_BR", "zh-Hans", "ru" -> canonical tag; anything that is not a known language -> undefined.
export function localeOf(text) {
  if (!/^[a-z]{2,3}(?:[-_][A-Za-z]{4})?(?:[-_](?:[A-Za-z]{2}|\d{3}))?$/.test(text)) return undefined;
  try {
    const locale = new Intl.Locale(text.replace(/_/g, '-'));
    return names.of(locale.language) ? locale.toString() : undefined;
  } catch { return undefined; }
}

export function listFiles(folder) {
  const found = [];
  for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) { if (!SKIPPED.has(entry.name) && !entry.name.startsWith('.')) found.push(...listFiles(path)); } else if (FORMATS.has(extname(entry.name).toLowerCase())) found.push(path);
  }
  return found;
}

// Where the locale is written: in the file name (app_de.arb, de.json) or in a folder (de/common.json).
export function locate(path) {
  const extension = extname(path);
  const name = basename(path, extension);
  const folder = dirname(path);
  const whole = localeOf(name);
  if (whole) return { locale: whole, group: join(folder, `*${extension}`) };
  const m = /^(.+?)([._-])([a-z]{2,3}(?:[-_][A-Za-z]{4})?(?:[-_](?:[A-Z]{2}|\d{3}))?)$/.exec(name);
  if (m && localeOf(m[3])) return { locale: localeOf(m[3]), group: join(folder, `${m[1]}${m[2]}*${extension}`) };
  const parts = folder.split(sep);
  for (let n = parts.length - 1; n >= 0; n--) {
    const locale = localeOf(parts[n]);
    // "src", "lib" and "app" are also valid three-letter codes of small languages.
    if (locale && !/^(?:src|lib|app|bin|doc|img|css|tmp|web|api|pkg|www|res|raw|mod|new|old|all|org|com|net|dev)$/.test(parts[n])) return { locale, group: join(...parts.slice(0, n), '*', ...parts.slice(n + 1), `${name}${extension}`) };
  }
  return { locale: undefined, group: extension === '.properties' ? join(folder, `${name}_*${extension}`) : extension === '.pot' ? join(folder, `${name}${extension}`) : path };
}

// Groups of files that hold the same messages: [{ name, source: { file, locale }, targets: [{ file, locale }] }]
export function findGroups(paths, sourceLocale) {
  if (paths.length > 1 && paths.every((path) => statSync(path).isFile())) {
    const files = paths.map((file) => ({ file, locale: locate(file).locale }));
    const chosen = files.find(({ locale }) => locale === sourceLocale) ?? files[0];
    return { groups: [{ name: chosen.file, source: { ...chosen, locale: chosen.locale ?? sourceLocale }, targets: files.filter((file) => file !== chosen) }], unmatched: [] };
  }
  const groups = new Map();
  const templates = [];
  for (const file of paths.flatMap((path) => (statSync(path).isDirectory() ? listFiles(path) : [path]))) {
    if (file.endsWith('.pot')) { templates.push(file); continue; }
    const { locale, group } = locate(file);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({ file, locale });
  }
  const result = [];
  const unmatched = [];
  for (const [name, files] of groups) {
    const po = name.endsWith('.po');
    // messages.properties without a suffix is the default language.
    const source = files.find(({ locale }) => locale === sourceLocale) ?? files.find(({ locale }) => !locale)
      ?? (po ? { file: templates.length === 1 ? templates[0] : templates.find((file) => basename(file, '.pot') === basename(name, '.po')), locale: sourceLocale } : undefined);
    const targets = files.filter((file) => file !== source && file.locale);
    if (source && targets.length) result.push({ name, source: { ...source, locale: source.locale ?? sourceLocale }, targets });
    else if (files.some(({ locale }) => locale && locale !== sourceLocale)) unmatched.push(name);
  }
  return { groups: result, unmatched };
}
