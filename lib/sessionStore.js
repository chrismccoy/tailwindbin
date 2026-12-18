const session = require("express-session");
const { SESSION_TTL_MS } = require("../config");

const noop = () => {};

class KnexSessionStore extends session.Store {
  constructor({ db, table = "sessions", ttlMs = SESSION_TTL_MS }) {
    super();
    this.db = db;
    this.table = table;
    this.ttlMs = ttlMs;
  }

  expiryOf(sess) {
    const expires = sess?.cookie?.expires;
    return expires ? new Date(expires).getTime() : Date.now() + this.ttlMs;
  }

  get(sid, cb) {
    this.db(this.table)
      .where({ sid })
      .first()
      .then((row) => {
        if (!row) return cb(null, null);
        if (row.expires_at <= Date.now())
          return this.destroy(sid, (err) => cb(err, null));
        cb(null, JSON.parse(row.data));
      }, cb);
  }

  set(sid, sess, cb = noop) {
    const row = {
      sid,
      data: JSON.stringify(sess),
      expires_at: this.expiryOf(sess),
    };
    this.db(this.table)
      .insert(row)
      .onConflict("sid")
      .merge()
      .then(() => cb(null), cb);
  }

  touch(sid, sess, cb = noop) {
    this.db(this.table)
      .where({ sid })
      .update({ expires_at: this.expiryOf(sess) })
      .then(() => cb(null), cb);
  }

  destroy(sid, cb = noop) {
    this.db(this.table)
      .where({ sid })
      .del()
      .then(() => cb(null), cb);
  }

  prune() {
    return this.db(this.table).where("expires_at", "<=", Date.now()).del();
  }
}

module.exports = { KnexSessionStore };
