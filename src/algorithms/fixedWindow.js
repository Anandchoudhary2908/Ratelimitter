/**
 * Fixed Window Counter rate limiting algorithm.
 *
 * Each client gets one counter per window. The window starts at the client's
 * first request and lasts `windowSec` seconds. INCR and EXPIRE run inside one
 * Lua script, so Valkey executes them atomically.
 */

const SCRIPT = `
local current = redis.call('INCR', KEYS[1])
local ttl = redis.call('TTL', KEYS[1])

if ttl == -1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end

return { current, ttl }
`;

const COMMAND_NAME = "rlFixedWindow";

async function fixedWindow(client, key, limit, windowSec) {
    if (typeof client[COMMAND_NAME] !== "function") {
        client.defineCommand(COMMAND_NAME, { numberOfKeys: 1, lua: SCRIPT });
    }

    const [current, ttl] = await client[COMMAND_NAME](`fw:${key}`, windowSec);

    return {
        allowed: current <= limit,
        used: current,
        remaining: Math.max(0, limit - current),
        resetSec: ttl,
    };
}

module.exports = { fixedWindow };
