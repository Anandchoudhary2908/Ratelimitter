/**
 * Sliding Window Counter rate limiting algorithm.
 *
 * Keeps the current window's count plus the previous window's count, and
 * estimates the last `windowSec` seconds as:
 *
 *     estimate = prev * (portion of previous window still overlapping) + curr
 *
 * State lives in one hash per client: { win, curr, prev }. Time comes from
 * Valkey's TIME command so every app server shares one clock.
 */

const SCRIPT = `
local key = KEYS[1]
local limit = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])

local t = redis.call('TIME')
local nowMs = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local window = math.floor(nowMs / windowMs)
local elapsedMs = nowMs - window * windowMs

local state = redis.call('HMGET', key, 'win', 'curr', 'prev')
local storedWin = tonumber(state[1])
local curr = tonumber(state[2]) or 0
local prev = tonumber(state[3]) or 0

if storedWin == nil or storedWin < window - 1 then
  prev = 0
  curr = 0
elseif storedWin == window - 1 then
  prev = curr
  curr = 0
end

local weight = (windowMs - elapsedMs) / windowMs
local allowed = 0
if prev * weight + curr + 1 <= limit then
  allowed = 1
  curr = curr + 1
end

redis.call('HSET', key, 'win', window, 'curr', curr, 'prev', prev)
redis.call('PEXPIRE', key, windowMs * 2)

return { allowed, prev, curr, elapsedMs }
`;

const COMMAND_NAME = "rlSlidingWindow";

/**
 * How long until one more request would fit under the limit.
 * Case 1: the current window still has room, so wait for prev's weight to shrink.
 * Case 2: the current window alone is full, so wait for it to become the
 *         previous window and shrink enough.
 */
function msUntilAllowed(prev, curr, elapsedMs, limit, windowMs) {
    if (curr + 1 <= limit) {
        if (prev === 0) return 0;
        const targetWeight = (limit - curr - 1) / prev;
        const targetElapsed = windowMs * (1 - targetWeight);
        return Math.max(0, targetElapsed - elapsedMs);
    }
    const targetWeight = (limit - 1) / curr;
    return (windowMs - elapsedMs) + windowMs * (1 - targetWeight);
}

async function slidingWindowCounter(client, key, limit, windowSec) {
    if (typeof client[COMMAND_NAME] !== "function") {
        client.defineCommand(COMMAND_NAME, { numberOfKeys: 1, lua: SCRIPT });
    }

    const windowMs = windowSec * 1000;
    const [allowed, prev, curr, elapsedMs] = await client[COMMAND_NAME](
        `sw:${key}`, limit, windowMs
    );

    const weight = (windowMs - elapsedMs) / windowMs;
    const estimate = prev * weight + curr;

    const waitMs = allowed === 1
        ? windowMs - elapsedMs
        : msUntilAllowed(prev, curr, elapsedMs, limit, windowMs);

    return {
        allowed: allowed === 1,
        used: Math.ceil(estimate),
        remaining: Math.max(0, Math.floor(limit - estimate)),
        resetSec: Math.max(1, Math.ceil(waitMs / 1000)),
    };
}

module.exports = { slidingWindowCounter, msUntilAllowed };
