import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressOf } from '../src/address.js';
import { compare } from '../src/compare.js';
import { parseCatalog } from '../src/index.js';

const kind = (text, language) => { const found = addressOf(text, language); return found ? [found.informal && 'informal', found.formal && (found.strong ? 'formal' : 'formal?')].filter(Boolean).join('+') : '-'; };
const each = (language, cases) => { for (const [text, expected] of cases) assert.equal(kind(text, language), expected, text); };
const address = (locale, texts, format = 'json') => {
  const make = (list, at) => parseCatalog(JSON.stringify(Object.fromEntries(list.map((text, n) => [`k${n}`, text]))), { format, locale: at });
  return compare(make(texts.map((_, n) => `Text ${n}`), 'en'), make(texts, locale)).findings.filter(({ rule }) => rule === 'address').map(({ key, message, severity }) => `${severity} ${key}: ${message}`);
};

test('German: "Sie" counts only where it cannot mean "she" or "they"', () => {
  each('de', [
    ['Klicken Sie hier', 'formal'], ['Wenn {name} Ihnen schreibt', 'formal'], ['Löschen Sie <b>Ihr</b> Konto', 'formal'], ['Öffne dein Konto', 'informal'], ['Möchtest Du?', 'informal'],
    ['Sie wurden gelöscht', '-'], ['Fertig. Sie sind da', '-'], ['{icon} Sie sind da', '-'], ['Titel<br>Sie sind da', '-'], ['Hinweis: Sie sind da', '-'], ['wenn sie ihre Datei teilt', '-'],
    ['Pfad: /home/dir/x und src-dir', '-'], ['{du} und {{dein}}', '-'], ['{n, plural, one {Sie hat #} other {Sie haben #}}', '-'], ['{n, plural, one {deine Datei} other {deine Dateien}}', 'informal'],
    ['Er rief: „Hast du das gesehen?“ und ging', '-'], ['Klicken Sie auf „Dein Konto“', 'informal+formal'],
  ]);
});

test('French, Spanish, Italian, Russian, Polish', () => {
  each('fr', [['Tu peux', 'informal'], ["Je t’aime", 'informal'], ['Peux-tu lire ?', 'informal'], ['Votre compte', 'formal'], ['Vous pouvez', 'formal?'], ['Le ton est neutre', '-'], ['cet·te membre', '-'], ['a-t-il', '-'], ['Mappage ton local', '-'], ['50 t', '-']]);
  each('es', [['Tu cuenta', 'informal'], ['Usted puede', 'formal'], ['Seleccione un archivo', '-'], ['Ustedes pueden', '-'], ['Su cuenta', '-'], ['Departamento de TI', '-'], ['Él está aquí', '-']]);
  each('it', [['Il tuo account', 'informal'], ['Se Lei desidera', 'formal'], ['Lei è qui', '-'], ['se lei vuole', '-'], ['Il suo account', '-']]);
  each('ru', [['Твой профиль', 'informal'], ['Вы вошли', 'formal?'], ['Введите ваш пароль', 'formal'], ['Если Вы забыли', 'formal'], ['Выйти', '-'], ['Мы ответим вам', 'formal?']]);
  each('pl', [['Twoje konto', 'informal'], ['Dla Państwa wygody', 'formal'], ['Lista państw i państwa', '-'], ['Znajdź ci użytkownicy', '-'], ['Napisał Pan Kowalski', '-'], ['Czy chce Pan zapisać', 'formal']]);
  assert.equal(kind('Seu perfil, você', 'pt'), '-');
});

test('the smaller group is reported, with both counts', () => {
  assert.deepEqual(address('de', ['Öffnen Sie es', 'Wählen Sie Ihre Datei', 'Lösche dein Konto', 'Sie sind da', 'Fertig']), ['warning k2: informal "dein" (this file: 1 informal, 2 formal)']);
  assert.deepEqual(address('de-AT', ['Dein Konto', 'Deine Datei', 'Bitte warten Sie']), ['warning k2: formal "Sie" (this file: 2 informal, 1 formal)']);
  assert.deepEqual(address('de', ['Dein Konto', 'Deine Datei', 'Geben Sie dein Passwort ein']), ['warning k2: informal "dein" and formal "Sie" in one text (this file: 3 informal, 1 formal)']);
});

test('one style only, and plurals beside "tu", give no warning', () => {
  assert.deepEqual(address('de', ['Dein Konto', 'Wenn Ihr euch trefft', 'Sie sind da']), []);
  assert.deepEqual(address('fr', ['Tu peux', 'Ton compte', 'Toi et tes amis, vous pouvez jouer', 'Vous êtes une équipe']), []);
  assert.deepEqual(address('fr', ['Tu peux', 'Ton compte', 'Votre mot de passe']).length, 1);
  assert.deepEqual(address('ru', ['Ты вошёл', 'Твой профиль', 'Вы играете вдвоём']), []);
  assert.deepEqual(address('pt-BR', ['Tu podes', 'Você pode']), []);
  assert.deepEqual(address('en', ['tu', 'du']), []);
});

test('.po files, and --skip', () => {
  const po = parseCatalog('msgid ""\nmsgstr ""\n"Language: de\\n"\n\nmsgid "a"\nmsgstr "Klicken Sie"\n\nmsgid "b"\nmsgstr "Wählen Sie"\n\n#, fuzzy\nmsgid "c"\nmsgstr "Dein"\n\nmsgid "%d file"\nmsgid_plural "%d files"\nmsgstr[0] "%d Datei von dir"\nmsgstr[1] "%d Dateien von dir"\n', { format: 'po', locale: 'de' });
  const messages = (options) => compare(po, po, options).findings.filter(({ rule }) => rule === 'address').map(({ line, message }) => `${line} ${message}`);
  assert.deepEqual(messages(), ['15 informal "dir" (this file: 1 informal, 2 formal)']);
  assert.deepEqual(messages({ skip: ['address'] }), []);
});
