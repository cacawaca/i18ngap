export const CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'];
const cache = new Map();

// Categories that whole numbers up to 10,000 really use, with sample numbers. CLDR also lists some that only fractions
// ("other" in Russian) or exact millions ("many" in French) use; asking for those would be noise.
export function neededCategories(locale, type = 'cardinal') {
  const id = `${locale} ${type}`;
  if (!cache.has(id)) {
    const rules = new Intl.PluralRules(locale, { type });
    const samples = new Map();
    for (let n = 0; n <= 10000; n = n < 210 ? n + 1 : n + 997) {
      const category = rules.select(n);
      if (!samples.has(category)) samples.set(category, []);
      samples.get(category).push(n);
    }
    cache.set(id, new Map(CATEGORIES.filter((category) => samples.has(category)).map((category) => [category, samples.get(category)])));
  }
  return cache.get(id);
}

export const allCategories = (locale, type = 'cardinal') => new Intl.PluralRules(locale, { type }).resolvedOptions().pluralCategories;

const SUFFIX = /^(.*?)([._]ordinal)?([._])(zero|one|two|few|many|other)$/s;

// Finds families such as item_one / item_other (i18next) or item.one / item.other (Rails, nested JSON).
// Returns Map(key -> { base, category, type }) and Map(base -> { separator, type, categories }).
export function pluralFamilies(keys, locale) {
  const families = new Map();
  for (const key of keys) {
    const m = SUFFIX.exec(key);
    if (!m) continue;
    const base = `${m[1]}${m[2] ?? ''}`;
    const id = `${base}${m[3]}`;
    if (!families.has(id)) families.set(id, { base, separator: m[3], type: m[2] ? 'ordinal' : 'cardinal', categories: [] });
    families.get(id).categories.push(m[4]);
  }
  for (const [id, { categories, type }] of families) {
    const possible = new Set([...allCategories(locale, type), 'zero']);
    // { one: "One", two: "Two", other: "Other" } in English is an ordinary list of words.
    if (!categories.includes('other') || categories.some((category) => !possible.has(category)) || (categories.length < 2 && allCategories(locale, type).length > 1)) families.delete(id);
  }
  return families;
}

export function familyOf(key, families) {
  const m = SUFFIX.exec(key);
  const id = m && `${m[1]}${m[2] ?? ''}${m[3]}`;
  return id && families.has(id) ? { id, category: m[4], ...families.get(id) } : null;
}
