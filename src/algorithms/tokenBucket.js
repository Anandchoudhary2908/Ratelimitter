/**
 * Token Bucket rate limiting algorithm.
 *
 * Every client has a bucket that holds up to `maxRequests` tokens.
 * Each request takes 1 token. Tokens refill at a steady speed:
 * `maxRequests` tokens every `windowSeconds` seconds.
 *
 * Tokens are refilled lazily: nothing runs in the background. When a request
 * arrives, we add the tokens earned since the last update.
 *
 * State lives in one hash per client: { tokens, lastRefillMs }.
 * A missing hash means a full bucket.
 */

const SCRIPT = `
local bucketKey = KEYS[1]
local bucketCapacity = tonumber(ARGV[1])
local refillWindowMs = tonumber(ARGV[2])
local tokensAddedPerMs = bucketCapacity / refillWindowMs

local valkeyTime = redis.call('TIME')
local nowMs = tonumber(valkeyTime[1]) * 1000 + math.floor(tonumber(valkeyTime[2]) / 1000)

local savedBucket = redis.call('HMGET', bucketKey, 'tokens', 'lastRefillMs')
local tokens = tonumber(savedBucket[1])
local lastRefillMs = tonumber(savedBucket[2])

if tokens == nil or lastRefillMs == nil then
  tokens = bucketCapacity
  lastRefillMs = nowMs
end

-- Add the tokens earned since the last update, never more than the capacity
local msSinceLastRefill = math.max(0, nowMs - lastRefillMs)
tokens = math.min(bucketCapacity, tokens + msSinceLastRefill * tokensAddedPerMs)

local allowed = 0
if tokens >= 1 then
  allowed = 1
  tokens = tokens - 1
end

redis.call('HSET', bucketKey, 'tokens', tokens, 'lastRefillMs', nowMs)
redis.call('PEXPIRE', bucketKey, refillWindowMs)

-- Lua cuts decimals off when returning, so send thousandths of a token
local tokensLeftInThousandths = math.floor(tokens * 1000)
return { allowed, tokensLeftInThousandths }
`;

const COMMAND_NAME = "rateLimitTokenBucket";

async function tokenBucket(valkeyClient, clientKey, maxRequests, windowSeconds) {
    if (typeof valkeyClient[COMMAND_NAME] !== "function") {
        valkeyClient.defineCommand(COMMAND_NAME, { numberOfKeys: 1, lua: SCRIPT });
    }

    const refillWindowMs = windowSeconds * 1000;
    const [allowed, tokensLeftInThousandths] = await valkeyClient[COMMAND_NAME](
        `tb:${clientKey}`, maxRequests, refillWindowMs
    );

    const isAllowed = allowed === 1;
    const tokensLeft = tokensLeftInThousandths / 1000;
    const tokensAddedPerMs = maxRequests / refillWindowMs;
    const wholeTokensLeft = Math.floor(tokensLeft);

    // Allowed: time until the bucket is full again.
    // Rejected: time until one whole token is back.
    const tokensToWaitFor = isAllowed ? maxRequests - tokensLeft : 1 - tokensLeft;
    const waitMs = tokensToWaitFor / tokensAddedPerMs;

    return {
        allowed: isAllowed,
        used: maxRequests - wholeTokensLeft,
        remaining: wholeTokensLeft,
        resetSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
    };
}

module.exports = { tokenBucket };
