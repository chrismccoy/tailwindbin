const { AppError } = require("../lib/errors");

const ERROR_MAP = {
  400: {
    heading: "Bad Request",
    message:
      "The request could not be processed. Please go back and try again.",
  },
  403: {
    heading: "Forbidden",
    message: "You do not have permission to perform this action.",
  },
  404: {
    heading: "Page Not Found",
    message: "The page you're looking for doesn't exist.",
  },
  413: {
    heading: "Content Too Large",
    message: "The submitted content is larger than the server accepts.",
  },
  422: {
    heading: "Invalid Input",
  },
  429: { heading: "Too Many Requests" },
  500: {
    heading: "Internal Server Error",
    message: "Something unexpected went wrong. We're working on it.",
  },
};

const errorHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    const defaults = ERROR_MAP[err.statusCode] || ERROR_MAP[500];
    return res.status(err.statusCode).render("error", {
      code: err.statusCode,
      heading: defaults.heading,
      message: err.message || defaults.message,
    });
  }

  const status = err.status ?? err.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    const info = ERROR_MAP[status] || ERROR_MAP[400];
    return res.status(status).render("error", {
      code: status,
      heading: info.heading,
      message: info.message,
    });
  }

  console.error(err.stack);
  const info = ERROR_MAP[500];
  res.status(500).render("error", {
    code: 500,
    heading: info.heading,
    message: info.message,
  });
};

const notFoundHandler = (_req, res) => {
  const info = ERROR_MAP[404];
  res.status(404).render("error", {
    code: 404,
    heading: info.heading,
    message: info.message,
  });
};

module.exports = { errorHandler, notFoundHandler };
