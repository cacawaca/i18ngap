import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findGroups, localeOf } from '../src/index.js';

const BIN = fileURLToPath(new URL('../bin/i18ngap.js', import.meta.url));
const temporary = [];
after(() => temporary.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'i18ngap-'));
  temporary.push(dir);
  for (const [path, content] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), content); }
  return dir;
}
const run = (cwd, ...args) => spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' });
const layout = (files) => {
  const dir = project(Object.fromEntries(files.map((file) => [file, '{}'])));
  const short = (path) => path.slice(dir.length + 1).replace(/\\/g, '/');
  return findGroups([dir], 'en').groups.map(({ source, targets }) => [short(source.file), ...targets.map(({ file, locale }) => `${short(file)}=${locale}`)]);
};

test('locale names', () => {
  assert.deepEqual(['pt_BR', 'zh-Hans', 'ru', 'es-419'].map(localeOf), ['pt-BR', 'zh-Hans', 'ru', 'es-419']);
  assert.deepEqual(['package', 'xx', 'qqq', 'common', 'EN'].map(localeOf), [undefined, undefined, undefined, undefined, undefined]);
});

test('finds the usual layouts', () => {
  assert.deepEqual(layout(['locales/en.json', 'locales/pt-BR.json', 'package.json', 'tsconfig.json']), [['locales/en.json', 'locales/pt-BR.json=pt-BR']]);
  assert.deepEqual(layout(['src/en/a.json', 'src/en/b.json', 'src/de/a.json', 'src/de/b.json']), [['src/en/a.json', 'src/de/a.json=de'], ['src/en/b.json', 'src/de/b.json=de']]);
  assert.deepEqual(layout(['l/app_en.arb', 'l/app_zh_Hant.arb']), [['l/app_en.arb', 'l/app_zh_Hant.arb=zh-Hant']]);
  assert.deepEqual(layout(['m/messages.properties', 'm/messages_de.properties']), [['m/messages.properties', 'm/messages_de.properties=de']]);
});

test('exit codes, writing, errors', () => {
  const dir = project({ 'i/en.json': '{\n  "a": "A",\n  "b": "B"\n}\n', 'i/de.json': '{\n  "b": "Be"\n}\n' });
  assert.equal(run(dir).status, 1);
  assert.equal(readFileSync(join(dir, 'i/de.json'), 'utf8'), '{\n  "b": "Be"\n}\n', 'nothing is written without the option');
  assert.match(run(dir, '--write-missing', '--todo').stdout, /Added 1 key to i.de\.json/);
  assert.equal(readFileSync(join(dir, 'i/de.json'), 'utf8'), '{\n  "a": "TODO: A",\n  "b": "Be"\n}\n');
  writeFileSync(join(dir, 'i/de.json'), '{"a": "Ah", "b": "Be", "c": "Ce"}');
  assert.equal(run(dir).status, 0);
  assert.equal(run(dir, '--strict').status, 1);
  assert.equal(run(dir, '--strict', '--skip', 'extra').status, 0);
  assert.equal(run(dir, 'i/en.json', 'i/de.json').status, 0);
  writeFileSync(join(dir, 'i/de.json'), '{\n"a": "x"\n"b": "y"}');
  const broken = run(dir, '--json', '--write-missing');
  assert.equal(broken.status, 1);
  assert.equal(JSON.parse(broken.stdout).groups[0].targets[0].findings[0].line, 3);
  assert.match(readFileSync(join(dir, 'i/de.json'), 'utf8'), /^\{\n"a": "x"\n"b"/, 'a broken file is left alone');
  for (const args of [['--nope'], ['gone'], ['--source', 'xx'], ['--source', 'fr'], ['--skip', 'nope'], ['--todo']]) {
    const { status, stderr } = run(dir, ...args);
    assert.equal(status, 2, args.join(' '));
    assert.doesNotMatch(stderr, /\n\s+at /);
  }
});
