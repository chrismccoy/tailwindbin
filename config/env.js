const requirePositiveInt = (name, fallback, max = Number.MAX_SAFE_INTEGER) => {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;

  const parsed = /^\s*\d+\s*$/.test(raw) ? Number(raw) : NaN;

  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > max) {
    throw new Error(
      `Invalid configuration: ${name}="${raw}" must be a positive integer no greater than ${max}`,
    );
  }
  return parsed;
};

const requireNonNegativeInt = (
  name,
  fallback,
  max = Number.MAX_SAFE_INTEGER,
) => {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;

  const parsed = /^\s*\d+\s*$/.test(raw) ? Number(raw) : NaN;

  if (!Number.isSafeInteger(parsed) || parsed > max) {
    throw new Error(
      `Invalid configuration: ${name}="${raw}" must be a whole number from 0 to ${max}`,
    );
  }
  return parsed;
};

const requireString = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;

  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(
      `Invalid configuration: ${name} must be a non-empty string`,
    );
  }
  return trimmed;
};

const requireEnvString = (name, hint = "") => {
  const s = process.env[name]?.trim();
  if (!s) {
    const extra = hint ? ` ${hint}` : "";
    throw new Error(
      `${name} must be set in your environment (e.g. in .env).${extra}`,
    );
  }
  return s;
};

module.exports = {
  requirePositiveInt,
  requireNonNegativeInt,
  requireString,
  requireEnvString,
};
