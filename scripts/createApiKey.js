// Creates a new API key, saves its hash in Valkey, and prints the key ONCE.
// Usage: npm run create-api-key
const valkey = require("../src/valkey");
const { VALID_API_KEYS_SET, hashApiKey, createApiKey } = require("../src/utils/apiKeys");

valkey.once("ready", async () => {
    try {
        const newApiKey = createApiKey();
        await valkey.sadd(VALID_API_KEYS_SET, hashApiKey(newApiKey));
        console.log("\nNew API key (save it now, it cannot be shown again):\n");
        console.log(`  ${newApiKey}\n`);
    } catch (error) {
        console.error("Could not create API key:", error.message);
        process.exitCode = 1;
    } finally {
        valkey.quit();
    }
});
