#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { RULES, addMissing, check, localeOf } from '../src/index.js';

const USAGE = `i18ngap - find what is missing or broken in translation files

Usage:
  i18ngap [folder ...]                 find locale files (default: current folder)
  i18ngap en.json de.json ru.json      compare files; the source language comes first

Formats: JSON (flat or nested), .arb, .properties, .po/.pot.
Names: de.json, de/common.json, app_de.arb, messages_de.properties, de/LC_MESSAGES/x.po

Options:
  --source <locale>     source language (default en)
  --allow-same <text>   name that stays the same in every language (repeatable)
  --skip <rules>        skip these rules (comma separated)
  --write-missing       add missing keys with an empty text, in the order of the source file
  --todo                with --write-missing: write "TODO: <source text>" instead of ""
                        (.po files always get an empty msgstr)
  --strict              exit 1 on warnings too
  --all                 print every finding (default: 10 of each kind per file)
  --json                machine-readable output
  --version, --help

Rules:
${Object.entries(RULES).map(([name, text]) => `  ${name.padEnd(13)}${text}`).join('\n')}

Exit codes: 0 no errors, 1 errors found, 2 bad usage or no locale files.
`;

class UsageError extends Error {}

function options() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        source: { type: 'string', default: 'en' }, 'allow-same': { type: 'string', multiple: true, default: [] }, skip: { type: 'string', default: '' },
        'write-missing': { type: 'boolean' }, todo: { type: 'boolean' }, strict: { type: 'boolean' }, all: { type: 'boolean' }, json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) { throw new UsageError(`${error.message}\n\n${USAGE}`); }
}

const shown = (file) => { const path = relative('.', file); return (path && !path.startsWith('..') ? path : file).replaceAll(sep, '/'); };

function writeMissing(groups, todo) {
  const written = [];
  for (const target of groups.flatMap(({ targets }) => targets)) {
    if (!target.catalog) continue;
    const text = addMissing(target, todo ? (source) => (source ? `TODO: ${source}` : '') : undefined);
    if (text === target.catalog.text) continue;
    writeFileSync(target.file, text);
    written.push({ file: target.file, added: target.wanted.filter(({ exists }) => !exists).length });
  }
  return written;
}

function print({ groups, unmatched }, all) {
  for (const { source, error, targets } of groups) {
    if (error) { console.log(`${shown(source)}\n  line ${error.line}: ${error.message}\n`); continue; }
    for (const { file, locale, total, translated, findings } of targets) {
      console.log(`${shown(file)}  ${locale ?? '?'}  ${translated} of ${total} translated`);
      const seen = {};
      for (const { rule, severity, key, line, message } of findings) {
        seen[rule] = (seen[rule] ?? 0) + 1;
        if (!all && seen[rule] > 10) continue;
        console.log(`  ${(line ? `line ${line}` : '-').padEnd(10)}${severity.padEnd(9)}${rule.padEnd(12)}${key.length > 40 ? `${key.slice(0, 39)}…` : key}${message === 'missing' ? '' : `${key ? ': ' : ''}${message}`}`);
      }
      const hidden = Object.entries(seen).filter(([, n]) => !all && n > 10).map(([rule, n]) => `${n - 10} more ${rule}`);
      if (hidden.length) console.log(`  ${hidden.join(', ')} (--all shows them)`);
      console.log('');
    }
  }
  for (const name of unmatched) console.log(`Not checked: ${shown(name)} has no source file. Is --source right?`);
}

function main() {
  const { values, positionals } = options();
  if (values.help) { process.stdout.write(USAGE); return 0; }
  if (values.version) { console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version); return 0; }
  const source = localeOf(values.source);
  if (!source) throw new UsageError(`--source "${values.source}" is not a language code`);
  const skip = values.skip.split(',').map((rule) => rule.trim()).filter(Boolean);
  const unknown = skip.find((rule) => !(rule in RULES));
  if (unknown) throw new UsageError(`Unknown rule "${unknown}". Rules: ${Object.keys(RULES).join(', ')}`);
  if (values.todo && !values['write-missing']) throw new UsageError('--todo needs --write-missing');
  const paths = positionals.length ? positionals : ['.'];
  const gone = paths.find((path) => !existsSync(path));
  if (gone) throw new UsageError(`Cannot read ${gone}: no such file or folder`);

  const result = check(paths, { source, allowSame: values['allow-same'], skip });
  const findings = result.groups.flatMap(({ error, targets }) => [...(error ? [error] : []), ...targets.flatMap((target) => target.findings)]);
  if (!result.groups.length) throw new UsageError(`No translations of "${source}" found. Expected names like en.json and de.json, or en/ and de/ folders.${result.unmatched.length ? ` Without a source file: ${result.unmatched.map(shown).join(', ')}` : ''}`);
  const written = values['write-missing'] ? writeMissing(result.groups, values.todo) : [];
  if (values.json) {
    const groups = result.groups.map((group) => ({ ...group, targets: group.targets.map(({ file, locale, total, translated, findings: list }) => ({ file, locale, total, translated, findings: list })) }));
    console.log(JSON.stringify({ groups, unmatched: result.unmatched, written }, null, 2));
  } else {
    print(result, values.all);
    const errors = findings.filter(({ severity }) => severity === 'error').length;
    console.log(`${errors} error${errors === 1 ? '' : 's'}, ${findings.length - errors} warning${findings.length - errors === 1 ? '' : 's'}.`);
    for (const { file, added } of written) console.log(`Added ${added} key${added === 1 ? '' : 's'} to ${shown(file)}. They still need a translation.`);
  }
  return findings.some(({ severity }) => severity === 'error' || values.strict) ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof UsageError ? error.message : `i18ngap: ${error.message}`);
  process.exitCode = 2;
}
