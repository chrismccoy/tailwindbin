const { test, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const { ready } = require("./helpers/setup");
const app = require("../server");
const db = require("../lib/db");
const pasteService = require("../services/paste");

const tokenFrom = (html) => /name="csrf-token" content="([^"]+)"/.exec(html)[1];
const formTokenFrom = (html) => /name="_csrf" value="([^"]+)"/.exec(html)[1];

const signedInAgent = async () => {
  const agent = request.agent(app);
  const login = await agent.get("/admin/login");
  const csrf = formTokenFrom(login.text);
  await agent
    .post("/admin/login")
    .type("form")
    .send({ _csrf: csrf, username: "admin", password: "pw" });
  const dashboard = await agent.get("/admin");
  return { agent, token: tokenFrom(dashboard.text), dashboard };
};

before(() => ready);
after(() => db.destroy());

test("dashboard shows Trash all only when there are pastes", async () => {
  await db("tailwinds").del();
  let { dashboard } = await signedInAgent();
  assert.ok(!dashboard.text.includes('id="trashAllBtn"'));

  await pasteService.createPaste("<p>one</p>");
  ({ dashboard } = await signedInAgent());
  assert.ok(dashboard.text.includes('id="trashAllBtn"'));
  for (const hook of [
    "data-paste-table",
    'id="paste-count"',
    'id="empty-state-tpl"',
  ]) {
    assert.ok(dashboard.text.includes(hook), hook);
  }
});

test("DELETE /admin/pastes removes every paste", async () => {
  await pasteService.createPaste("<p>a</p>");
  await pasteService.createPaste("<p>b</p>");
  const { agent, token } = await signedInAgent();
  const res = await agent
    .delete("/admin/pastes")
    .set("x-csrf-token", token)
    .set("Accept", "application/json");
  assert.strictEqual(res.status, 204);
  assert.strictEqual(
    await db("tailwinds")
      .count("id as n")
      .first()
      .then((r) => r.n),
    0,
  );
});

test("DELETE /admin/pastes without the CSRF header is 403", async () => {
  await pasteService.createPaste("<p>keep</p>");
  const { agent } = await signedInAgent();
  const res = await agent
    .delete("/admin/pastes")
    .set("Accept", "application/json");
  assert.strictEqual(res.status, 403);
  assert.ok((await db("tailwinds").count("id as n").first()).n > 0);
});

test("DELETE /admin/pastes when signed out is 401, not a redirect", async () => {
  await pasteService.createPaste("<p>keep</p>");
  const agent = request.agent(app);
  const token = formTokenFrom((await agent.get("/admin/login")).text);
  const res = await agent
    .delete("/admin/pastes")
    .set("x-csrf-token", token)
    .set("Accept", "application/json");
  assert.strictEqual(res.status, 401);
  assert.ok((await db("tailwinds").count("id as n").first()).n > 0);
});

test("signed out GET /admin still redirects to the login page", async () => {
  const res = await request(app).get("/admin");
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.location, "/admin/login");
});
