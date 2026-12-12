const Redis = require("ioredis");
require("dotenv").config();

const valkey = new Redis({
    host: process.env.VALKEY_HOST || "127.0.0.1",
    port: Number(process.env.VALKEY_PORT || 6379),

    retryStrategy(times) {
        const delay = Math.min(times * 10, 2000);
        return delay;
    },

    // If Valkey hangs (network problem, overloaded server), give up on a
    // command after this many ms instead of making the request wait forever.
    commandTimeout: Number(process.env.VALKEY_COMMAND_TIMEOUT_MS) || 500,

    // While disconnected, fail commands right away instead of queueing them
    // and retrying 20 times (which made every request wait about 6 seconds).
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
});

valkey.on('connect', () => {
    console.log("valkey succesfull connected on port", process.env.VALKEY_PORT || 6379);
});

valkey.on("error", (err) => {
    console.error("valkey connection error", err.message);
});

module.exports = valkey;
