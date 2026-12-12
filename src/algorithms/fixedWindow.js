/**
 * Fixed Window Counter rate limiting algorithm.
 *
 * Each client gets one counter per window. The window starts at the client's
 * first request and lasts `windowSeconds` seconds. INCR and EXPIRE run inside
 * one Lua script, so Valkey executes them atomically.
 */

const SCRIPT = `
local counterKey = KEYS[1]
local windowSeconds = tonumber(ARGV[1])

local requestCount = redis.call('INCR', counterKey)
local secondsLeft = redis.call('TTL', counterKey)

if secondsLeft == -1 then
  redis.call('EXPIRE', counterKey, windowSeconds)
  secondsLeft = windowSeconds
end

return { requestCount, secondsLeft }
`;

const COMMAND_NAME = "rateLimitFixedWindow";

async function fixedWindow(valkeyClient, clientKey, maxRequests, windowSeconds) {
    if (typeof valkeyClient[COMMAND_NAME] !== "function") {
        valkeyClient.defineCommand(COMMAND_NAME, { numberOfKeys: 1, lua: SCRIPT });
    }

    const [requestCount, secondsLeft] = await valkeyClient[COMMAND_NAME](
        `fw:${clientKey}`, windowSeconds
    );

    return {
        allowed: requestCount <= maxRequests,
        used: requestCount,
        remaining: Math.max(0, maxRequests - requestCount),
        resetSeconds: Math.max(1, secondsLeft),
    };
}

module.exports = { fixedWindow };
