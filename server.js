require("dotenv").config();
const express = require("express");
const valkey = require("./src/valkey");
const ratelimitter = require("./src/middleware/ratelimiter");


const app = express();
const PORT = process.env.PORT || 6500;

// Which proxies may tell us the real client IP (through X-Forwarded-For).
// Never "true": then ANY client can send a fake X-Forwarded-For header.
//   not set / "false"   -> no proxy, use the connection's IP (default)
//   a number, e.g. "1"  -> trust that many proxies in front of the app
//   "loopback" or IPs   -> trust only these proxy addresses
function getTrustProxySetting(settingText) {
    if (!settingText || settingText === "false") return false;
    if (settingText === "true") {
        throw new Error('TRUST_PROXY=true lets any client fake its IP. Use a number of proxies or proxy IPs.');
    }
    if (/^\d+$/.test(settingText)) return Number(settingText);
    return settingText;
}

app.set("trust proxy", getTrustProxySetting(process.env.TRUST_PROXY));

app.use(express.json());

app.get("/health", (req, res) => {
    res.status(200).json({
        status: "ok", timestamp: new Date()
    });
});

app.use("/api", ratelimitter);
app.get("/api/test", (req, res) => {
    res.json({ message: "Access Granted", ip: req.ip, ratelimit: req.ratelimitter });
});

app.listen(PORT, () => {
    console.log(`server is running on ${PORT}`);
});