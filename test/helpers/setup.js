const fs = require("fs");
const os = require("os");

const tmpDir = fs.mkdtempSync(`${os.tmpdir()}/tailwindbin-`);
process.on("exit", () => fs.rmSync(tmpDir, { recursive: true, force: true }));

process.env.CSRF_SECRET = "test-csrf-secret-0123456789abcdef";
process.env.SESSION_SECRET = "test-session-secret-0123456789abcdef";
process.env.ADMIN_USERNAME = "admin";
process.env.ADMIN_PASSWORD = "pw";
process.env.DB_PATH = `${tmpDir}/db.sqlite`;
// Creating snippets is limited to ADMIN_ALLOWED_IPS, so in-process tests run from an
// allowed loopback address.
process.env.ADMIN_ALLOWED_IPS = "127.0.0.1, ::1";
process.env.TRUST_PROXY = "1";

const db = require("../../lib/db");

const ready = db.migrate.latest();

module.exports = { ready, tmpDir };
