const fs = require("fs");
const path = require("path");
const { test } = require("node:test");
const assert = require("node:assert");
const { JSDOM } = require("jsdom");

const ADMIN_JS = fs.readFileSync(
  path.join(__dirname, "..", "public", "js", "admin.js"),
  "utf8",
);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const row = (id) => `
    <tr data-row-id="${id}"><td><div>
      <button class="delete-btn text-red-500 hover:bg-red-50" data-id="${id}">Delete</button>
    </div></td></tr>`;

const BODY = `
  <button id="trashAllBtn" class="text-red-500 hover:bg-red-50">Trash all</button>
  <span id="paste-count">2 total</span>
  <div data-paste-table><table><tbody>${row(5)}${row(6)}</tbody></table></div>
  <div data-pagination>pages</div>
  <template id="empty-state-tpl"><p>No pastes yet.</p></template>`;

const load = (fetchStub) => {
  const dom = new JSDOM(
    `<!doctype html><html><head><meta name="csrf-token" content="tok"></head><body>${BODY}</body></html>`,
    { runScripts: "outside-only", url: "http://localhost/" },
  );
  const { window } = dom;
  const calls = [];
  window.fetch = async (url, init) => {
    calls.push({ url, init });
    return fetchStub(url, init);
  };
  window.eval(ADMIN_JS);
  const doc = window.document;
  return { window, doc, calls, trash: doc.getElementById("trashAllBtn") };
};

test("admin: trash all asks 'Delete all N?' and cancels", () => {
  const { doc, trash, calls } = load(async () => ({ ok: true, status: 204 }));
  trash.click();
  assert.strictEqual(trash.textContent, "Delete all 2?");
  doc.getElementById("trashAllCancel").click();
  assert.strictEqual(trash.textContent, "Trash all");
  assert.strictEqual(doc.getElementById("trashAllCancel"), null);
  assert.strictEqual(calls.length, 0);
});

test("admin: confirmed trash all empties the page and resets the URL", async () => {
  const { window, doc, trash, calls } = load(async () => ({
    ok: true,
    status: 204,
  }));
  window.history.pushState(null, "", "/admin?page=3");
  trash.click();
  trash.click();
  await flush();
  assert.strictEqual(calls[0].url, "/admin/pastes");
  assert.strictEqual(calls[0].init.method, "DELETE");
  assert.strictEqual(calls[0].init.headers["x-csrf-token"], "tok");
  assert.strictEqual(doc.querySelector("[data-paste-table]"), null);
  assert.strictEqual(doc.querySelector("[data-pagination]"), null);
  assert.ok(doc.body.textContent.includes("No pastes yet."));
  assert.strictEqual(doc.getElementById("paste-count").textContent, "0 total");
  assert.strictEqual(doc.getElementById("trashAllBtn"), null);
  assert.strictEqual(
    window.location.pathname + window.location.search,
    "/admin",
  );
});

test("admin: trash all failures say why and keep the rows", async () => {
  for (const [status, label] of [
    [401, "Logged out"],
    [403, "Reload page"],
    [500, "Error"],
  ]) {
    const { doc, trash } = load(async () => ({ ok: false, status }));
    trash.click();
    trash.click();
    await flush();
    assert.strictEqual(trash.textContent, label, String(status));
    assert.strictEqual(trash.disabled, false);
    assert.strictEqual(doc.querySelectorAll("tr[data-row-id]").length, 2);
  }
});

test("admin: trash all network error shows Error", async () => {
  const { trash } = load(async () => {
    throw new TypeError("offline");
  });
  trash.click();
  trash.click();
  await flush();
  assert.strictEqual(trash.textContent, "Error");
  assert.strictEqual(trash.disabled, false);
});

test("admin: single deletes update the trash label and hide it at zero", async () => {
  const { window, doc, trash } = load(async () => ({ ok: true, status: 200 }));
  const [first, second] = doc.querySelectorAll(".delete-btn");
  first.click();
  first.click();
  await new Promise((r) => setTimeout(r, 250));
  trash.click();
  assert.strictEqual(trash.textContent, "Delete all 1?");
  doc.getElementById("trashAllCancel").click();
  second.click();
  second.click();
  await new Promise((r) => setTimeout(r, 250));
  assert.strictEqual(doc.getElementById("trashAllBtn"), null);
  assert.ok(window.document.body.textContent.includes("No pastes yet."));
});

test("admin: a failed single delete says why and keeps the row", async () => {
  const { doc } = load(async () => ({ ok: false, status: 401 }));
  const btn = doc.querySelector(".delete-btn");
  btn.click();
  btn.click();
  await flush();
  assert.strictEqual(btn.textContent, "Logged out");
  assert.strictEqual(doc.querySelectorAll("tr[data-row-id]").length, 2);
});
