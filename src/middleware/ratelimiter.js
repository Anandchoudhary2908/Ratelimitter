const valkey = require("../valkey");
const { getclientidentifier } = require("../utils/identifier");
const { limitdelay , sleep } = require("../utils/throttler");
const { fixedWindow } = require("../algorithms/fixedWindow");
const { slidingWindowCounter } = require("../algorithms/slidingWindowCounter");

const algorithms = {
    fixed: fixedWindow,
    sliding: slidingWindowCounter,
};

const algorithmName = process.env.RATE_LIMIT_ALGORITHM || "fixed";
const algorithm = algorithms[algorithmName];
if (!algorithm) {
    throw new Error(
        `Unknown RATE_LIMIT_ALGORITHM "${algorithmName}". Use one of: ${Object.keys(algorithms).join(", ")}`
    );
}

const ratelimitter = async (req, res, next) => {
    const windowsec = Number(process.env.RATE_LIMIT_WINDOW_SECONDS) || 60;
    const maxrequests = Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 10;

    const clientId = getclientidentifier(req);
    const key = `ratelimit:${clientId}`;

    try {
        const result = await algorithm(valkey, key, maxrequests, windowsec);
        const currenthits = result.used;
        const ttl = result.resetSec;

        const delayms = limitdelay(currenthits, maxrequests);
        req.ratelimitter = {
            key,
            currenthits,
            maxrequests,
            remaining: result.remaining,
            reset: ttl,
            delayms,
        };

        res.setHeader("X-RateLimit-Limit", maxrequests);
        res.setHeader("X-RateLimit-Remaining", req.ratelimitter.remaining);
        res.setHeader("X-RateLimit-Reset", ttl);

        if (delayms > 0) {
            res.setHeader("X-RateLimit-Delay", `${delayms}ms`);
        }
        if (delayms > 0 && result.allowed) {
            await sleep(delayms, req);
        }

        if (!result.allowed) {
            const retryafter = ttl > 0 ? ttl : windowsec;
            res.setHeader("Retry-After", retryafter);

            return res.status(429).json({
                error: "Too Many Requests",
                message: `limit reached. Please try again after ${retryafter} seconds.`
            });
        }
        next();
    } catch (error) {
        console.error("Rate Limitter Error", error);
        // yha fail open condition if fail open rakhna hai toh nhi toh next remove kr dena hai.
        next();
    }

};
module.exports = ratelimitter;