# i18ngap

![i18ngap: сломанные переводы раньше пользователей](docs/cover.svg)

**Польский покупатель видит в письме «{{name}}», а для «5 товаров» в переводе вообще нет формы. i18ngap сравнивает файлы переводов и находит такие дыры раньше пользователей.**

[English version](README.md)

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

Машинный перевод ошибается именно так: переводит имя подстановки, теряет тег и оставляет каждому языку две английские формы числа. Зависимостей нет, сеть и сервисы перевода не нужны.

## Запуск

```bash
npx github:cacawaca/i18ngap                          # сам найдёт файлы в этой папке
npx github:cacawaca/i18ngap src/locales --source de  # другая папка, исходный язык немецкий
npx github:cacawaca/i18ngap en.json ru.json          # два файла
npx github:cacawaca/i18ngap --write-missing --todo   # дописать недостающие ключи
```

Нужен Node.js 20 или новее. Код 0: ошибок нет. Код 1: ошибки есть (с `--strict` считаются и предупреждения). Код 2: неверный вызов или файлы не найдены.

Форматы: JSON (вложенный и плоский; i18next, vue-i18n, react-intl), Flutter `.arb`, Java `.properties`, gettext `.po` и `.pot`. Понимает имена `de.json`, `de/common.json`, `app_de.arb`, `messages_de.properties`, `de/LC_MESSAGES/django.po`.

## Что проверяется

| Правило | Что находит | Уровень |
| :- | :- | :- |
| `missing` | ключа нет, он пустой или до сих пор помечен `TODO:` | ошибка |
| `placeholder` | `{name}`, `{{name}}`, `${name}`, `%{name}`, `%(name)s`, `%s`, `%1$d` потеряны, переименованы или переставлены; переведены варианты `select` | ошибка |
| `plural` | нет форм числа, нужных языку, по данным CLDR из Node: суффиксы i18next, вложенные `one`/`other`, ICU, gettext | ошибка |
| `tags` | теги HTML и `<0>` потеряны, лишние или не закрыты | ошибка |
| `syntax` | файл не читается, сообщение ICU сломано | ошибка |
| `extra`, `duplicate` | ключа нет в исходном файле; ключ записан дважды | предупреждение |
| `same` | фраза совпадает с исходной | предупреждение |
| `space`, `length` | другие пробелы по краям; текст намного длиннее исходного | предупреждение |
| `fuzzy` | запись `.po`, которую никто не подтвердил | предупреждение |
| `address` | в одном файле смешаны «ты» и «вы» (de, fr, es, it, ru, pl) | предупреждение |

`address` показывает строки, которых меньше, и оба счётчика:

```
  line 7    warning  address     hint: informal "dein" (this file: 1 informal, 2 formal)
```

Для русского это значит, что `item_one` и `item_other` мало: нужны ещё `item_few` (2, 3, 4) и `item_many` (0, 5, 6).

## Как дописать ключи

`--write-missing` ставит новые ключи туда же, где они стоят в исходном файле. Остальные строки не меняются, отступы и CRLF сохраняются. Формы числа добавляются по правилам языка перевода, а не английского:

```diff
-    "home": "Strona główna"
+    "home": "Strona główna",
+    "settings": "TODO: Settings"
```

Без `--todo` новый текст пустой. И пустые, и помеченные ключи остаются в отчёте, пока их не переведут.

## Опции

| Опция | Что делает |
| :- | :- |
| `--source <язык>` | исходный язык (по умолчанию `en`) |
| `--allow-same "Acme Cloud"` | название, одинаковое во всех языках (можно повторять) |
| `--skip length,extra` | выключить правила |
| `--write-missing`, `--todo` | дописать недостающие ключи |
| `--strict`, `--all`, `--json` | считать предупреждения ошибками; показать всё; вывод для программ |

## Ограничения

- Проверяется форма, а не смысл. Неверный перевод с правильными подстановками пройдёт.
- Правило `same` осторожное: «Email», «Status» и названия продуктов не попадают в отчёт, поэтому часть непереведённых одиночных слов останется незамеченной.
- Формы, которые нужны только дробям или ровным миллионам (например, «many» во французском), не требуются.
- Сообщение ICU с `one`, `few` и `other` для русского и польского принимается: целые числа там попадают в `other`.
- `address` учитывает только однозначные слова. Немецкое «Sie» в начале предложения, «вы» и «vous» в файле на «ты» (это может быть множественное число), «ustedes» и глаголы без местоимения («Seleccione») не считаются, поэтому часть случаев пропускается. Вежливое обращение в итальянском и польском видно только с заглавной буквы. Готовые сообщения от одного пользователя другому («Твой друг Алекс») могут отличаться по праву: для них есть `--skip address`. Португальского и нидерландского нет.
- YAML и файлы переводов на JavaScript не читаются, лишние ключи в коде не ищутся.

Инструмент опробован на открытых переводах Mastodon, Excalidraw, Django и Flutter Gallery, а правило `address` ещё и на переводах Grafana, Immich, Element, Jellyfin, Bitwarden и Habitica. Найденные там ложные срабатывания исправлены или описаны выше.

**Похожие инструменты:** [i18n-check](https://github.com/lingualdev/i18n-check) читает ещё и YAML и находит неиспользуемые ключи в коде. [i18next-cli](https://github.com/i18next/i18next-cli) собирает ключи для i18next. [i18n-tasks](https://github.com/glebm/i18n-tasks) сделан для Ruby.

<!-- family -->
## Другие инструменты

Маленькие, без зависимостей, каждый делает одно дело.

| | |
| :- | :- |
| **Экономия токенов** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Дизайн** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Безопасность** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Код и агенты** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Разработка ИИ-приложений** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Тексты и данные** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

Лицензия: MIT
