# i18ngap

![i18ngap: Broken translations, before your users see them](docs/cover.svg)

**The Polish shop shows "{{name}}" to customers, and "5 items" has no Polish form at all. i18ngap compares your translation files and finds such gaps before users do.**

[Русская версия](README.ru.md)

```console
$ npx github:cacawaca/i18ngap
locales/pl.json  pl  5 of 8 translated
  -         error    missing     nav.settings
  -         error    plural      cart.items_few: pl needs the plural form "few" (2, 3, 4...)
  -         error    plural      cart.items_many: pl needs the plural form "many" (0, 5, 6...)
  line 8    error    placeholder cart.greeting: {{name}} is missing, found {{imię}}
  line 8    error    tags        cart.greeting: </b> is missing
  line 9    warning  same        cart.empty: same as the source: "Your cart is empty"

5 errors, 1 warning.
```

Machine translation makes exactly these mistakes: it translates the placeholder, loses a tag, and gives every language the two plural forms of English. No dependencies, no network, no translation service.

## Usage

```bash
npx github:cacawaca/i18ngap                          # finds locale files in this folder
npx github:cacawaca/i18ngap src/locales --source de  # another folder, German is the source
npx github:cacawaca/i18ngap en.json ru.json          # two files
npx github:cacawaca/i18ngap --write-missing --todo   # add the missing keys
```

Needs Node.js 20 or newer. Exit code 0: no errors; 1: errors (with `--strict`, warnings too); 2: bad usage or no locale files.

Formats: JSON (nested or flat; i18next, vue-i18n, react-intl), Flutter `.arb`, Java `.properties`, gettext `.po` and `.pot`. Recognised names: `de.json`, `de/common.json`, `app_de.arb`, `messages_de.properties`, `de/LC_MESSAGES/django.po`.

## What it checks

| Rule | Finds | Level |
| :- | :- | :- |
| `missing` | absent or empty key, or one still marked `TODO:` | error |
| `placeholder` | `{name}`, `{{name}}`, `${name}`, `%{name}`, `%(name)s`, `%s`, `%1$d` lost, renamed or reordered; translated `select` options | error |
| `plural` | plural forms the language needs, by the CLDR data in Node: i18next suffixes, nested `one`/`other`, ICU, gettext | error |
| `tags` | HTML and `<0>` tags lost, added or not closed | error |
| `syntax` | file that cannot be read, broken ICU message | error |
| `extra`, `duplicate` | key that the source does not have; key written twice | warning |
| `same` | a phrase identical to the source | warning |
| `space`, `length` | different white space at the ends; far longer than the source | warning |
| `fuzzy` | `.po` entry nobody has confirmed | warning |
| `address` | formal and informal "you" mixed in one file (de, fr, es, it, ru, pl) | warning |

`address` reports the smaller group and gives both counts:

```
  line 7    warning  address     hint: informal "dein" (this file: 1 informal, 2 formal)
```

## Adding missing keys

`--write-missing` puts new keys where the source file has them and leaves every other line as it was, including indentation and CRLF. It adds the plural forms of the target language, not of English:

```diff
-    "home": "Strona główna"
+    "home": "Strona główna",
+    "settings": "TODO: Settings"
```

Without `--todo` the new text is empty. Both kinds are still reported as missing until someone translates them.

## Options

| Option | Effect |
| :- | :- |
| `--source <locale>` | source language (default `en`) |
| `--allow-same "Acme Cloud"` | a name that stays the same everywhere (repeatable) |
| `--skip length,extra` | switch rules off |
| `--write-missing`, `--todo` | add missing keys |
| `--strict`, `--all`, `--json` | fail on warnings; print everything; machine-readable output |

## Limits

- It compares form, not meaning. A wrong translation with correct placeholders passes.
- `same` is careful: "Email", "Status" and product names are not reported, so some untranslated single words are missed.
- Plural forms used only for fractions or exact millions (such as "many" in French) are not demanded.
- An ICU message for Russian or Polish with `one`, `few` and `other` is accepted: whole numbers fall into `other` there.
- `address` looks only at words that prove something. German "Sie" at the start of a sentence, a French or Russian plural "you" in an informal file, "ustedes" and verbs alone ("Seleccione") are not counted, so it misses some mixtures; formal Italian and Polish are recognised only when capitalised. Ready-made messages from one user to another ("Your friend, Alex") may rightly differ: use `--skip address`. Portuguese and Dutch are not covered.
- YAML and JavaScript locale files are not read, and the code is not searched for unused keys.

It was tried on the public translation files of Mastodon, Excalidraw, Django and Flutter Gallery, and `address` also on those of Grafana, Immich, Element, Jellyfin, Bitwarden and Habitica; the false alarms found there were fixed or are listed above.

**Related:** [i18n-check](https://github.com/lingualdev/i18n-check) also reads YAML and finds unused keys in code. [i18next-cli](https://github.com/i18next/i18next-cli) extracts keys for i18next. [i18n-tasks](https://github.com/glebm/i18n-tasks) is the tool for Ruby.

<!-- family -->
## More tools

Small, no dependencies, one job each.

| | |
| :- | :- |
| **Saving tokens** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Design** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Safety** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Code and agents** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Building AI apps** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Text and data** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

## License

MIT
