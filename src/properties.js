import { applyEdits } from './json.js';

// Java .properties: "=", ":" or white space after the key, "\" continues a line, \uXXXX escapes.
export function propertiesEntries(text) {
  const entries = [];
  const pattern = /[^\r\n]*(?:\r\n|\n|\r|$)/g;
  let logical = null;
  for (let m; (m = pattern.exec(text)) && m[0]; ) {
    const line = m[0].replace(/[\r\n]+$/, '');
    if (!logical) {
      if (/^[\uFEFF\s]*(?:[#!]|$)/.test(line)) continue;
      logical = { index: m.index + /^[\uFEFF\s]*/.exec(line)[0].length, raw: '' };
      logical.raw = line.replace(/^[\uFEFF\s]*/, '');
    } else logical.raw += line.replace(/^\s*/, '');
    if (/(?:^|[^\\])(?:\\\\)*\\$/.test(line)) { logical.raw = logical.raw.slice(0, -1); continue; }
    entries.push(entry(logical, m.index + line.length));
    logical = null;
  }
  if (logical) entries.push(entry(logical, text.length));
  return entries;
}

function entry({ index, raw }, end) {
  const [, key, value] = /^((?:\\.|[^\\=:\s])*)\s*(?:[=:]\s*)?([\s\S]*)$/.exec(raw);
  return { key: unescape(key), path: [unescape(key)], text: unescape(value), index, end };
}

const unescape = (text) => text.replace(/\\(?:u([0-9a-fA-F]{4})|([\s\S]))/g, (_, hex, char) => (hex ? String.fromCharCode(parseInt(hex, 16)) : { n: '\n', t: '\t', r: '\r', f: '\f' }[char] ?? char));

// missing: [{ key, value, after: key of the previous entry or undefined }]
export function insertProperties(text, entries, missing) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const spaced = entries.length > 0 && entries.every(({ index, end }) => / = /.test(text.slice(index, end)));
  const ascii = !/[^\x00-\x7F]/.test(text) && /\\u[0-9a-fA-F]{4}/.test(text);
  const escape = (value) => {
    const escaped = value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/^ /, '\\ ');
    return ascii ? escaped.replace(/[^\x00-\x7F]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`) : escaped;
  };
  const known = new Map(entries.map((item) => [item.key, item]));
  const groups = new Map();
  for (const { key, value, after } of missing) {
    const line = `${escape(key).replace(/[ =:#!]/g, '\\$&')}${spaced ? ' = ' : '='}${escape(value)}`;
    groups.set(after, [...(groups.get(after) ?? []), line]);
  }
  return applyEdits(text, [...groups].map(([after, lines]) => {
    if (known.has(after)) return { at: known.get(after).end, insert: eol + lines.join(eol) };
    const at = entries[0]?.index ?? text.length;
    return { at, insert: lines.join(eol) + eol };
  }));
}
