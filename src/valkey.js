const Redis = require("ioredis");
require("dotenv").config();

const valkey = new Redis({
    host: process.env.VALKEY_HOST || "127.0.0.1",
    port: Number(process.env.VALKEY_PORT || 6379),

    retryStrategy(times) {
        const delay = Math.min(times * 10, 2000);
        return delay;
    },

});

valkey.on('connect', () => {
    console.log("valkey succesfull connected on port", process.env.VALKEY_PORT || 6379);
});

valkey.on("error", (err) => {
    console.error("valkey connection error", err);
});

module.exports = valkey;