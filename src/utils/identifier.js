/**
 * Resolves client identity using a prioritized fallback chain:
 * 1. Authenticated user ID (req.user.id)
 * 2. API key (req.headers['x-api-key'])
 * 3. Signed guest cookie (req.cookies.guest_token)
 * 4. Client device fingerprint (req.headers['x-client-fingerprint'])
 * 5. Network IP address (req.ip)
 */
function getclientidentifier(req) {
    if (req.user && req.user.id) {
        return `user:${req.user.id}`;
    }

    const apikey = req.headers["x-api-key"];
    if (apikey && typeof apikey == "string") {
        return `apikey:${apikey.trim()}`;
    }

    if (req.cookies && req.cookies.guest_token) {
        return `guest:${req.cookies.guest_token}`;
    }

    const fingerprint = req.headers["x-client-fingerprint"];
    if (fingerprint && typeof fingerprint == "string") {
        return `fingerprint:${fingerprint.trim()}`;
    }

    const clientip = req.ip || req.socket.remoteAddress;
    return `ip:${clientip}`;
}

module.exports = { getclientidentifier };
