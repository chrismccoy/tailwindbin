const { DAY_IN_SECONDS, YEAR_IN_SECONDS } = require("../config");

const plural = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;

const SQLITE_UTC_TEXT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

class Paste {
  constructor({ id, key, content, expires_at, created_at }) {
    this.id = id;
    this.key = key;
    this.content = content;
    this.expires_at = expires_at;
    this.created_at = created_at;
  }

  get ttl() {
    return (this.expires_at - Date.now()) / 1000;
  }

  get ttlText() {
    const s = this.ttl;
    if (s < 0) return "expired";
    if (s < 60) return plural(Math.round(s), "second");
    if (s < 3600) return plural(Math.round(s / 60), "minute");
    if (s < DAY_IN_SECONDS) return plural(Math.round(s / 3600), "hour");
    if (s < YEAR_IN_SECONDS)
      return plural(Math.round(s / DAY_IN_SECONDS), "day");
    return `${(s / YEAR_IN_SECONDS).toFixed(1)} years`;
  }

  get kbSize() {
    return Buffer.byteLength(this.content, "utf8") / 1000;
  }

  get lineCount() {
    return this.content.replace(/\n+$/, "").split("\n").length;
  }

  get isExpired() {
    return this.ttl < 0;
  }

  get sizeText() {
    const kb = this.kbSize;
    return kb >= 1 ? `${kb.toFixed(1)} KB` : `${Math.round(kb * 1000)} B`;
  }

  get createdAtText() {
    if (!this.created_at) return "—";
    const text = String(this.created_at);
    const iso = SQLITE_UTC_TEXT.test(text)
      ? `${text.replace(" ", "T")}Z`
      : text;
    return new Date(iso).toLocaleString("en-US", {
      timeZone: "America/Toronto",
    });
  }
}

module.exports = Paste;
