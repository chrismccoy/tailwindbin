process.env.TZ = "Asia/Tokyo";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { test, before, after, mock } = require("node:test");
const assert = require("node:assert");
const { ready, tmpDir } = require("./helpers/setup");
const db = require("../lib/db");
const repo = require("../repositories/paste");
const pasteService = require("../services/paste");
const Paste = require("../models/paste");
const { RateLimitError, ValidationError } = require("../lib/errors");
const { injectTailwind } = require("../lib/inject");
const { createRateLimiter } = require("../middleware/rateLimit");
const { requirePositiveInt } = require("../config/env");
const knexfile = require("../knexfile");

const flush = async () => {
  for (let i = 0; i < 5; i++)
    await new Promise((resolve) => setImmediate(resolve));
};

before(() => ready);
after(() => db.destroy());

test("repo.insert marks a duplicate key so createPaste can retry", async () => {
  const row = { key: "dupkey01", content: "x", expires_at: Date.now() + 1e6 };
  await repo.insert(row);
  await assert.rejects(repo.insert(row), (err) => err.isDuplicateKey === true);
});

test("findAll breaks created_at ties by id, newest first", async () => {
  await db("tailwinds").del();
  const created_at = "2026-01-01 00:00:00";
  const expires_at = Date.now() + 1e6;
  await db("tailwinds").insert(
    ["tie00001", "tie00002", "tie00003"].map((key) => ({
      key,
      content: "x",
      expires_at,
      created_at,
    })),
  );
  const ids = (await repo.findAll(1, 3)).map((r) => r.id);
  assert.deepStrictEqual(
    ids,
    [...ids].sort((a, b) => b - a),
  );
});

test("createPaste stores content exactly as given, surrounding whitespace included", async () => {
  const content = "  <p>x</p>\n";
  const paste = await pasteService.createPaste(content);
  assert.strictEqual(
    (await pasteService.findByKey(paste.key)).content,
    content,
  );
});

test("createPaste rejects non-string content with a ValidationError", async () => {
  await assert.rejects(pasteService.createPaste(["a", "b"]), ValidationError);
});

test("createdAtText reads SQLite's UTC timestamp text as UTC", () => {
  const paste = new Paste({ content: "", created_at: "2026-01-01 12:00:00" });
  const expected = new Date(Date.UTC(2026, 0, 1, 12)).toLocaleString("en-US", {
    timeZone: "America/Toronto",
  });
  assert.strictEqual(paste.createdAtText, expected);
});

test("ttlText uses singular units for a value of one", () => {
  const at = (ms) =>
    new Paste({ content: "", expires_at: Date.now() + ms }).ttlText;
  assert.strictEqual(at(65 * 1000), "1 minute");
  assert.strictEqual(at(61 * 60 * 1000), "1 hour");
});

test("RateLimitError says '1 minute', not '1 minutes'", () => {
  assert.match(new RateLimitError(60_000).message, /in 1 minute\./);
});

test("injectTailwind ignores a <head> tag inside an HTML comment", () => {
  const out = injectTailwind(
    "<!-- <head> --><html><head><title>t</title></head></html>",
  );
  assert.ok(out.startsWith('<!-- <head> --><html><head>\n<script src="'), out);
});

test("injectTailwind never mistakes <header> for <head>", () => {
  const out = injectTailwind("<header>h</header><head></head>");
  assert.ok(out.startsWith('<header>h</header><head>\n<script src="'), out);
});

test("Retry-After counts down to when the oldest hit leaves the window", () => {
  mock.timers.enable({ apis: ["Date", "setInterval"], now: 0 });
  try {
    const limiter = createRateLimiter({ max: 2, windowMs: 60_000 });
    const headers = {};
    const res = { set: (k, v) => (headers[k] = v) };
    const call = () => {
      let passed;
      limiter({ ip: "198.51.100.1" }, res, (err) => (passed = err));
      return passed;
    };
    call();
    mock.timers.tick(30_000);
    call();
    mock.timers.tick(10_000);
    assert.ok(call() instanceof RateLimitError);
    assert.strictEqual(headers["Retry-After"], "20");
  } finally {
    mock.timers.reset();
  }
});

test("a rate limiter can be stopped, clearing its prune timer", (t) => {
  const limiter = createRateLimiter();
  const clear = t.mock.method(globalThis, "clearInterval");
  limiter.stop();
  assert.strictEqual(clear.mock.callCount(), 1);
});

test("requirePositiveInt rejects hex and exponent forms and values above max", () => {
  const read = (value, max) => {
    process.env.REGRESSION_INT = value;
    try {
      return requirePositiveInt("REGRESSION_INT", 1, max);
    } finally {
      delete process.env.REGRESSION_INT;
    }
  };
  assert.throws(() => read("0x10"));
  assert.throws(() => read("1e3"));
  assert.throws(() => read("70000", 65535));
  assert.strictEqual(read("8080", 65535), 8080);
});

test("knexfile reads DB_PATH from .env, so the knex CLI migrates the app's database", () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, "knexenv-"));
  const target = path.join(dir, "from-env.sqlite");
  fs.writeFileSync(path.join(dir, ".env"), `DB_PATH=${target}\n`);
  const env = { ...process.env };
  delete env.DB_PATH;
  const out = execFileSync(
    process.execPath,
    [
      "-e",
      `console.log(require(${JSON.stringify(require.resolve("../knexfile"))}).connection.filename)`,
    ],
    { cwd: dir, env, encoding: "utf8" },
  );
  assert.strictEqual(out.trim().split("\n").pop(), target);
});

test("knexfile afterCreate passes a failing PRAGMA's error to done", () => {
  const conn = {
    serialize: (fn) => fn(),
    run: (sql, cb) =>
      cb && cb(sql.includes("journal_mode") ? new Error("locked") : null),
  };
  let result = "not called";
  knexfile.pool.afterCreate(conn, (err) => (result = err));
  assert.ok(
    result instanceof Error && result.message === "locked",
    String(result),
  );
});

test("closeHttpServer rejects on a close error and closes idle keep-alive sockets", async () => {
  const { closeHttpServer } = require("../lib/shutdown");
  let idleClosed = false;
  const server = {
    close: (cb) => cb(new Error("not running")),
    closeIdleConnections: () => (idleClosed = true),
  };
  await assert.rejects(closeHttpServer(server), /not running/);
  assert.ok(idleClosed);
});

test("cleanup retries back off from retryBaseMs, capped at intervalMs, and stop after 5", async (t) => {
  t.mock.method(console, "error", () => {});
  const { createCleanupJob } = require("../lib/cleanup");
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let now = 0;
    const calls = [];
    const job = createCleanupJob({
      task: async () => {
        calls.push(now);
        throw new Error("boom");
      },
      intervalMs: 1000,
      retryBaseMs: 100,
    });
    job.start();
    for (const ms of [1000, 100, 200, 400, 800, 5000]) {
      now += ms;
      mock.timers.tick(ms);
      await flush();
    }
    assert.deepStrictEqual(calls, [1000, 1100, 1300, 1700, 2500]);
    job.stop();
  } finally {
    mock.timers.reset();
  }
});

test("cleanup stop() then start() during a run leaves one timer chain", async () => {
  const { createCleanupJob } = require("../lib/cleanup");
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let runs = 0;
    let finish;
    const job = createCleanupJob({
      task: () => {
        runs++;
        return new Promise((resolve) => (finish = resolve));
      },
      intervalMs: 1000,
    });
    job.start();
    mock.timers.tick(1000);
    await flush();
    assert.strictEqual(runs, 1);
    job.stop();
    job.start();
    finish(0);
    await flush();
    mock.timers.tick(1000);
    await flush();
    assert.strictEqual(runs, 2);
    finish(0);
    await flush();
    job.stop();
  } finally {
    mock.timers.reset();
  }
});

test("the knex session store round-trips, destroys and expires sessions", async () => {
  const { KnexSessionStore } = require("../lib/sessionStore");
  const store = new KnexSessionStore({ db });
  const call = (method, ...args) =>
    new Promise((resolve, reject) =>
      store[method](...args, (err, value) =>
        err ? reject(err) : resolve(value),
      ),
    );
  await call("set", "s1", { cookie: { expires: null }, isAdmin: true });
  const other = new KnexSessionStore({ db });
  const loaded = await new Promise((resolve, reject) =>
    other.get("s1", (err, value) => (err ? reject(err) : resolve(value))),
  );
  assert.strictEqual(loaded.isAdmin, true);
  await call("destroy", "s1");
  assert.strictEqual(await call("get", "s1"), null);
  await call("set", "s2", {
    cookie: { expires: new Date(Date.now() - 1000).toISOString() },
  });
  assert.strictEqual(await call("get", "s2"), null);
});

test("POST /admin/logout passes a session destroy error to next()", () => {
  const router = require("../routes/admin");
  const layer = router.stack.find(
    (l) => l.route?.path === "/admin/logout" && l.route.methods.post,
  );
  const handle = layer.route.stack.at(-1).handle;
  let forwarded;
  let redirected = false;
  handle(
    { session: { destroy: (cb) => cb(new Error("store down")) } },
    { redirect: () => (redirected = true) },
    (err) => (forwarded = err),
  );
  assert.ok(forwarded instanceof Error);
  assert.strictEqual(redirected, false);
});
