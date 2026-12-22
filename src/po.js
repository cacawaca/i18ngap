import { ParseError, applyEdits } from './json.js';

// gettext .po/.pot. Entry: { key, path, index, end, id, plural?, forms: [msgstr...], fuzzy, context? }
export function poEntries(text) {
  const entries = [];
  let header = '';
  const pattern = /[^\r\n]*(?:\r\n|\n|\r|$)/g;
  let current = null;
  let field = null;
  const finish = () => {
    if (current?.id !== undefined) {
      if (current.id === '' && current.context === undefined) header = current.forms[0] ?? '';
      else entries.push({ ...current, key: current.context === undefined ? current.id : `${current.context}|${current.id}`, path: [current.id], text: current.forms[0] ?? '' });
    }
    current = null;
    field = null;
  };
  for (let m; (m = pattern.exec(text)) && m[0]; ) {
    const line = m[0].replace(/[\r\n]+$/, '');
    const trimmed = line.replace(/^\uFEFF/, '').trim();
    const end = m.index + line.length;
    if (!trimmed) { finish(); continue; }
    if (trimmed.startsWith('#~')) continue; // obsolete
    if (trimmed.startsWith('#')) {
      if (current?.id !== undefined) finish();
      current ??= { index: m.index, forms: [], fuzzy: false, comments: m.index };
      if (/^#,.*\bfuzzy\b/.test(trimmed)) current.fuzzy = true;
      continue;
    }
    const start = /^(msgctxt|msgid_plural|msgid|msgstr(?:\[(\d+)\])?)\s+(".*")$/.exec(trimmed);
    if (start) {
      if ((start[1] === 'msgid' && current?.id !== undefined) || (start[1] === 'msgctxt' && current?.context !== undefined)) finish();
      current ??= { index: m.index, forms: [], fuzzy: false };
      if (start[1] === 'msgid') current.index = m.index;
      field = start[1] === 'msgctxt' ? 'context' : start[1] === 'msgid' ? 'id' : start[1] === 'msgid_plural' ? 'plural' : Number(start[2] ?? 0);
      append(current, field, unquote(start[3], m.index));
    } else if (/^".*"$/.test(trimmed) && field !== null) append(current, field, unquote(trimmed, m.index));
    else throw new ParseError('this line is not valid in a .po file', m.index);
    current.end = end;
  }
  finish();
  const forms = /Plural-Forms:[^\n]*?nplurals\s*=\s*(\d+)/i.exec(header);
  return { entries, language: /^Language:\s*(\S+)/im.exec(header)?.[1], nplurals: forms ? Number(forms[1]) : undefined };
}

function append(entry, field, value) {
  if (typeof field === 'number') entry.forms[field] = (entry.forms[field] ?? '') + value;
  else entry[field] = (entry[field] ?? '') + value;
}

function unquote(quoted, index) {
  if (!/^"(?:[^"\\]|\\.)*"$/.test(quoted)) throw new ParseError('unescaped quote in a .po string', index);
  return quoted.slice(1, -1).replace(/\\(.)/g, (_, char) => ({ n: '\n', t: '\t', r: '\r' }[char] ?? char));
}

const quote = (text) => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/\r/g, '\\r')}"`;

// gettext marks an untranslated entry with an empty msgstr, so that is what gets written.
export function insertPo(text, entries, missing, nplurals = 2) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const known = new Map(entries.map((item) => [item.key, item]));
  const groups = new Map();
  for (const { source, after } of missing) {
    const lines = [
      ...(source.context === undefined ? [] : [`msgctxt ${quote(source.context)}`]),
      `msgid ${quote(source.id)}`,
      ...(source.plural === undefined ? ['msgstr ""'] : [`msgid_plural ${quote(source.plural)}`, ...Array.from({ length: nplurals }, (_, n) => `msgstr[${n}] ""`)]),
    ];
    groups.set(after, [...(groups.get(after) ?? []), lines.join(eol)]);
  }
  return applyEdits(text, [...groups].map(([after, blocks]) => {
    const at = known.get(after)?.end ?? text.trimEnd().length;
    return { at, insert: `${eol}${eol}${blocks.join(eol + eol)}${at === text.length ? eol : ''}` };
  }));
}
