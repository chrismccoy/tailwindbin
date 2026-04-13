require("dotenv").config({ quiet: true });

const path = require("path");

module.exports = {
  client: "sqlite3",
  connection: {
    filename: process.env.DB_PATH || path.join(__dirname, "db", "db.sqlite"),
  },
  useNullAsDefault: true,
  migrations: {
    directory: path.join(__dirname, "db", "migrations"),
  },
  pool: {
    min: 1,
    max: 1,
    afterCreate(conn, done) {
      const pragmas = [
        "PRAGMA journal_mode = WAL",
        "PRAGMA synchronous = NORMAL",
        "PRAGMA foreign_keys = ON",
      ];
      const runNext = (i) => {
        if (i === pragmas.length) return done(null);
        conn.run(pragmas[i], (err) => (err ? done(err) : runNext(i + 1)));
      };
      runNext(0);
    },
  },
};
