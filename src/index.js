import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { compare } from './compare.js';
import { findGroups } from './discover.js';
import { ParseError, insertJson, jsonEntries, parseJson } from './json.js';
import { insertPo, poEntries } from './po.js';
import { insertProperties, propertiesEntries } from './properties.js';

export { findGroups, localeOf } from './discover.js';
export { parseIcu } from './icu.js';
export { neededCategories } from './plurals.js';
export { RULES } from './compare.js';

// { file, locale, format, text, entries: Map(key -> entry), duplicates, root?, nplurals? }
export function parseCatalog(text, { file = '', locale, format = extname(file).slice(1).toLowerCase() }) {
  const catalog = { file, locale, format, text };
  let list;
  if (format === 'json' || format === 'arb') {
    catalog.root = parseJson(text);
    list = jsonEntries(catalog.root, { arb: format === 'arb' });
  } else if (format === 'properties') list = propertiesEntries(text);
  else if (format === 'po' || format === 'pot') {
    const po = poEntries(text);
    list = po.entries;
    catalog.nplurals = po.nplurals;
  } else throw new Error(`Unknown format "${format}" of ${file}`);
  catalog.duplicates = [];
  catalog.entries = new Map();
  for (const entry of list) {
    if (catalog.entries.has(entry.key)) catalog.duplicates.push(entry);
    catalog.entries.set(entry.key, entry);
  }
  return catalog;
}

/** Check folders or files. Returns { groups: [{ source, targets: [{ file, locale, total, translated, findings }] }], unmatched }. */
export function check(paths, { source: sourceLocale = 'en', allowSame = [], skip = [] } = {}) {
  const { groups, unmatched } = findGroups(paths, sourceLocale);
  return {
    unmatched,
    groups: groups.map(({ source, targets }) => {
      const original = source.file ? load(source) : templateFrom(targets, sourceLocale);
      if (original.error) return { source: source.file, error: original.error, targets: [] };
      return {
        source: source.file ?? '(msgid)',
        locale: original.locale,
        targets: targets.map((target) => {
          const catalog = load(target);
          if (catalog.error) return { ...target, total: original.entries.size, translated: 0, findings: [catalog.error], wanted: [] };
          return { ...target, catalog, original, ...compare(original, catalog, { allowSame, skip }) };
        }),
      };
    }),
  };
}

function load({ file, locale }) {
  const text = readFileSync(file, 'utf8');
  try { return parseCatalog(text, { file, locale }); } catch (error) {
    if (!(error instanceof ParseError)) throw error;
    return { error: { rule: 'syntax', severity: 'error', key: '', line: text.slice(0, error.index).split('\n').length, message: `cannot read the file: ${error.message}` } };
  }
}

// .po files without a template: the messages are the keys, so all files together describe the source.
function templateFrom(targets, locale) {
  const entries = new Map();
  for (const target of targets) for (const [key, entry] of load(target).entries ?? []) if (!entries.has(key)) entries.set(key, { ...entry, forms: [], text: '' });
  return { locale, format: 'pot', entries, duplicates: [] };
}

/** The text of the target file with missing keys added, in the order of the source file. value(sourceText) makes the new text. */
export function addMissing({ catalog, wanted }, value = () => '') {
  const { text, format, root, entries, nplurals } = catalog;
  const missing = [];
  let after;
  for (const item of wanted) {
    if (item.exists) after = item.key;
    else missing.push({ ...item, after, value: value(item.source?.text ?? '') });
  }
  if (!missing.length) return text;
  if (format === 'properties') return insertProperties(text, [...entries.values()], missing);
  if (format === 'po') return insertPo(text, [...entries.values()], missing, nplurals);
  const tree = new Map();
  const added = new Map(missing.map((item) => [item.key, item.value]));
  for (const { key, path } of wanted) {
    let node = tree;
    path.slice(0, -1).forEach((part) => { if (!(node.get(part) instanceof Map)) node.set(part, new Map()); node = node.get(part); });
    node.set(path.at(-1), added.has(key) ? { value: added.get(key) } : null);
  }
  return insertJson(text, root, tree);
}
