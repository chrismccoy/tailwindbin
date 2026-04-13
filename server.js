const path = require("path");
const express = require("express");
const helmet = require("helmet");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const session = require("express-session");
const adminRoutes = require("./routes/admin");
const pasteRoutes = require("./routes/paste");
const db = require("./lib/db");
const { createCleanupJob } = require("./lib/cleanup");
const { KnexSessionStore } = require("./lib/sessionStore");
const { closeHttpServer } = require("./lib/shutdown");
const { deleteExpired } = require("./services/paste");
const { csrfMiddleware, csrfErrorHandler } = require("./middleware/csrf");
const { errorHandler, notFoundHandler } = require("./middleware/errors");
const { adminAllowList, guardPaths } = require("./middleware/adminAllowList");

const {
  BODY_LIMIT_BYTES,
  PORT,
  BIND_IP,
  TRUST_PROXY,
  ADMIN_ALLOWED_IPS,
  GRACEFUL_SHUTDOWN_MS,
  IS_PRODUCTION,
  SESSION_SECRET,
} = require("./config");

const refuseAdmin = (req, res) => res.render("admin/forbidden");

const app = express();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.set("trust proxy", TRUST_PROXY);

app.use(morgan(IS_PRODUCTION ? "combined" : "dev"));

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        frameSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

const adminGuard = adminAllowList(ADMIN_ALLOWED_IPS, { refuse: refuseAdmin });

app.use("/admin", adminGuard);

app.use(guardPaths(["/js/admin.js"], adminGuard));

const createGuard = adminAllowList(ADMIN_ALLOWED_IPS, { refuse: refuseAdmin, allowWhenEmpty: false });
app.get("/", createGuard);
app.post("/tailwind/create", createGuard);

app.use(express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: false, limit: BODY_LIMIT_BYTES }));
app.use(cookieParser());

const sessionStore = new KnexSessionStore({ db });

app.use(
  session({
    store: sessionStore,
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "strict",
      secure: IS_PRODUCTION,
    },
  })
);

app.use(csrfMiddleware);

app.use(pasteRoutes);
app.use(adminRoutes);
app.use(notFoundHandler);
app.use(csrfErrorHandler);
app.use(errorHandler);

module.exports = app;

const cleanup = createCleanupJob({
  task: async () => {
    const removed = await deleteExpired();
    await sessionStore.prune();
    return removed;
  },
});

let server = null;
let isShuttingDown = false;

const start = () => {
  if (ADMIN_ALLOWED_IPS.length === 0) {
    console.warn(
      "ADMIN_ALLOWED_IPS is empty, so snippet creation is disabled for everyone. Set it to the addresses allowed to create snippets."
    );
  }
  server = app.listen(PORT, BIND_IP, () => {
    console.log(`App running at http://${BIND_IP}:${PORT}`);
    cleanup.start();
  });
};

const shutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\n${signal} received — shutting down`);
  cleanup.stop();

  const forceExit = setTimeout(
    () => process.exit(1),
    GRACEFUL_SHUTDOWN_MS
  );
  forceExit.unref();

  try {
    if (server) {
      await closeHttpServer(server);
      console.log("HTTP server closed");
    }
    await db.destroy();
    console.log("Database connections closed");
    process.exit(0);
  } catch (err) {
    console.error("Error during shutdown:", err.message);
    process.exit(1);
  }
};

if (require.main === module) {
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  start();
}
