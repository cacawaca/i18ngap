# i18ngap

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

## License

MIT
