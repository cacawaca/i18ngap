import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../src/compare.js';
import { neededCategories, parseCatalog, parseIcu } from '../src/index.js';

const catalog = (messages, locale) => parseCatalog(JSON.stringify(messages), { format: 'json', locale });
const problems = (source, target, locale = 'de', options = {}) => compare(catalog(source, options.from ?? 'en'), catalog(target, locale), options).findings.map(({ rule, key, message }) => `${rule} ${key}${message === 'missing' ? '' : `: ${message}`}`);
const rules = (source, target, locale) => problems({ k: source }, { k: target }, locale).map((text) => text.split(' ')[0]);

test('missing, empty, TODO, extra; nested and flat keys are the same key', () => {
  assert.deepEqual(problems({ a: { b: 'One', c: 'Two', d: 'Three' }, n: 1 }, { 'a.b': 'Eins', a: { c: ' ', d: 'TODO: Three' }, z: 'Alt' }), ['missing a.c: empty', 'missing a.d: still marked TODO', 'missing n', 'extra z: not in the source']);
  assert.deepEqual(problems({ a: '', list: ['x', 'y'] }, { a: '', list: ['q', 'w'] }), []);
});

test('placeholders of every style', () => {
  for (const [source, target] of [['{name} hi', 'hallo {name}'], ['{{ name }} hi', '{{name}}'], ['{{date, long}}', '{{date, short}}'], ['${a} %{b} %(c)s', '%(c)s %{b} ${a}'], ['%s of %d', '%2$d von %1$s'], ['%1$@ x', 'x %1$@'], ['%d %%', '%i %%'], ['%ds', '%dс'], ['Save 50% now', '50% de réduction'], ['100% sure', '100 %ige'], ['$t(app.name) x', 'y $t(app.name)']]) assert.deepEqual(rules(source, target), [], source);
  for (const [source, target] of [['{name}', '{nome}'], ['{name}', '{имя}'], ['{{name}}', '{name}'], ['%s %d', '%d %s'], ['%s', 'x'], ['%(n)s', '%(n)'], ['plain', 'mit {x}'], ['%1$s %2$s', '%1$s']]) assert.deepEqual(rules(source, target), ['placeholder'], source);
  assert.match(problems({ k: '%s %d' }, { k: '%d %s' })[0], /number them/);
});

test('tags', () => {
  for (const [source, target] of [['<b>x</b><br>', '<b>y</b><br/>'], ['<0>a</0> <1>b</1>', '<1>b</1> <0>a</0>'], ['Usage: <file>', 'Aufruf: <Datei>'], ['a < b', 'a < b > c'], ['<a href="/en">x</a>', '<a href="/de">y</a>']]) assert.deepEqual(rules(source, target), [], source);
  for (const target of ['<b>y', 'y', '<b>y</b></b>', '<i>y</i>', '</b>y<b>']) assert.deepEqual(rules('<b>x</b>', target), ['tags'], target);
});

test('plural forms come from CLDR, not from the source language', () => {
  assert.deepEqual([...neededCategories('ru').keys()], ['one', 'few', 'many']);
  assert.deepEqual([...neededCategories('ja').keys()], ['other']);
  assert.deepEqual([...neededCategories('en', 'ordinal').keys()], ['one', 'two', 'few', 'other']);
  const en = { item_one: '{{count}} item', item_other: '{{count}} items' };
  assert.deepEqual(problems(en, { item_one: '{{count}} вещь', item_other: '{{count}} вещи' }, 'ru').map((text) => text.slice(0, 16)), ['plural item_few:', 'plural item_many']);
  assert.deepEqual(problems(en, { item_one: 'вещь', item_few: '{{count}} вещи', item_many: '{{count}} вещей' }, 'ru'), []);
  assert.deepEqual(problems(en, { item_other: '{{count}}個' }, 'ja'), []);
  assert.deepEqual(problems(en, { item_one: 'ein Ding', item_other: '{{count}} Dinge' }), []);
  assert.deepEqual(problems(en, { item_one: 'ein Ding', item_few: 'x {{count}}', item_other: '{{count}} Dinge' }), ['extra item_few: not in the source']);
  assert.deepEqual(problems({ item: { one: 'a', other: 'b' } }, { item: { one: 'а', other: 'б' } }, 'ru').length, 2);
  assert.deepEqual(problems({ ru: { one: 'а', few: 'б', many: 'в', other: 'г' } }, { ru: { one: 'a', other: 'b' } }, 'en', { from: 'ru' }), []);
});

test('an ordinary list of words is not a plural', () => {
  assert.deepEqual(problems({ team: { one: 'First', two: 'Second', other: 'Rest' }, pick_other: 'Other' }, { team: { one: 'Первая', two: 'Вторая', other: 'Прочие' }, pick_other: 'Другое' }, 'ru'), []);
});

test('ICU messages', () => {
  const en = '{count, plural, one {# file} other {# files}} in {folder}';
  const ru = (forms) => problems({ k: en }, { k: `{count, plural, ${forms}} в {folder}` }, 'ru');
  assert.deepEqual(ru('one {# файл} few {# файла} many {# файлов} other {# файла}'), []);
  assert.deepEqual(ru('one {# файл} few {# файла} other {# файлов}'), [], '"other" can serve as "many"');
  assert.deepEqual(ru('one {# файл} other {# файлов}'), ['plural k: "count" has no form "few" (2, 3, 4...), "many" (0, 5, 6...) for ru']);
  assert.deepEqual(ru('=1 {файл} few {# файла} many {# файлов} other {# файла}'), ['plural k: "count" has no form "one" (21, 31, 41...) for ru']);
  assert.match(ru('one {# файл} few {# файла} many {# файлов}')[0], /^syntax k: "count" has no "other"/);
  assert.match(ru('one {# файл few {# файла}')[0], /^syntax k: broken ICU message/);
  assert.deepEqual(problems({ k: '{g, select, male {He} female {She} other {They}} left' }, { k: '{g, select, мужской {Он} female {Она} other {Они}} ушли' }, 'ru'), ['placeholder k: option "male" of "g" is missing; option names must not be translated']);
  assert.deepEqual(problems({ k: en }, { k: '{count, plural, one {# Datei} other {# Dateien}}' }), ['placeholder k: {folder} is missing']);
});

test('ICU parser: nesting, quoting, offset', () => {
  const { args, choices } = parseIcu("{a, plural, offset:1 =0 {none} one {{b} and {c, number, ::percent}} other {it''s '{literal}'}} don't {d}");
  assert.deepEqual([...args], ['a', 'b', 'c', 'd']);
  assert.deepEqual(choices, [{ arg: 'a', type: 'plural', options: ['=0', 'one', 'other'] }]);
  for (const broken of ['{', '}', '{}', '{a, plural, one {x}', '{a b}', '{a, select, x}', '{{a}}']) assert.ok(parseIcu(broken).error, broken);
});

test('same text: phrases are reported, names and short international words are not', () => {
  const same = (text, locale, allowSame = []) => problems({ k: text }, { k: text }, locale, { allowSame }).length;
  assert.equal(same('Your cart is empty', 'de'), 1);
  assert.equal(same('Settings page', 'ru'), 1);
  for (const text of ['Email', 'GitHub Actions', 'OK', 'Status', '{name}: {count}', 'https://a.io/some/long/path', 'SMS']) assert.deepEqual([same(text, 'de'), same(text, 'ru')], [0, 0], text);
  assert.equal(same('Your cart is empty', 'en-GB'), 0);
  assert.equal(same('Open the acme shop', 'de', ['Open the acme shop']), 0);
  assert.equal(same('{n, plural, one {# vote} other {# votes}}', 'fr'), 0);
});

test('white space and length', () => {
  assert.deepEqual(problems({ k: 'Name: ' }, { k: 'Name:' }), ['space k: " " at the end became ""']);
  assert.deepEqual(rules('Save', 'Speichern unter'), []);
  assert.deepEqual(rules('Save', 'Diese Datei jetzt auf dem Gerät speichern'), ['length']);
});
