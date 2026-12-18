const requireAdmin = (req, res, next) => {
  if (req.session?.isAdmin) return next();
  if (req.method === "GET" || req.method === "HEAD")
    return res.redirect("/admin/login");
  if (req.accepts(["json", "html"]) === "html")
    return res.redirect("/admin/login");
  res.status(401).json({ success: false, error: "Not signed in" });
};

module.exports = requireAdmin;
