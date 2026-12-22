// ICU MessageFormat: arguments, plural and select branches. Only its structure is read, nothing is formatted.
const COMPLEX = /\{\s*[\w.-]+\s*,\s*(?:plural|select|selectordinal)\s*,/;

export const isIcu = (text) => COMPLEX.test(text);

// { args: Set, choices: [{ arg, type, options: [] }] } or { error }
export function parseIcu(message) {
  const result = { args: new Set(), choices: [] };
  let i = 0;
  const fail = (text) => { throw new SyntaxError(text); };
  const space = () => { while (/\s/.test(message[i] ?? '')) i++; };
  const word = (pattern) => { pattern.lastIndex = i; const m = pattern.exec(message); if (m) i += m[0].length; return m?.[0]; };

  const text = (nested) => {
    while (i < message.length) {
      const char = message[i];
      if (char === "'" && message[i + 1] === "'") i += 2;
      else if (char === "'" && /[{}#|]/.test(message[i + 1] ?? '')) { const end = message.indexOf("'", i + 1); i = end < 0 ? message.length : end + 1; }
      else if (char === '{') argument();
      else if (char === '}') { if (nested) return; fail('there is a "}" too many'); }
      else i++;
    }
    if (nested) fail('a "{" is never closed');
  };

  const argument = () => {
    i++;
    space();
    const arg = word(/[^\s{},]+/y) ?? fail('empty { }');
    result.args.add(arg);
    space();
    if (message[i] === '}') { i++; return; }
    if (message[i] !== ',') fail(`expected "," or "}" after "${arg}"`);
    i++;
    space();
    const type = word(/[^\s{},]+/y) ?? fail(`"${arg}" has no type after the comma`);
    space();
    if (!['plural', 'select', 'selectordinal'].includes(type)) {
      for (let depth = 1; depth > 0; i++) {
        if (i >= message.length) fail('a "{" is never closed');
        if (message[i] === '{') depth++; else if (message[i] === '}') depth--;
      }
      return;
    }
    if (message[i] !== ',') fail(`expected "," after "${type}"`);
    i++;
    const options = [];
    for (;;) {
      space();
      if (message[i] === '}') { i++; break; }
      if (word(/offset:\s*\d+/y)) continue;
      const option = word(/=?[^\s{}=,]+/y) ?? fail(i >= message.length ? 'a "{" is never closed' : `unexpected "${message[i]}" between the options of "${arg}"`);
      space();
      if (message[i] !== '{') fail(`option "${option}" has no { text }`);
      i++;
      text(true);
      i++;
      options.push(option);
    }
    result.choices.push({ arg, type, options });
  };

  try { text(false); } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { error: error.message };
  }
  return result;
}
