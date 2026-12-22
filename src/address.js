// Formal and informal address ("Sie"/"du") mixed in one file. Only words that cannot mean anything else count as
// evidence; verbs are not looked at, because "seleccione" or "klicken" alone prove nothing.
const words = (list) => new Set(list.split(' '));
const PERSONAL_FR = /^\s+(?:compte|mot de passe|profil|adresse|e-?mail|nom|prénom|navigateur|téléphone|identifiant|appareil|session|panier)(?!\p{L})/u;
const PERSONAL_RU = /^\s+(?:аккаунт|пароль|профиль|логин|телефон|e-?mail|email|адрес|им[яе]н?и?|корзин[аеуы]|браузер|учётн\p{L}+|учетн\p{L}+)(?!\p{L})/u;

// A formal word is "strong" when it can only be one polite person, and "weak" when it may also be a plural "you".
// In a file that says "tu", a weak "vous" may simply speak to several people, so it is not reported.
const LANGUAGES = {
  de: {
    informal: words('du dich dir dein deine deiner deinem deinen deines euch euer eure eurer eurem euren eures'),
    // Lower case is "she/they"; at the start of a sentence nobody can tell.
    formal: ({ word, inside }) => inside && (/^(?:Sie|Ihnen|Ihr(?:e[mnrs]?))$/.test(word) ? 'strong' : word === 'Ihr' && 'weak'),
  },
  fr: {
    informal: words('tu te toi ton ta tes t'),
    formal: ({ word, after }) => (/^(?:vous|votre|vos)$/i.test(word)) && (/^-même(?!s)/.test(after) || (/^votre$/i.test(word) && PERSONAL_FR.test(after)) ? 'strong' : 'weak'),
    not: ({ word, before, after }) => (/^ton$/i.test(word) && (/(?:^|[^\p{L}])(?:le|un|du|de|ce|au|quel|même)\s+$/iu.test(before) || /^ local(?!\p{L})/u.test(after))) || (/^t$/i.test(word) && (!/^['’]\p{L}/u.test(after) || /-$/.test(before))),
  },
  es: {
    informal: words('tú ti tu tus te contigo tuyo tuya tuyos tuyas vos'),
    formal: ({ word }) => /^usted$/i.test(word) && 'strong', // "ustedes" is the only plural in Latin America
  },
  it: {
    informal: words('tu te ti tuo tua tuoi tue'),
    formal: ({ word, inside }) => inside && /^(?:Lei|Suo|Sua|Suoi|Sue)$/.test(word) && 'strong',
  },
  ru: {
    informal: words('ты тебя тебе тобой тобою твой твоя твоё твое твои твоего твоей твоему твою твоим твоём твоем твоих твоими'),
    formal: ({ word, inside, after }) => /^(?:вы|вас|вам|вами|ваш(?:а|е|и|его|ей|ему|у|им|ем|их|ими)?)$/i.test(word) && ((inside && /^В/.test(word)) || (/^ваш/i.test(word) && PERSONAL_RU.test(after)) ? 'strong' : 'weak'),
  },
  pl: {
    // "ci" is left out: it also means "these".
    informal: words('ty ciebie cię tobie tobą twój twoja twoje twojego twojej twojemu twoją twoim twoich twoimi'),
    formal: ({ word, inside, after }) => inside && (/^Państw(?:o|a|u|em)$/.test(word) || (/^Pan(?:i|a|u|em|ią)?$/.test(word) && !/^\s+\p{Lu}/u.test(after))) && 'strong',
  },
};

// Text as a reader sees it, with a line break where a sentence can start and nothing where a placeholder stood.
const readable = (text) => text
  .replace(/\{\s*[\w.-]+\s*,\s*(?:plural|select|selectordinal)\s*,/g, '\n')
  .replace(/\{\{[^{}]*\}\}|\$t\([^)]*\)|[%$]\{[^{}]*\}|%\([\w.]+\)\w|\{\s*[\w.-]*\s*(?:,[^{}]*)?\}/g, ' ')
  .replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+\.\w+|`[^`]*`/g, ' ')
  .replace(/<\/?(?:b|i|u|a|em|strong|span|mark|small|\d+)(?:\s[^<>]*)?>/gi, '')
  .replace(/<[^<>]*>|[{}]/g, '\n')
  // Somebody is speaking: characters of a game may say "du" where the app says "Sie".
  .replace(/"[^"]*"|«[^»]*»|„[^“”]*[“”]|“[^”]*”|»[^«]*«/g, (quote) => (/\s\S+\s/.test(quote) ? ' … ' : quote));

/** The words of address in one message: { informal: word?, formal: word?, strong: boolean } or null. */
export function addressOf(message, language) {
  const rules = LANGUAGES[language];
  if (!rules) return null;
  const text = readable(message);
  const found = { informal: undefined, formal: undefined, strong: false };
  for (const m of text.matchAll(/[\p{L}\p{M}]+/gu)) {
    const word = m[0];
    if (word.length > 1 && word === word.toUpperCase()) continue; // "TI" is an IT department
    const before = text.slice(0, m.index);
    const after = text.slice(m.index + word.length);
    if (/[\\/_=·]$/.test(before) || /^[\\/_=·]/.test(after) || (language !== 'fr' && (/[-.]$/.test(before) || /^-/.test(after)))) continue; // part of a path, a name or "cet·te"
    const token = { word, before, after, inside: /[\p{L},;]["'»«“”„’)]*[ \t\u00a0]+["'»«“”„‘(]*$/u.test(before) };
    if (rules.not?.(token)) continue;
    if (rules.informal.has(word.toLowerCase())) { found.informal ??= word; continue; }
    const kind = rules.formal(token);
    if (!kind) continue;
    if (!found.formal || (kind === 'strong' && !found.strong)) found.formal = word;
    if (kind === 'strong') found.strong = true;
  }
  return found.informal || found.formal ? found : null;
}

/** Strings that address the reader differently from most of the file: [{ entry, message }] */
export function mixedAddress(entries, locale) {
  const language = locale && new Intl.Locale(locale).language;
  if (!LANGUAGES[language]) return [];
  const used = [];
  for (const { entry, text } of entries) {
    const found = addressOf(text, language);
    // "Ihr" next to "euch" is the plural of "du".
    if (found?.informal && found.formal && !found.strong) found.formal = undefined;
    if (found) used.push({ entry, ...found });
  }
  const informal = used.filter((item) => item.informal).length;
  const formal = used.filter((item) => item.formal).length;
  const familiar = informal > formal;
  const counts = `this file: ${informal} informal, ${formal} formal`;
  return used.flatMap(({ entry, informal: a, formal: b, strong }) => {
    if (a && b) return [{ entry, message: `informal "${a}" and formal "${b}" in one text (${counts})` }];
    if (familiar ? b && strong : a && formal) return [{ entry, message: `${familiar ? 'formal' : 'informal'} "${familiar ? b : a}" (${counts})` }];
    return [];
  });
}
