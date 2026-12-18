const { test, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const { JSDOM } = require("jsdom");
const { ready } = require("./helpers/setup");
const app = require("../server");
const db = require("../lib/db");
const pasteService = require("../services/paste");
const { nofollowLinks } = require("../lib/inject");

const ROBOTS_META = /<meta name="robots" content="noindex"/;
const SHARE_ROBOTS_META = /<meta name="robots" content="noindex, nofollow"/;
const UGC_REL = "nofollow ugc noopener noreferrer";

const formTokenFrom = (html) => /name="_csrf" value="([^"]+)"/.exec(html)[1];

const relsOf = (html) =>
  [...new JSDOM(html).window.document.querySelectorAll("a, area")].map((el) =>
    el.getAttribute("rel"),
  );

before(() => ready);
after(() => db.destroy());

test("share, raw, preview and share 404 URLs send X-Robots-Tag: noindex, nofollow", async () => {
  const paste = await pasteService.createPaste("<p>hi</p>");
  const urls = [
    `/tailwind/${paste.key}`,
    `/tailwind/${paste.key}/raw`,
    `/tailwind/${paste.key}/preview`,
    "/tailwind/doesnotexist",
    "/tailwind/doesnotexist/raw",
    "/tailwind/doesnotexist/preview",
    `/tailwind/${paste.key}/nope`,
  ];
  for (const url of urls) {
    const res = await request(app).get(url);
    assert.strictEqual(res.headers["x-robots-tag"], "noindex, nofollow", url);
  }
});

test("creating a paste redirects with X-Robots-Tag: noindex, nofollow", async () => {
  const agent = request.agent(app);
  const token = formTokenFrom((await agent.get("/")).text);
  const res = await agent
    .post("/tailwind/create")
    .type("form")
    .send({ _csrf: token, content: "<p>x</p>" });
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers["x-robots-tag"], "noindex, nofollow");
});

test("show page, error page and preview carry the robots meta tag", async () => {
  const paste = await pasteService.createPaste("<p>hi</p>");
  for (const url of [
    `/tailwind/${paste.key}`,
    `/tailwind/${paste.key}/preview`,
  ]) {
    const res = await request(app).get(url);
    assert.match(res.text, SHARE_ROBOTS_META, url);
  }
  const error = await request(app).get("/tailwind/doesnotexist");
  assert.match(error.text, /<meta name="robots" content="noindex" \/>/);
});

test("home page and static assets are indexable", async () => {
  for (const url of ["/", "/css/app.css", "/js/app.js"]) {
    const res = await request(app).get(url);
    assert.strictEqual(res.status, 200, url);
    assert.strictEqual(res.headers["x-robots-tag"], undefined, url);
  }
  assert.doesNotMatch((await request(app).get("/")).text, ROBOTS_META);
});

test("admin pages send no-store, noindex and the robots meta tag", async () => {
  for (const url of ["/admin/login", "/admin", "/admin/nope"]) {
    const res = await request(app).get(url);
    assert.strictEqual(res.headers["cache-control"], "no-store", url);
    assert.strictEqual(res.headers["x-robots-tag"], "noindex", url);
  }
  assert.match((await request(app).get("/admin/login")).text, ROBOTS_META);

  const agent = request.agent(app);
  const token = formTokenFrom((await agent.get("/admin/login")).text);
  await agent
    .post("/admin/login")
    .type("form")
    .send({ _csrf: token, username: "admin", password: "pw" });
  const dashboard = await agent.get("/admin");
  assert.strictEqual(dashboard.status, 200);
  assert.strictEqual(dashboard.headers["cache-control"], "no-store");
  assert.strictEqual(dashboard.headers["x-robots-tag"], "noindex");
  assert.match(dashboard.text, ROBOTS_META);
});

test("preview links get rel nofollow ugc noopener noreferrer", async () => {
  const paste = await pasteService.createPaste(
    '<a href="https://spam.example">a</a><a rel="author" href="https://b.example">b</a>',
  );
  const res = await request(app).get(`/tailwind/${paste.key}/preview`);
  assert.deepStrictEqual(relsOf(res.text), [UGC_REL, `author ${UGC_REL}`]);
});

test("nofollowLinks merges rel without duplicates and leaves non-link markup alone", () => {
  const cases = [
    ['<a href="x">x</a>', [UGC_REL]],
    ["<A HREF=x REL=NOFOLLOW>x</A>", ["NOFOLLOW ugc noopener noreferrer"]],
    ["<a rel href=y>y</a>", [UGC_REL]],
    [`<a rel='me "x"' title="1>2">z</a>`, [`me "x" ${UGC_REL}`]],
    [
      '<a href=x rel="ugc" rel="other">x</a>',
      ["ugc nofollow noopener noreferrer"],
    ],
    ['<map><area href="/m"></map><a/>', [UGC_REL, UGC_REL]],
  ];
  for (const [html, rels] of cases)
    assert.deepStrictEqual(relsOf(nofollowLinks(html)), rels, html);

  for (const html of [
    '<div title="<a href=z>">t</div>',
    "<!-- <a href=c> -->",
    '<script>var s = "<a href=e>";</script>',
    "<textarea><a href=g></textarea>",
    "<title><a href=t></title>",
  ]) {
    assert.strictEqual(nofollowLinks(html), html);
  }
});
