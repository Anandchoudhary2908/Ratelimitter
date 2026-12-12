const net = require("net");

const IPV4_MAPPED_PREFIX = "::ffff:";

/**
 * Turns "2001:db8::1" into its 8 full groups:
 * ["2001", "0db8", "0000", "0000", "0000", "0000", "0000", "0001"]
 */
function expandIpv6(ipv6Address) {
    let addressText = ipv6Address.split("%")[0]; // drop zone id like "%eth0"

    // An IPv6 address can end in IPv4 form ("64:ff9b::1.2.3.4").
    // Turn that IPv4 part into two hex groups.
    const lastColonIndex = addressText.lastIndexOf(":");
    const lastPart = addressText.slice(lastColonIndex + 1);
    if (net.isIPv4(lastPart)) {
        const [first, second, third, fourth] = lastPart.split(".").map(Number);
        const highGroup = ((first << 8) | second).toString(16);
        const lowGroup = ((third << 8) | fourth).toString(16);
        addressText = `${addressText.slice(0, lastColonIndex + 1)}${highGroup}:${lowGroup}`;
    }

    // "::" stands for "as many zero groups as needed to make 8 groups"
    const [beforeDoubleColon, afterDoubleColon] = addressText.split("::");
    const groupsBefore = beforeDoubleColon ? beforeDoubleColon.split(":") : [];
    const groupsAfter = afterDoubleColon ? afterDoubleColon.split(":") : [];
    const missingZeroGroups = 8 - groupsBefore.length - groupsAfter.length;
    const allGroups = [...groupsBefore, ...Array(missingZeroGroups).fill("0"), ...groupsAfter];

    return allGroups.map((group) => group.toLowerCase().padStart(4, "0"));
}

/**
 * Returns the address we should rate limit on.
 * - IPv4: the address itself.
 * - IPv4 written in IPv6 form ("::ffff:1.2.3.4"): the plain IPv4 address,
 *   so one client can't get two limits by using both forms.
 * - IPv6: the /64 network (first 4 groups). One home or phone connection
 *   usually gets a whole /64, which is 2^64 addresses, so limiting single
 *   IPv6 addresses is easy to dodge.
 */
function getRateLimitAddress(ipAddress) {
    if (!ipAddress) return "unknown";

    if (ipAddress.toLowerCase().startsWith(IPV4_MAPPED_PREFIX)) {
        const ipv4Part = ipAddress.slice(IPV4_MAPPED_PREFIX.length);
        if (net.isIPv4(ipv4Part)) return ipv4Part;
    }

    if (net.isIPv6(ipAddress)) {
        const networkGroups = expandIpv6(ipAddress).slice(0, 4);
        return `${networkGroups.join(":")}::/64`;
    }

    return ipAddress;
}

module.exports = { getRateLimitAddress, expandIpv6 };
