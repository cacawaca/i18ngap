import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../src/compare.js';
import { addMissing, parseCatalog } from '../src/index.js';
import { parseJson } from '../src/json.js';

const fill = (source, target, format, value = () => '', locale = 'de') => {
  const [a, b] = [parseCatalog(source, { format, locale: 'en' }), parseCatalog(target, { format, locale })];
  return addMissing({ catalog: b, ...compare(a, b) }, value);
};
const keysOf = (text, format) => [...parseCatalog(text, { format, locale: 'en' }).entries.keys()];

test('JSON: agrees with JSON.parse about validity, finds duplicate keys and lines', () => {
  const bad = ['{"a": 1,}', '{"a" 1}', "{'a': 1}", '{"a": "x\ny"}', '{"a": "\\x"}', '{"a": 01}', '{', '{"a": 1} x', '{"a": tru}', '', '[1]'];
  for (const text of bad) assert.throws(() => parseJson(text), text);
  for (const text of ['{}', '{"a": {"b": [1, "x", null, -1.5e3]}, "c\\u0041": "\\n"}', '\uFEFF{"a":"b"}\r\n']) assert.doesNotThrow(() => parseJson(text));
  const { duplicates, entries } = parseCatalog('{\r\n  "a": "x",\r\n  "a": "y"\r\n}', { format: 'json' });
  assert.equal(duplicates.length, 1);
  assert.equal(entries.get('a').text, 'y');
});

test('JSON: new keys stand where the source has them; the rest of the file is untouched', () => {
  const source = '{"a": "A", "b": {"c": "C", "d": {"e": "E"}}, "f": "F", "g": "G"}';
  const target = '{\n    "a": "Ä",\n    "x": [1,   2],\n    "f": "Eff"\n}\n';
  assert.equal(fill(source, target, 'json', (text) => `TODO: ${text}`), '{\n    "a": "Ä",\n    "b": {\n        "c": "TODO: C",\n        "d": {\n            "e": "TODO: E"\n        }\n    },\n    "x": [1,   2],\n    "f": "Eff",\n    "g": "TODO: G"\n}\n');
  assert.equal(fill(source, '{}', 'json'), '{\n  "a": "",\n  "b": {\n    "c": "",\n    "d": {\n      "e": ""\n    }\n  },\n  "f": "",\n  "g": ""\n}');
  assert.equal(fill('{"a": "A", "b": "B"}', '{ "b": "Be" }', 'json'), '{ "a": "", "b": "Be" }');
  assert.equal(fill('{"a": "A", "b": "B"}', '{\r\n\t"b": "Be"\r\n}\r\n', 'json'), '{\r\n\t"a": "",\r\n\t"b": "Be"\r\n}\r\n');
});

test('JSON: any subset of keys can be restored (random)', () => {
  let seed = 3;
  const random = (n) => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
  const make = (depth) => Object.fromEntries(Array.from({ length: 1 + random(5) }, (_, n) => [`k${n}`, depth && random(3) === 0 ? make(depth - 1) : random(9) ? `t${random(99)}` : ['p', 'q']]));
  const drop = (node) => (Array.isArray(node) || typeof node === 'string' ? node : Object.fromEntries(Object.entries(node).filter(() => random(3)).map(([key, child]) => [key, drop(child)])));
  for (let round = 0; round < 500; round++) {
    const full = make(3);
    const indent = [2, 4, '\t', 0][random(4)];
    const result = fill(JSON.stringify(full), JSON.stringify(drop(full), null, indent), 'json', (text) => text);
    assert.deepEqual(JSON.parse(result), full);
    if (indent) assert.equal(JSON.stringify(JSON.parse(result)), JSON.stringify(full), 'same order as the source');
  }
});

test('JSON: writing adds the plural forms of the target language', () => {
  const source = '{"n_one": "{{count}} file", "n_other": "{{count}} files", "z": "Z"}';
  assert.equal(fill(source, '{\n  "n_one": "файл",\n  "z": "Я"\n}', 'json', () => '', 'ru'), '{\n  "n_one": "файл",\n  "n_few": "",\n  "n_many": "",\n  "z": "Я"\n}');
  assert.deepEqual(Object.keys(JSON.parse(fill(source, '{}', 'json', () => '', 'ja'))), ['n_other', 'z']);
});

test('ARB metadata is not a message', () => {
  assert.deepEqual(keysOf('{"@@locale": "en", "a": "A", "@a": {"description": "x"}}', 'arb'), ['a']);
});

test('.properties: separators, escapes, continuation lines, comments', () => {
  const text = '# c\n! c\na=1\nb : two\\\n   lines\nc three\nd\\ e = \\u0416\\n\n empty=\n\nurl=http://x.io/?a=b#c\n';
  const { entries } = parseCatalog(text, { format: 'properties' });
  assert.deepEqual([...entries].map(([key, { text: value }]) => [key, value]), [['a', '1'], ['b', 'twolines'], ['c', 'three'], ['d e', 'Ж\n'], ['empty', ''], ['url', 'http://x.io/?a=b#c']]);
});

test('.properties: writing keeps style, order and escapes', () => {
  assert.equal(fill('a = A\nb = B\nc = C\n', 'a = Ä\r\nc = Z\r\n', 'properties', (text) => `TODO: ${text}`), 'a = Ä\r\nb = TODO: B\r\nc = Z\r\n');
  assert.equal(fill('a=A\nb=B', 'b=\\u0416', 'properties', () => 'Ж'), 'a=\\u0416\nb=\\u0416');
  assert.equal(fill('a=A\nb=B', 'a=Ä', 'properties'), 'a=Ä\nb=');
});

const PO = (body, forms = 'nplurals=3; plural=0;') => `msgid ""\nmsgstr ""\n"Language: ru\\n"\n"Plural-Forms: ${forms}\\n"\n\n${body}`;
const TEMPLATE = PO('msgid "Hi %s"\nmsgstr ""\n\nmsgctxt "menu"\nmsgid "File"\nmsgstr ""\n\nmsgid "%d day"\nmsgid_plural "%d days"\nmsgstr[0] ""\nmsgstr[1] ""\n');
const poRules = (body) => compare(parseCatalog(TEMPLATE, { format: 'pot', locale: 'en' }), parseCatalog(PO(body), { format: 'po', locale: 'ru' })).findings.map(({ rule, key }) => `${rule} ${key}`);

test('.po: untranslated, fuzzy, plural count, placeholders, context, wrapped strings', () => {
  const good = '#: a.c:1\nmsgid ""\n"Hi "\n"%s"\nmsgstr "Привет, %s"\n\nmsgctxt "menu"\nmsgid "File"\nmsgstr "Файл"\n\nmsgid "%d day"\nmsgid_plural "%d days"\nmsgstr[0] "%d день"\nmsgstr[1] "%d дня"\nmsgstr[2] "%d дней"\n';
  assert.deepEqual(poRules(good), []);
  assert.deepEqual(poRules(good.replace('msgstr[2] "%d дней"\n', '')), ['plural %d day']);
  assert.deepEqual(poRules(good.replace('%d дней', 'дней')), ['placeholder %d day']);
  assert.deepEqual(poRules(good.replace('%d день', 'день')), []);
  assert.deepEqual(poRules(good.replace('"Файл"', '""').replace('#: a.c:1', '#, fuzzy').replace('Привет, %s', 'Привет')), ['placeholder Hi %s', 'fuzzy Hi %s', 'missing menu|File']);
  assert.deepEqual(poRules(`${good}\n#~ msgid "Old"\n#~ msgstr "Старое"\n`), []);
});

test('.po: writing adds empty entries that can be read again', () => {
  const target = PO('msgid "Hi %s"\nmsgstr "Привет, %s"\n');
  const result = fill(TEMPLATE, target, 'po', () => '', 'ru');
  assert.ok(result.startsWith(target.trimEnd()));
  assert.deepEqual(keysOf(result, 'po'), ['Hi %s', 'menu|File', '%d day']);
  assert.match(result, /msgstr\[2\] ""\n$/);
});
