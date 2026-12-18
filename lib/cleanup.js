const { deleteExpired } = require("../services/paste");
const { CLEANUP_INTERVAL_MS, CLEANUP_RETRY_BASE_MS } = require("../config");

const MAX_CONSECUTIVE_FAILURES = 5;

const createCleanupJob = ({
  task = deleteExpired,
  intervalMs = CLEANUP_INTERVAL_MS,
  retryBaseMs = CLEANUP_RETRY_BASE_MS,
} = {}) => {
  let timer = null;
  let consecutiveFailures = 0;
  let generation = 0;

  const scheduleNext = () => {
    const delay =
      consecutiveFailures === 0
        ? intervalMs
        : Math.min(retryBaseMs * 2 ** (consecutiveFailures - 1), intervalMs);
    const runGeneration = generation;

    timer = setTimeout(async () => {
      let count;
      let failure = null;
      try {
        count = await task();
      } catch (err) {
        failure = err;
      }
      if (runGeneration !== generation) return;

      if (!failure) {
        if (count > 0) {
          console.log(`Cleanup: removed ${count} expired pastes`);
        }
        consecutiveFailures = 0;
      } else {
        consecutiveFailures++;
        console.error(
          `Cleanup failed (${consecutiveFailures}/${MAX_CONSECUTIVE_FAILURES}):`,
          failure.message,
        );

        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          console.error(
            "CRITICAL: Cleanup job stopped after " +
              `${MAX_CONSECUTIVE_FAILURES} consecutive failures. ` +
              "Manual intervention required.",
          );
          timer = null;
          return;
        }
      }

      scheduleNext();
    }, delay);

    timer.unref();
  };

  const start = () => {
    if (timer) return;
    generation++;
    consecutiveFailures = 0;
    scheduleNext();
  };

  const stop = () => {
    generation++;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    consecutiveFailures = 0;
  };

  return { start, stop };
};

module.exports = { createCleanupJob };
