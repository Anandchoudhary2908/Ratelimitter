

function limitdelay(currenthits = 0, maxrequests = 100) {
    if (typeof currenthits !== 'number' || Number.isNaN(currenthits) || currenthits <= 0) {
        return 0;
    }
    const softlimit = Math.floor(maxrequests * 0.8);

    if (currenthits <= softlimit) {
        return 0; // No delay if under soft limit
    }

    if (currenthits >= maxrequests) {
        return 1500; // 1.5 seconds delay if over hard limit
    }

    const mindelay = 75;
    const maxdelay = 1500;

    const progress = ((currenthits - softlimit) / (maxrequests - softlimit));
    const delay = Math.round(mindelay + (progress * (maxdelay - mindelay)));

    return delay;
}

const sleep = (ms, req = null) => {
    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            cleanup();
            resolve();
        }, ms);

        const onclose = () => {
            clearTimeout(timer);
            cleanup();
            resolve();
        }
        const cleanup = () => {
            if (req && req.removeListener) {
                req.removeListener("close", onclose);
            }
        };

        if (req && req.once) {
            req.once("close", onclose);
        }
    });
};

module.exports = { limitdelay, sleep };