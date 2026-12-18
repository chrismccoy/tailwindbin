const { TAILWIND_CDN_URL } = require("../config");

const TW_SCRIPT = `<script src="${TAILWIND_CDN_URL}"></script>`;
const ROBOTS_META = '<meta name="robots" content="noindex, nofollow" />';
const HEAD_TAGS = `${TW_SCRIPT}\n${ROBOTS_META}`;

const LINK_REL = ["nofollow", "ugc", "noopener", "noreferrer"];
const LINK_TAGS = new Set(["a", "area"]);
const RAW_TEXT_TAGS = new Set(["script", "style", "textarea", "title", "xmp"]);
const MARKUP =
  /<!--(?:>|->|[\s\S]*?(?:--!?>|$))|<[!?][^>]*>?|<\/[^a-z>][^>]*>?|<(\/?)([a-z][^\t\n\f\r />]*)/gi;
const ATTRIBUTE =
  /[\t\n\f\r /]*(?:(>)|([^\t\n\f\r />][^\t\n\f\r />=]*)(?:[\t\n\f\r ]*=[\t\n\f\r ]*("[^"]*(?:"|$)|'[^']*(?:'|$)|[^\t\n\f\r >]*))?)/y;

const findOpeningTag = (html, name) => {
  const pattern = new RegExp(`<!--[\\s\\S]*?-->|<${name}(?:\\s[^>]*)?>`, "gi");
  for (const match of html.matchAll(pattern)) {
    if (!match[0].startsWith("<!--")) return match;
  }
  return null;
};

const insertAfter = (html, match, text) => {
  const end = match.index + match[0].length;
  return html.slice(0, end) + text + html.slice(end);
};

const injectTailwind = (html) => {
  const head = findOpeningTag(html, "head");
  if (head) return insertAfter(html, head, `\n${HEAD_TAGS}`);

  const root = findOpeningTag(html, "html");
  if (root) return insertAfter(html, root, `<head>${HEAD_TAGS}</head>`);

  return `${HEAD_TAGS}\n${html}`;
};

const readAttributes = (html, from) => {
  const pattern = new RegExp(ATTRIBUTE);
  const attrs = [];
  pattern.lastIndex = from;
  let match;
  while ((match = pattern.exec(html))) {
    if (match[1]) return { attrs, end: pattern.lastIndex };
    const raw = match[3] ?? "";
    const value = /^["']/.test(raw) ? raw.slice(1, -1) : raw;
    attrs.push({
      name: match[2].toLowerCase(),
      value,
      start: match.index,
      end: pattern.lastIndex,
    });
  }
  return null;
};

const relAttribute = (value = "") => {
  const tokens = value.split(/[\t\n\f\r ]+/).filter(Boolean);
  const present = new Set(tokens.map((token) => token.toLowerCase()));
  const merged = [
    ...tokens,
    ...LINK_REL.filter((token) => !present.has(token)),
  ];
  return ` rel="${merged.join(" ").replace(/"/g, "&quot;")}"`;
};

const nofollowLinks = (html) => {
  const markup = new RegExp(MARKUP);
  let out = "";
  let cursor = 0;
  let match;
  while ((match = markup.exec(html))) {
    if (!match[2]) continue;
    const isStart = !match[1];
    const name = match[2].toLowerCase();
    const tag = readAttributes(html, markup.lastIndex);
    if (!tag) break;

    if (isStart && LINK_TAGS.has(name)) {
      const rel = tag.attrs.find((attr) => attr.name === "rel");
      const at = rel ? rel.start : markup.lastIndex;
      out += html.slice(cursor, at) + relAttribute(rel?.value);
      cursor = rel ? rel.end : at;
    }

    markup.lastIndex = tag.end;
    if (!isStart) continue;
    if (name === "plaintext") break;
    if (RAW_TEXT_TAGS.has(name)) {
      const close = new RegExp(`</${name}[\\t\\n\\f\\r />]`, "gi");
      close.lastIndex = tag.end;
      const end = close.exec(html);
      if (!end) break;
      markup.lastIndex = end.index;
    }
  }
  return out + html.slice(cursor);
};

module.exports = { injectTailwind, nofollowLinks };
