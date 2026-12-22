import { isIcu, parseIcu } from './icu.js';

// \p{L} rather than \w: a translated name such as {имя} is exactly the mistake to find.
const NAMED = [
  [/\{\{-?\s*([\p{L}\p{N}_.$-]+)\s*(?:,[^{}]*)?\}\}/gu, (name) => `{{${name}}}`],
  [/\$t\(\s*([^),]+)[^)]*\)/g, (name) => `$t(${name})`],
  [/\$\{\s*([\p{L}\p{N}_.]+)\s*\}/gu, (name) => `\${${name}}`],
  [/%\{\s*([\p{L}\p{N}_.]+)\s*\}/gu, (name) => `%{${name}}`],
  [/%\(([\p{L}\p{N}_.]+)\)[-+0-9.]*[sdifr]/gu, (name, whole) => whole],
  [/\{\s*([\p{L}\p{N}_.-]+)\s*(?:,[^{}]*)?\}/gu, (name) => `{${name}}`],
];
// No space flag: "100% sure" is prose. A letter right after the type is accepted, as in "%ds".
const PRINTF = /%(?:(\d+)\$)?[-+0#]*\d*(?:\.\d+)?(?:hh|h|ll|l|z|j|t|q)?([sdiufFeEgGxXocp@])/g;

// { names: Set of placeholders as written, printf: [types in argument order], numbered, loose }
export function placeholdersOf(text) {
  const names = new Set();
  let rest = text;
  if (isIcu(text)) {
    const { args, error } = parseIcu(text);
    if (!error) return { names: new Set([...args].map((name) => `{${name}}`)), printf: [], numbered: false, loose: false };
  }
  for (const [pattern, show] of NAMED) rest = rest.replace(pattern, (whole, name) => { names.add(show(name.trim(), whole)); return ' '; });
  const printf = [];
  let numbered = false;
  let loose = true; // every match could also be prose, like "50%discount"
  for (const m of rest.replace(/%%/g, '  ').matchAll(PRINTF)) {
    const type = 'diu'.includes(m[2]) ? 'd' : 'feg'.includes(m[2].toLowerCase()) ? 'f' : m[2];
    if (m[1]) { numbered = true; printf[Number(m[1]) - 1] = type; } else printf.push(type);
    if (m[1] || !/[\p{L}]/u.test(rest[m.index + m[0].length] ?? '') ) loose = false;
  }
  return { names, printf, numbered, loose };
}

// Problems as text; optional: names that this form may leave out ("one item" without {count}).
export function comparePlaceholders(source, target, { optionalCount = false } = {}) {
  const a = placeholdersOf(source);
  const b = placeholdersOf(target);
  const problems = [];
  const isCount = (name) => /^(?:\{\{?|%\{|\$\{|%\()?(?:count|n|num|number|total|amount|quantity|0)\b/i.test(name);
  const lost = [...a.names].filter((name) => !b.names.has(name) && !(optionalCount && (isCount(name) || a.names.size === 1)));
  const added = [...b.names].filter((name) => !a.names.has(name));
  if (lost.length) problems.push(`${lost.join(', ')} is missing${added.length ? `, found ${added.join(', ')}` : ''}`);
  else if (added.length) problems.push(`${added.join(', ')} is not in the source text`);

  if (a.printf.length || (b.printf.length && !b.loose)) {
    const show = (list) => (list.length ? Array.from(list, (type) => `%${type ?? '?'}`).join(' ') : 'none');
    const same = a.printf.length === b.printf.length && Array.from(a.printf, (type, n) => type === b.printf[n]).every(Boolean);
    const allowed = optionalCount && b.printf.length === a.printf.length - 1;
    if (!same && !allowed) {
      const reordered = [...a.printf].sort().join() === [...b.printf].sort().join() && !b.numbered;
      problems.push(reordered ? `order changed: ${show(a.printf)} became ${show(b.printf)}; number them, for example %2$${b.printf[0]}` : `${show(a.printf)} became ${show(b.printf)}`);
    }
  }
  return problems;
}

const VOID = new Set(['br', 'hr', 'img', 'input', 'wbr']);

function tagsOf(text) {
  const tags = [...text.matchAll(/<(\/?)([a-zA-Z][\w.-]*|\d+)(?:\s[^<>]*)?(\/?)>/g)].map(([, close, name, self]) => ({ close: Boolean(close), name, self: Boolean(self) || VOID.has(name.toLowerCase()) }));
  const stack = [];
  let balanced = true;
  for (const { close, name, self } of tags) {
    if (self) continue;
    if (!close) stack.push(name);
    else if (stack.pop() !== name) balanced = false;
  }
  return { count: tally(tags.map(({ close, name, self }) => (self ? `<${name}>` : `<${close ? '/' : ''}${name}>`))), balanced: balanced && !stack.length };
}

const tally = (items) => { const map = new Map(); for (const item of items) map.set(item, (map.get(item) ?? 0) + 1); return map; };

export function compareTags(source, target) {
  const a = tagsOf(source);
  if (!a.balanced) return []; // "Usage: <file>" is not HTML
  const b = tagsOf(target);
  const lost = [...a.count].filter(([tag, n]) => (b.count.get(tag) ?? 0) < n).map(([tag]) => tag);
  const added = [...b.count].filter(([tag, n]) => (a.count.get(tag) ?? 0) < n).map(([tag]) => tag);
  if (lost.length || added.length) return [[lost.length && `${lost.join(' ')} is missing`, added.length && `${added.join(' ')} is extra`].filter(Boolean).join(', ')];
  return b.balanced ? [] : ['tags are closed in the wrong order'];
}

// The words a reader sees; of an ICU message, the words of all its branches.
const withoutIcu = (text) => (isIcu(text) ? text.replace(/\{\s*[\w.-]+\s*,\s*(?:plural|select|selectordinal)\s*,/g, ' ').replace(/(?:=\d+|[\w-]+)\s*\{(?!\s*[\w.-]+\s*\})/g, ' ').replace(/[{}]/g, ' ') : text);
export const plainText = (text) => withoutIcu(text).replace(/<[^<>]*>/g, ' ').replace(/\{\{[^{}]*\}\}|\$t\([^)]*\)|[%$]?\{[^{}]*\}|%\([\w.]+\)\w/g, ' ').replace(PRINTF, ' ').replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.\w+/g, ' ').replace(/\s+/g, ' ').trim();
