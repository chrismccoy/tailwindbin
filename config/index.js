require("dotenv").config();

const { parseAllowedIps } = require("../lib/ipRange");

const {
  requirePositiveInt,
  requireNonNegativeInt,
  requireString,
  requireEnvString,
} = require("./env");

const DAY_IN_SECONDS = 86_400;

const YEAR_IN_SECONDS = 365 * DAY_IN_SECONDS;

const EXPIRY_YEARS = 1;
const EXPIRY_MS = YEAR_IN_SECONDS * EXPIRY_YEARS * 1000;

const PORT = requirePositiveInt("PORT", 3000, 65535);
const BIND_IP = requireString("IP_ADDRESS", "127.0.0.1");

const TRUST_PROXY = requireNonNegativeInt("TRUST_PROXY", 0, 10);

const ADMIN_ALLOWED_IPS = parseAllowedIps(process.env.ADMIN_ALLOWED_IPS);

if (ADMIN_ALLOWED_IPS.length > 0 && TRUST_PROXY === 0) {
  throw new Error(
    "Invalid configuration: ADMIN_ALLOWED_IPS needs TRUST_PROXY to be set (1-10). " +
      "Without it the app only sees the proxy's address, so the list cannot work."
  );
}

const MAX_CONTENT_BYTES = 700_000;

const SECRET_HINT =
  `Generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`;


module.exports = Object.freeze({
  PORT,
  BIND_IP,

  IS_PRODUCTION: process.env.NODE_ENV === "production",

  TRUST_PROXY,
  ADMIN_ALLOWED_IPS,

  MAX_CONTENT_BYTES,
  BODY_LIMIT_BYTES: MAX_CONTENT_BYTES * 3 + 16_384,
  CLEANUP_INTERVAL_MS: 60 * 60 * 1000,
  CLEANUP_RETRY_BASE_MS: 60 * 1000,
  SESSION_TTL_MS: 7 * 24 * 60 * 60 * 1000,
  GRACEFUL_SHUTDOWN_MS: 5_000,

  KEY_LENGTH: 8,
  KEY_ALPHABET:
    "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",

  EXPIRY_YEARS,
  EXPIRY_MS,

  DAY_IN_SECONDS,
  YEAR_IN_SECONDS,

  RATE_LIMIT_WINDOW_MS: 15 * 60 * 1000,
  RATE_LIMIT_MAX: 20,

  CSRF_SECRET: requireEnvString("CSRF_SECRET", SECRET_HINT),
  CSRF_COOKIE_NAME: "__csrf",

  ADMIN_USERNAME: requireEnvString("ADMIN_USERNAME"),
  ADMIN_PASSWORD: requireEnvString("ADMIN_PASSWORD"),

  SESSION_SECRET: requireEnvString("SESSION_SECRET", SECRET_HINT),

  TAILWIND_CDN_URL: "https://cdn.tailwindcss.com",
});
