require("dotenv").config();
const express = require("express");
const valkey = require("./src/valkey");
const ratelimitter = require("./src/middleware/ratelimiter");


const app = express();
const PORT = process.env.PORT || 6500;

app.set("trust proxy", true);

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