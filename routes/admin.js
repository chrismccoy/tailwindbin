const express = require("express");
const pasteService = require("../services/paste");
const { timingSafeStringEqual } = require("../lib/crypto");
const requireAdmin = require("../middleware/requireAdmin");
const noStore = require("../middleware/noStore");
const { createRateLimiter } = require("../middleware/rateLimit");
const { ADMIN_USERNAME, ADMIN_PASSWORD } = require("../config");

const router = express.Router();
const loginLimiter = createRateLimiter({ max: 10 });

router.use("/admin", noStore);

router.get("/admin/login", (req, res) => {
  if (req.session?.isAdmin) return res.redirect("/admin");
  res.render("admin/login", { error: null });
});

router.post("/admin/login", loginLimiter, (req, res, next) => {
  const { username = "", password = "" } = req.body ?? {};

  const userMatch = timingSafeStringEqual(username, ADMIN_USERNAME);
  const passMatch = timingSafeStringEqual(password, ADMIN_PASSWORD);

  if (!userMatch || !passMatch) {
    return res.status(401).render("admin/login", {
      error: "Invalid username or password.",
    });
  }

  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.isAdmin = true;
    res.redirect("/admin");
  });
});

router.post("/admin/logout", requireAdmin, (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.redirect("/admin/login");
  });
});

router.get("/admin", requireAdmin, async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const { pastes, total, totalPages } = await pasteService.listPastes(page);
  if (totalPages > 0 && page > totalPages) {
    return res.redirect(`/admin?page=${totalPages}`);
  }
  res.render("admin/dashboard", { pastes, total, page, totalPages });
});

router.delete("/admin/pastes", requireAdmin, async (_req, res) => {
  await pasteService.deleteAll();
  res.status(204).end();
});

router.delete("/admin/pastes/:id", requireAdmin, async (req, res) => {
  const id = /^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: "Invalid ID" });
  }
  const deleted = await pasteService.deletePaste(id);
  if (deleted === 0) {
    return res.status(404).json({ success: false, error: "Not found" });
  }
  res.json({ success: true });
});

module.exports = router;
