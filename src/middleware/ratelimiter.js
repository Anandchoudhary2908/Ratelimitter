const valkey = require("../valkey");
const { getClientIdentifier } = require("../utils/identifier");
const { limitdelay, sleep } = require("../utils/throttler");
const { fixedWindow } = require("../algorithms/fixedWindow");
const { slidingWindowCounter } = require("../algorithms/slidingWindowCounter");
const { tokenBucket } = require("../algorithms/tokenBucket");

const algorithms = {
    fixed: fixedWindow,
    sliding: slidingWindowCounter,
    token: tokenBucket,
};

const algorithmName = process.env.RATE_LIMIT_ALGORITHM || "fixed";
const chosenAlgorithm = algorithms[algorithmName];
if (!chosenAlgorithm) {
    throw new Error(
        `Unknown RATE_LIMIT_ALGORITHM "${algorithmName}". Use one of: ${Object.keys(algorithms).join(", ")}`
    );
}

// What to do when Valkey is down:
// "open"   = let requests through (the API stays up, but is unprotected)
// "closed" = reject requests with 503 (the API stays protected, but is down)
const failMode = process.env.RATE_LIMIT_FAIL_MODE || "open";
if (failMode !== "open" && failMode !== "closed") {
    throw new Error(`Unknown RATE_LIMIT_FAIL_MODE "${failMode}". Use "open" or "closed"`);
}

const ratelimitter = async (req, res, next) => {
    const windowSeconds = Number(process.env.RATE_LIMIT_WINDOW_SECONDS) || 60;
    const maxRequests = Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 10;

    try {
        const clientId = await getClientIdentifier(req, valkey);
        const clientKey = `ratelimit:${clientId}`;
        const limitResult = await chosenAlgorithm(valkey, clientKey, maxRequests, windowSeconds);
        const delayMs = limitdelay(limitResult.used, maxRequests);

        req.ratelimitter = {
            algorithm: algorithmName,
            key: clientKey,
            used: limitResult.used,
            maxRequests,
            remaining: limitResult.remaining,
            resetSeconds: limitResult.resetSeconds,
            delayMs,
        };

        res.setHeader("X-RateLimit-Limit", maxRequests);
        res.setHeader("X-RateLimit-Remaining", limitResult.remaining);
        res.setHeader("X-RateLimit-Reset", limitResult.resetSeconds);

        if (delayMs > 0) {
            res.setHeader("X-RateLimit-Delay", `${delayMs}ms`);
        }
        if (delayMs > 0 && limitResult.allowed) {
            await sleep(delayMs, req);
        }

        if (!limitResult.allowed) {
            const retryAfterSeconds = limitResult.resetSeconds;
            res.setHeader("Retry-After", retryAfterSeconds);

            return res.status(429).json({
                error: "Too Many Requests",
                message: `limit reached. Please try again after ${retryAfterSeconds} seconds.`
            });
        }
        next();
    } catch (error) {
        console.error(`Rate Limitter Error (failing ${failMode}):`, error.message);
        if (failMode === "closed") {
            return res.status(503).json({
                error: "Service Unavailable",
                message: "Rate limiter is unavailable. Please try again shortly."
            });
        }
        next();
    }

};
module.exports = ratelimitter;
