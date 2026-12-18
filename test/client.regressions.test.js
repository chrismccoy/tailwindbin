const fs = require("fs");
const path = require("path");
const { test } = require("node:test");
const assert = require("node:assert");
const { JSDOM, VirtualConsole } = require("jsdom");

const read = (name) =>
  fs.readFileSync(path.join(__dirname, "..", "public", "js", name), "utf8");
const ADMIN_JS = read("admin.js");
const APP_JS = read("app.js");

const ROW_FADE_WAIT_MS = 250;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const row = (id) => `
    <tr data-row-id="${id}"><td><div>
      <button class="delete-btn text-red-500 hover:bg-red-50" data-id="${id}">Delete</button>
    </div></td></tr>`;

const loadAdmin = ({
  rows = [5, 6],
  count = rows.length,
  url = "http://localhost/admin",
  fetchStub,
}) => {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (e) => errors.push(e.message));
  const body = `
    <button id="trashAllBtn" class="text-red-500 hover:bg-red-50">Trash all</button>
    <span id="paste-count">${count} total</span>
    <div data-paste-table><table><tbody>${rows.map(row).join("")}</tbody></table></div>
    <div data-pagination>pages</div>
    <template id="empty-state-tpl"><p>No pastes yet.</p></template>`;
  const dom = new JSDOM(
    `<!doctype html><html><head><meta name="csrf-token" content="tok"></head><body>${body}</body></html>`,
    { runScripts: "outside-only", url, virtualConsole },
  );
  const { window } = dom;
  window.fetch = async (u, init) => fetchStub(u, init);
  window.eval(ADMIN_JS);
  return { window, doc: window.document, errors };
};

test("admin: a successful delete whose row is gone does not show Error", async () => {
  const { doc } = loadAdmin({
    fetchStub: async () => ({ ok: true, status: 200 }),
  });
  doc.querySelector('tr[data-row-id="5"]').removeAttribute("data-row-id");
  const btn = doc.querySelector('.delete-btn[data-id="5"]');
  btn.click();
  btn.click();
  await wait(ROW_FADE_WAIT_MS);
  assert.notStrictEqual(btn.textContent, "Error");
  assert.strictEqual(doc.getElementById("paste-count").textContent, "1 total");
});

test("admin: deleting the last row on a later page goes back a page instead of 'No pastes'", async () => {
  const { doc, errors } = loadAdmin({
    rows: [7],
    count: 21,
    url: "http://localhost/admin?page=2",
    fetchStub: async () => ({ ok: true, status: 200 }),
  });
  const btn = doc.querySelector(".delete-btn");
  btn.click();
  btn.click();
  await wait(ROW_FADE_WAIT_MS);
  assert.ok(!doc.body.textContent.includes("No pastes yet."));
  assert.ok(
    errors.some((m) => /navigation/i.test(m)),
    errors.join(" | "),
  );
});

test("admin: a failed delete drops the confirm styling", async () => {
  const { doc } = loadAdmin({
    fetchStub: async () => ({ ok: false, status: 500 }),
  });
  const btn = doc.querySelector(".delete-btn");
  btn.click();
  btn.click();
  await wait(0);
  assert.strictEqual(btn.textContent, "Error");
  assert.ok(btn.classList.contains("hover:bg-red-50"));
  assert.ok(!btn.classList.contains("bg-red-50"));
});

test("admin: a 404 delete removes the row, since the paste is already gone", async () => {
  const { doc } = loadAdmin({
    fetchStub: async () => ({ ok: false, status: 404 }),
  });
  const btn = doc.querySelector('.delete-btn[data-id="5"]');
  btn.click();
  btn.click();
  await wait(ROW_FADE_WAIT_MS);
  assert.strictEqual(doc.querySelector('tr[data-row-id="5"]'), null);
  assert.strictEqual(doc.getElementById("paste-count").textContent, "1 total");
});

test("app: an older file read finishing last does not replace a newer selection", () => {
  const dom = new JSDOM(
    `<!doctype html><html><body>
      <form id="form" data-max-bytes="700000">
        <input id="file-input" type="file" hidden />
        <input id="content-input" type="hidden" name="content" />
        <button class="tab" data-panel="upload"></button>
        <button class="tab" data-panel="tailwind"></button>
        <div class="panel" id="panel-upload">
          <div id="dropzone"></div>
          <div id="file-name" class="hidden"></div>
          <div id="upload-error" class="hidden"></div>
          <button id="browse-btn" type="button"></button>
          <button id="upload-submit" disabled></button>
        </div>
        <div class="panel hidden" id="panel-tailwind">
          <textarea id="tailwind-editor"></textarea>
          <div id="tailwind-error" class="hidden"></div>
          <button id="tailwind-submit" disabled></button>
        </div>
      </form></body></html>`,
    { runScripts: "outside-only", url: "http://localhost/" },
  );
  const { window } = dom;
  const reads = [];
  window.FileReader = class {
    readAsText(file) {
      reads.push({ reader: this, file });
    }
  };
  window.eval(APP_JS);
  const doc = window.document;
  const drop = (file) => {
    const evt = new window.Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(evt, "dataTransfer", { value: { files: [file] } });
    doc.getElementById("dropzone").dispatchEvent(evt);
  };
  drop(new window.File(["A"], "a.html"));
  drop(new window.File(["B"], "b.html"));
  reads[1].reader.onload({ target: { result: "B" } });
  reads[0].reader.onload({ target: { result: "A" } });
  assert.strictEqual(doc.getElementById("content-input").value, "B");
  assert.strictEqual(doc.getElementById("file-name").textContent, "✓ b.html");
});
