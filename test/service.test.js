const { test, before, after } = require("node:test");
const assert = require("node:assert");
const { ready } = require("./helpers/setup");
const db = require("../lib/db");
const pasteService = require("../services/paste");

before(() => ready);
after(() => db.destroy());

test("deleteAll removes every row and returns the count", async () => {
  await db("tailwinds").del();
  await pasteService.createPaste("<p>a</p>");
  await pasteService.createPaste("<p>b</p>");
  assert.strictEqual(await pasteService.deleteAll(), 2);
  assert.strictEqual((await pasteService.listPastes()).total, 0);
});

test("deleteAll on an empty table is a no-op", async () => {
  assert.strictEqual(await pasteService.deleteAll(), 0);
});
