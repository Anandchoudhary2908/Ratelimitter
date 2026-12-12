const { hashApiKey, isValidApiKeyHash } = require("./apiKeys");
const { getRateLimitAddress } = require("./ipAddress");

/**
 * Decides WHO a request belongs to, so their requests are counted together.
 *
 * Rule: only use an identity the client cannot change for free.
 * If a client could make up a new identity on every request, it would get
 * a fresh limit every time.
 *
 * 1. Logged-in user id (set by an auth middleware that runs before us)
 * 2. A VALID API key (checked against Valkey), stored as a hash
 * 3. The IP address (IPv6 grouped by /64)
 *
 * An invalid API key is ignored, so the request is limited by IP.
 */
async function getClientIdentifier(req, valkeyClient) {
    if (req.user && req.user.id) {
        return `user:${req.user.id}`;
    }

    const apiKey = req.headers["x-api-key"];
    if (typeof apiKey === "string" && apiKey.trim() !== "") {
        const apiKeyHash = hashApiKey(apiKey.trim());
        if (await isValidApiKeyHash(valkeyClient, apiKeyHash)) {
            return `apikey:${apiKeyHash}`;
        }
    }

    const clientIp = req.ip || req.socket.remoteAddress;
    return `ip:${getRateLimitAddress(clientIp)}`;
}

module.exports = { getClientIdentifier };
