const crypto = require("crypto");

// Valkey set that holds the SHA-256 hash of every valid API key.
// The real keys are never stored, only their hashes.
const VALID_API_KEYS_SET = "apikeys:valid";

function hashApiKey(apiKey) {
    return crypto.createHash("sha256").update(apiKey).digest("hex");
}

function createApiKey() {
    return `rl_${crypto.randomBytes(24).toString("base64url")}`;
}

async function isValidApiKeyHash(valkeyClient, apiKeyHash) {
    const isMember = await valkeyClient.sismember(VALID_API_KEYS_SET, apiKeyHash);
    return isMember === 1;
}

module.exports = { VALID_API_KEYS_SET, hashApiKey, createApiKey, isValidApiKeyHash };
