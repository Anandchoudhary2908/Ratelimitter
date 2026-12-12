/**
 * Sliding Window Counter rate limiting algorithm.
 *
 * Keeps the current window's count plus the previous window's count, and
 * estimates how many requests happened in the last `windowSeconds` seconds:
 *
 *     estimatedCount = previousWindowCount * previousWindowWeight + currentWindowCount
 *
 * State lives in one hash per client:
 *     { windowNumber, currentWindowCount, previousWindowCount }
 * Time comes from Valkey's TIME command so every app server shares one clock.
 */

const SCRIPT = `
local hashKey = KEYS[1]
local maxRequests = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])

local valkeyTime = redis.call('TIME')
local nowMs = tonumber(valkeyTime[1]) * 1000 + math.floor(tonumber(valkeyTime[2]) / 1000)
local currentWindowNumber = math.floor(nowMs / windowMs)
local msIntoCurrentWindow = nowMs - currentWindowNumber * windowMs

local savedState = redis.call('HMGET', hashKey, 'windowNumber', 'currentWindowCount', 'previousWindowCount')
local savedWindowNumber = tonumber(savedState[1])
local currentWindowCount = tonumber(savedState[2]) or 0
local previousWindowCount = tonumber(savedState[3]) or 0

-- Roll the saved counts forward to the window we are in now
if savedWindowNumber == nil or savedWindowNumber < currentWindowNumber - 1 then
  previousWindowCount = 0
  currentWindowCount = 0
elseif savedWindowNumber == currentWindowNumber - 1 then
  previousWindowCount = currentWindowCount
  currentWindowCount = 0
end

local previousWindowWeight = (windowMs - msIntoCurrentWindow) / windowMs
local estimatedCount = previousWindowCount * previousWindowWeight + currentWindowCount

local allowed = 0
if estimatedCount + 1 <= maxRequests then
  allowed = 1
  currentWindowCount = currentWindowCount + 1
end

redis.call('HSET', hashKey,
  'windowNumber', currentWindowNumber,
  'currentWindowCount', currentWindowCount,
  'previousWindowCount', previousWindowCount)
redis.call('PEXPIRE', hashKey, windowMs * 2)

return { allowed, previousWindowCount, currentWindowCount, msIntoCurrentWindow }
`;

const COMMAND_NAME = "rateLimitSlidingWindow";

/**
 * How long until one more request would fit under the limit.
 * Case 1: the current window still has room, so wait for the previous
 *         window's weight to shrink.
 * Case 2: the current window alone is full, so wait for it to become the
 *         previous window and shrink enough.
 */
function msUntilNextRequestAllowed(previousWindowCount, currentWindowCount, msIntoCurrentWindow, maxRequests, windowMs) {
    const currentWindowHasRoom = currentWindowCount + 1 <= maxRequests;

    if (currentWindowHasRoom) {
        if (previousWindowCount === 0) return 0;
        const weightNeeded = (maxRequests - currentWindowCount - 1) / previousWindowCount;
        const msIntoWindowNeeded = windowMs * (1 - weightNeeded);
        return Math.max(0, msIntoWindowNeeded - msIntoCurrentWindow);
    }

    const msLeftInCurrentWindow = windowMs - msIntoCurrentWindow;
    const weightNeeded = (maxRequests - 1) / currentWindowCount;
    const msIntoNextWindowNeeded = windowMs * (1 - weightNeeded);
    return msLeftInCurrentWindow + msIntoNextWindowNeeded;
}

async function slidingWindowCounter(valkeyClient, clientKey, maxRequests, windowSeconds) {
    if (typeof valkeyClient[COMMAND_NAME] !== "function") {
        valkeyClient.defineCommand(COMMAND_NAME, { numberOfKeys: 1, lua: SCRIPT });
    }

    const windowMs = windowSeconds * 1000;
    const [allowed, previousWindowCount, currentWindowCount, msIntoCurrentWindow] =
        await valkeyClient[COMMAND_NAME](`sw:${clientKey}`, maxRequests, windowMs);

    const isAllowed = allowed === 1;
    const previousWindowWeight = (windowMs - msIntoCurrentWindow) / windowMs;
    const estimatedCount = previousWindowCount * previousWindowWeight + currentWindowCount;

    const waitMs = isAllowed
        ? windowMs - msIntoCurrentWindow
        : msUntilNextRequestAllowed(previousWindowCount, currentWindowCount, msIntoCurrentWindow, maxRequests, windowMs);

    return {
        allowed: isAllowed,
        used: Math.ceil(estimatedCount),
        remaining: Math.max(0, Math.floor(maxRequests - estimatedCount)),
        resetSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
    };
}

module.exports = { slidingWindowCounter, msUntilNextRequestAllowed };
