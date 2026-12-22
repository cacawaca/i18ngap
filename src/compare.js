import { mixedAddress } from './address.js';
import { isIcu, parseIcu } from './icu.js';
import { comparePlaceholders, compareTags, plainText } from './placeholders.js';
import { CATEGORIES, allCategories, familyOf, neededCategories, pluralFamilies } from './plurals.js';

export const RULES = {
  missing: 'key is absent, empty or still marked TODO',
  extra: 'key that the source does not have',
  duplicate: 'key written twice; the last one wins',
  placeholder: '{name}, {{name}}, %s and similar differ from the source',
  plural: 'plural forms that the language needs are missing',
  tags: 'HTML tags differ or are not closed',
  syntax: 'broken file or ICU message',
  fuzzy: '.po entry marked fuzzy',
  same: 'same text as the source, probably not translated',
  space: 'white space at the start or end differs',
  length: 'much longer than the source, may not fit',
  address: 'formal and informal "you" mixed (de, fr, es, it, ru, pl)',
};
const WARNINGS = new Set(['extra', 'duplicate', 'fuzzy', 'same', 'space', 'length', 'address']);
export const TODO = 'TODO: ';

export function compare(source, target, { allowSame = [], skip = [] } = {}) {
  const findings = [];
  const report = (rule, entry, message) => {
    if (skip.includes(rule)) return;
    findings.push({ rule, severity: WARNINGS.has(rule) ? 'warning' : 'error', key: entry.key, ...(entry.index !== undefined && { line: lineOf(target.text, entry.index) }), message });
  };
  const wanted = wantedKeys(source, target);
  const names = new Set(wanted.map(({ key }) => key));
  let translated = 0;

  for (const { key, source: original, exists, category, why } of wanted) {
    const entry = target.entries.get(key);
    if (!exists) { report(category && why ? 'plural' : 'missing', { key }, why ?? 'missing'); continue; }
    if (entry.text === null || original.text === null) { translated++; continue; } // numbers, booleans
    if (entry.forms) { if (comparePo(original, entry, source, target, report, allowSame)) translated++; continue; }
    if (!entry.text.trim() && original.text.trim()) { report('missing', entry, 'empty'); continue; }
    if (entry.text.startsWith(TODO)) { report('missing', entry, 'still marked TODO'); continue; }
    translated++;
    compareText(original.text, entry.text, { source, target, allowSame, optionalCount: ['zero', 'one', 'two'].includes(category) }, (rule, message) => report(rule, entry, message));
  }
  for (const [key, entry] of target.entries) if (!names.has(key)) report('extra', entry, 'not in the source');
  for (const entry of target.duplicates) report('duplicate', entry, 'written twice, the last one is used');
  const texts = [...target.entries.values()].filter((entry) => (entry.forms ? entry.forms.some(Boolean) && !entry.fuzzy : entry.text && !entry.text.startsWith(TODO) && entry.text !== source.entries.get(entry.key)?.text));
  for (const { entry, message } of mixedAddress(texts.map((entry) => ({ entry, text: entry.forms ? Array.from(entry.forms, (form) => form ?? '').join('\n') : entry.text })), target.locale)) report('address', entry, message);
  return { total: wanted.length, translated, findings, wanted };
}

// The keys this language should have, in source order. Plural forms follow the target language, not the source:
// Russian needs item_few and item_many, Japanese does not need item_one.
function wantedKeys(source, target) {
  const families = pluralFamilies(source.entries.keys(), source.locale);
  const wanted = [];
  const done = new Set();
  for (const [key, entry] of source.entries) {
    const family = familyOf(key, families);
    if (!family || !target.locale) { wanted.push({ key, path: entry.path, source: entry, exists: target.entries.has(key) }); continue; }
    if (done.has(family.id)) continue;
    done.add(family.id);
    const needed = neededCategories(target.locale, family.type);
    const possible = allCategories(target.locale, family.type);
    for (const category of CATEGORIES) {
      const name = `${family.id}${category}`;
      const exists = target.entries.has(name);
      const inSource = source.entries.has(name);
      if (!(needed.has(category) || (exists && (possible.includes(category) || category === 'zero')) || (category === 'zero' && inSource))) continue;
      const last = entry.path.at(-1);
      const path = [...entry.path.slice(0, -1), last === family.category ? category : last.slice(0, -family.category.length) + category];
      const why = inSource ? undefined : `${target.locale} needs the plural form "${category}" (${sample(needed.get(category) ?? [])})`;
      wanted.push({ key: name, path, category, exists, why, source: source.entries.get(inSource ? name : `${family.id}other`) });
    }
  }
  return wanted;
}

function comparePo(original, entry, source, target, report, allowSame) {
  const { forms, plural } = entry;
  if (plural !== undefined) {
    const count = target.nplurals;
    if (forms.length === 0 || forms.every((form) => !form)) { report('missing', entry, 'empty'); return false; }
    if (count !== undefined && forms.length !== count) report('plural', entry, `has ${forms.length} plural forms, the file header promises ${count}`);
    else if (Array.from(forms).some((form) => !form)) report('plural', entry, 'some plural forms are empty');
    forms.forEach((form, n) => { if (form) comparePlaceholders(plural, form, { optionalCount: n < Math.max(1, forms.length - 1) }).forEach((message) => report('placeholder', entry, `msgstr[${n}]: ${message}`)); });
  } else {
    if (!forms[0]) { report('missing', entry, 'empty'); return false; }
    // With ids such as "home.title" the text is in the .po file of the source language.
    compareText(original.forms?.[0] || entry.id, forms[0], { source, target, allowSame }, (rule, message) => report(rule, entry, message));
  }
  if (entry.fuzzy) report('fuzzy', entry, 'marked fuzzy: gettext ignores it until someone confirms it');
  return !entry.fuzzy;
}

function compareText(source, target, { source: from, target: to, allowSame, optionalCount }, report) {
  if (isIcu(source) || isIcu(target)) { if (!compareIcu(source, target, to.locale, report)) return; }
  comparePlaceholders(source, target, { optionalCount }).forEach((message) => report('placeholder', message));
  compareTags(source, target).forEach((message) => report('tags', message));
  if (looksUntranslated(source, target, from.locale, to.locale, allowSame)) report('same', `same as the source: "${shorten(source)}"`);
  for (const [name, pattern] of [['start', /^\s*/], ['end', /\s*$/]]) {
    const [a, b] = [pattern.exec(source)[0], pattern.exec(target)[0]];
    if (a !== b) report('space', `${JSON.stringify(a)} at the ${name} became ${JSON.stringify(b)}`);
  }
  const [before, after] = [plainText(source).length, plainText(target).length];
  // Short labels normally grow most; the limits leave room beyond the usual planning figures for translation.
  const limit = before <= 10 ? 30 : before <= 20 ? before * 3 : before <= 50 ? before * 2.5 : before * 2;
  if (before && after > limit && !isIcu(source)) report('length', `${after} characters instead of ${before}`);
}

function compareIcu(source, target, locale, report) {
  const [a, b] = [parseIcu(source), parseIcu(target)];
  if (a.error) return true; // the source is not our business here
  if (b.error) { report('syntax', `broken ICU message: ${b.error}`); return false; }
  for (const { arg, type, options } of b.choices) {
    if (!options.includes('other')) report('syntax', `"${arg}" has no "other" option, which ICU requires`);
    if (type === 'select' || !locale) continue;
    const needed = neededCategories(locale, type === 'plural' ? 'cardinal' : 'ordinal');
    const missing = [...needed]
      .map(([category, numbers]) => [category, numbers.filter((n) => !options.includes(`=${n}`))])
      .filter(([category, numbers]) => category !== 'other' && !options.includes(category) && numbers.length);
    // Russian { one, few, other } works: whole numbers never select "other" there, so it serves as "many".
    if (missing.length === 1 && missing[0][0] === 'many' && !needed.has('other')) continue;
    if (missing.length) report('plural', `"${arg}" has no form ${missing.map(([category, numbers]) => `"${category}" (${sample(numbers)})`).join(', ')} for ${locale}`);
  }
  for (const { arg, options } of a.choices.filter(({ type }) => type === 'select')) {
    const theirs = b.choices.find((choice) => choice.arg === arg);
    const lost = options.filter((option) => theirs && !theirs.options.includes(option));
    if (lost.length) report('placeholder', `option ${lost.map((option) => `"${option}"`).join(', ')} of "${arg}" is missing; option names must not be translated`);
  }
  return true;
}

function looksUntranslated(source, target, from, to, allowSame) {
  if (source !== target || !to) return false;
  const [a, b] = [new Intl.Locale(from), new Intl.Locale(to)];
  if (a.language === b.language) return false;
  let text = plainText(source);
  for (const term of allowSame) text = text.replaceAll(term, ' ');
  const words = text.match(/\p{L}[\p{L}'’-]+/gu) ?? [];
  // "Email", "Status" and "GitHub Actions" may well be right in German; a phrase is not.
  if (a.maximize().script === b.maximize().script) return words.filter((word) => /^\p{Ll}/u.test(word)).length >= 2 && words.length >= 3;
  return words.some((word) => /^\p{Ll}{3,}/u.test(word)) || words.filter((word) => word !== word.toUpperCase()).length >= 3;
}

const sample = (numbers) => numbers.slice(0, 3).join(', ') + (numbers.length > 3 ? '...' : '');
const shorten = (text) => { const line = text.replace(/\s+/g, ' '); return line.length > 50 ? `${line.slice(0, 49)}…` : line; };
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
