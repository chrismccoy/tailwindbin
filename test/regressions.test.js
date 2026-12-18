const { test, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const { ready } = require("./helpers/setup");
const app = require("../server");
const db = require("../lib/db");
const pasteService = require("../services/paste");

const formTokenFrom = (html) => /name="_csrf" value="([^"]+)"/.exec(html)[1];
const metaTokenFrom = (html) =>
  /name="csrf-token" content="([^"]+)"/.exec(html)[1];
const cookieFrom = (res, name) =>
  (res.headers["set-cookie"] || [])
    .map((c) => c.split(";")[0])
    .find((c) => c.startsWith(`${name}=`));

const signedInAgent = async () => {
  const agent = request.agent(app);
  const csrf = formTokenFrom((await agent.get("/admin/login")).text);
  const login = await agent
    .post("/admin/login")
    .type("form")
    .send({ _csrf: csrf, username: "admin", password: "pw" });
  const dashboard = await agent.get("/admin");
  return { agent, login, dashboard, token: metaTokenFrom(dashboard.text) };
};

const anonymousCsrf = async () => {
  const res = await request(app).get("/");
  return { cookie: cookieFrom(res, "__csrf"), token: formTokenFrom(res.text) };
};

before(() => ready);
after(() => db.destroy());

test("preview response is sandboxed so paste scripts never run as the app origin", async () => {
  const paste = await pasteService.createPaste("<p>x</p>");
  const res = await request(app).get(`/tailwind/${paste.key}/preview`);
  const csp = res.headers["content-security-policy"];
  assert.match(csp, /(^|;\s*)sandbox allow-scripts(\s*;|$)/);
  assert.ok(!csp.includes("allow-same-origin"));
});

test("an anonymous CSRF token does not authorize an admin request", async () => {
  await pasteService.createPaste("<p>keep</p>");
  const { login } = await signedInAgent();
  const sid = cookieFrom(login, "connect.sid");
  const anon = await anonymousCsrf();
  const res = await request(app)
    .delete("/admin/pastes")
    .set("Cookie", `${sid}; ${anon.cookie}`)
    .set("x-csrf-token", anon.token)
    .set("Accept", "application/json");
  assert.strictEqual(res.status, 403);
  assert.ok((await db("tailwinds").count("id as n").first()).n > 0);
});

test("admin sessions are kept in the database, not in process memory", async () => {
  await db("sessions").del();
  await signedInAgent();
  const { n } = await db("sessions").count("sid as n").first();
  assert.ok(n > 0);
});

test("content that grows past the body limit when URL-encoded is still accepted", async () => {
  const agent = request.agent(app);
  const token = formTokenFrom((await agent.get("/")).text);
  const content = "<>".repeat(150_000);
  const res = await agent
    .post("/tailwind/create")
    .type("form")
    .send({ _csrf: token, content });
  assert.strictEqual(res.status, 302);
});

test("a body the parser rejects as too large is a 413, not a 500", async () => {
  const agent = request.agent(app);
  const token = formTokenFrom((await agent.get("/")).text);
  const res = await agent
    .post("/tailwind/create")
    .set("x-csrf-token", token)
    .type("form")
    .send(`content=${"a".repeat(2_200_000)}`);
  assert.strictEqual(res.status, 413);
});

test("POST /tailwind/create with an unparsed (JSON) body is a 422, not a 500", async () => {
  const agent = request.agent(app);
  const token = formTokenFrom((await agent.get("/")).text);
  const res = await agent
    .post("/tailwind/create")
    .set("x-csrf-token", token)
    .send({ content: "x" });
  assert.strictEqual(res.status, 422);
});

test("POST /tailwind/create with a repeated content field is a 422, not a 500", async () => {
  const agent = request.agent(app);
  const token = formTokenFrom((await agent.get("/")).text);
  const res = await agent
    .post("/tailwind/create")
    .type("form")
    .send(`_csrf=${encodeURIComponent(token)}&content=a&content=b`);
  assert.strictEqual(res.status, 422);
});

test("POST /admin/login with an unparsed (JSON) body is a 401, not a 500", async () => {
  const agent = request.agent(app);
  const token = formTokenFrom((await agent.get("/admin/login")).text);
  const res = await agent
    .post("/admin/login")
    .set("x-csrf-token", token)
    .send({ username: "x" });
  assert.strictEqual(res.status, 401);
});

test("DELETE /admin/pastes/:id rejects ids with trailing junk and 404s a missing id", async () => {
  const { agent, token } = await signedInAgent();
  const del = (id) =>
    agent
      .delete(`/admin/pastes/${id}`)
      .set("x-csrf-token", token)
      .set("Accept", "application/json");
  assert.strictEqual((await del("12abc")).status, 400);
  assert.strictEqual((await del("999999")).status, 404);
});

test("GET /admin with a page past the last one redirects to the last page", async () => {
  await db("tailwinds").del();
  await pasteService.createPaste("<p>only</p>");
  const { agent } = await signedInAgent();
  const res = await agent.get("/admin?page=99");
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.location, "/admin?page=1");
});

test("an unknown URL gets a generic 404 message, not one about pastes", async () => {
  const res = await request(app).get("/no/such/page");
  assert.strictEqual(res.status, 404);
  assert.doesNotMatch(res.text, /The paste you(&#39;|')re looking for/);
});

test("a signed-out browser form POST to /admin/logout redirects to the login page", async () => {
  const anon = await anonymousCsrf();
  const res = await request(app)
    .post("/admin/logout")
    .set("Cookie", anon.cookie)
    .set("Accept", "text/html")
    .type("form")
    .send({ _csrf: anon.token });
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.location, "/admin/login");
});

test("spoofed X-Forwarded-For headers do not get around the login rate limit", async () => {
  // Tests run behind one trusted proxy (TRUST_PROXY=1), which appends the real address
  // (loopback here) last. Varying the visitor-supplied entries must not reset the limit.
  const statuses = [];
  for (let i = 0; i < 12; i++) {
    const agent = request.agent(app);
    const token = formTokenFrom((await agent.get("/admin/login")).text);
    const res = await agent
      .post("/admin/login")
      .set("X-Forwarded-For", `203.0.113.${i + 1}, 127.0.0.1`)
      .type("form")
      .send({ _csrf: token, username: "admin", password: "wrong" });
    statuses.push(res.status);
  }
  assert.ok(statuses.includes(429), `statuses: ${statuses.join(",")}`);
});
