// JSON with positions: needed to report line numbers, notice duplicate keys and insert text without reformatting the file.
// Node: { type: 'object' | 'array' | 'string' | 'other', start, end, value?, members?: [{ key, keyStart, node }] }
export class ParseError extends Error {
  constructor(message, index) { super(message); this.index = index; }
}

export function parseJson(text) {
  let i = text.startsWith('\uFEFF') ? 1 : 0;
  const fail = (message) => { throw new ParseError(message, i); };
  const space = () => { while (i < text.length && ' \t\r\n'.includes(text[i])) i++; };

  const string = () => {
    const start = i;
    const m = /"(?:[^"\\\u0000-\u001F]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
    m.lastIndex = i;
    const found = m.exec(text);
    if (!found) fail('broken string (missing quote, raw line break or wrong escape)');
    i += found[0].length;
    return { type: 'string', start, end: i, value: JSON.parse(found[0]) };
  };

  const container = (type, close) => {
    const node = { type, start: i++, end: 0, members: [] };
    space();
    if (text[i] === close) { node.end = ++i; return node; }
    for (;;) {
      space();
      const keyStart = i;
      let key = String(node.members.length);
      if (type === 'object') {
        if (text[i] !== '"') fail(text[i] === '}' ? 'trailing comma' : 'expected a key in double quotes');
        key = string().value;
        space();
        if (text[i] !== ':') fail('expected ":" after the key');
        i++;
        space();
      }
      node.members.push({ key, keyStart, node: value() });
      space();
      if (text[i] === ',') { i++; continue; }
      if (text[i] === close) { node.end = ++i; return node; }
      fail(i >= text.length ? 'the file ends too early' : `expected "," or "${close}"`);
    }
  };

  const value = () => {
    if (text[i] === '{') return container('object', '}');
    if (text[i] === '[') return container('array', ']');
    if (text[i] === '"') return string();
    const m = /(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w.])/y;
    m.lastIndex = i;
    const found = m.exec(text);
    if (!found) fail(i >= text.length ? 'the file ends too early' : 'expected a value');
    const start = i;
    i += found[0].length;
    return { type: 'other', start, end: i };
  };

  space();
  const root = value();
  space();
  if (i < text.length) fail('unexpected text after the end of the JSON');
  if (root.type !== 'object') throw new ParseError('expected an object with translations', root.start);
  return root;
}

// entries: [{ key: 'a.b', path: ['a', 'b'], text, index }]; an array index is a number in the path
export function jsonEntries(root, { arb = false } = {}) {
  const entries = [];
  const walk = (node, path) => {
    for (const { key, keyStart, node: child } of node.members) {
      if (arb && !path.length && key.startsWith('@')) continue; // metadata, not messages
      const next = [...path, node.type === 'array' ? Number(key) : key];
      if (child.members) walk(child, next);
      else entries.push({ key: next.join('.'), path: next, text: child.type === 'string' ? child.value : null, index: keyStart });
    }
  };
  walk(root, []);
  return entries;
}

/**
 * Inserts missing members into the text of a JSON file, next to their neighbours from the source file.
 * wanted: ordered tree, Map(key -> Map | { value } | null); null means "exists in the target, only an anchor".
 */
export function insertJson(text, root, wanted) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const lineIndent = (index) => /^[ \t]*/.exec(text.slice(text.lastIndexOf('\n', index - 1) + 1))[0];
  const firstMember = root.members[0];
  const unit = firstMember && text.slice(root.start, firstMember.keyStart).includes('\n') ? lineIndent(firstMember.keyStart).slice(lineIndent(root.start).length) || '  ' : '  ';
  const edits = [];

  const render = (tree, indent) => {
    if (!(tree instanceof Map)) return JSON.stringify(tree.value);
    const isArray = typeof [...tree.keys()][0] === 'number';
    const lines = [...tree].filter(([, child]) => child).map(([key, child]) => `${indent}${unit}${isArray ? '' : `${JSON.stringify(key)}: `}${render(child, indent + unit)}`);
    return `${isArray ? '[' : '{'}${eol}${lines.join(`,${eol}`)}${eol}${indent}${isArray ? ']' : '}'}`;
  };

  const sync = (tree, node) => {
    const multiline = !node.members.length || text.slice(node.start, node.members[0].keyStart).includes('\n');
    const indent = node.members.length && multiline ? lineIndent(node.members[0].keyStart) : lineIndent(node.start) + unit;
    const separator = multiline ? eol + indent : ' ';
    let anchor = null;
    let pending = [];
    const flush = () => {
      if (!pending.length) return;
      const items = pending.map(([key, child]) => `${node.type === 'object' ? `${JSON.stringify(key)}: ` : ''}${render(child, multiline ? indent : '')}`).join(`,${separator}`);
      if (anchor) edits.push({ at: anchor.node.end, insert: `,${separator}${items}` });
      else if (node.members.length) edits.push({ at: node.members[0].keyStart, insert: `${items},${separator}` });
      else edits.push({ at: node.start + 1, remove: node.end - node.start - 2, insert: `${eol}${indent}${items}${eol}${lineIndent(node.start)}` });
      pending = [];
    };
    for (const [key, child] of tree) {
      const existing = node.members.findLast((member) => member.key === String(key));
      if (existing) {
        flush();
        anchor = existing;
        if (child instanceof Map && existing.node.members) sync(child, existing.node);
      } else if (child && !(child instanceof Map && !hasValue(child))) pending.push([key, child]);
    }
    flush();
  };
  sync(wanted, root);
  return applyEdits(text, edits);
}

const hasValue = (tree) => [...tree.values()].some((child) => child && (!(child instanceof Map) || hasValue(child)));

export function applyEdits(text, edits) {
  let result = text;
  for (const { at, remove = 0, insert } of [...edits].sort((a, b) => b.at - a.at)) result = result.slice(0, at) + insert + result.slice(at + remove);
  return result;
}
