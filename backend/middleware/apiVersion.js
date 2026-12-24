/**
 * API Versioning Middleware
 * Industry pattern: RFC 8594 (Sunset Header) + API Lifecycle Management.
 *
 * - /api/v1/* routes are the current stable API
 * - When a future v2 ships, v1 gets a Deprecation + Sunset header added here
 * - Clients that inspect headers get advance warning before the cutoff date
 *
 * Response headers added:
 *   API-Version: v1
 *   Deprecation: true          (only on deprecated versions)
 *   Sunset: <RFC 1123 date>    (only on deprecated versions)
 *   Link: </api/v2/...>; rel="successor-version"  (only on deprecated versions)
 */

// Version config — update this table as new versions ship
const VERSION_CONFIG = {
  v1: {
    deprecated: false,
    sunsetDate: null,          // Set to 'Sat, 01 Jan 2027 00:00:00 GMT' when v2 ships
    successorVersion: null,    // Set to 'v2' when v2 ships
  },
};

module.exports = function apiVersion(req, res, next) {
  // Extract version from path: /api/v1/tickets → 'v1'
  const match = (req.path || '').match(/^\/(v\d+)\//);
  const version = match ? match[1] : 'v1'; // default to v1

  res.setHeader('API-Version', version);

  const config = VERSION_CONFIG[version];
  if (config?.deprecated) {
    res.setHeader('Deprecation', 'true');
    if (config.sunsetDate) {
      res.setHeader('Sunset', config.sunsetDate);
    }
    if (config.successorVersion) {
      const successorPath = req.path.replace(`/${version}/`, `/${config.successorVersion}/`);
      res.setHeader('Link', `</api/${config.successorVersion}${successorPath}>; rel="successor-version"`);
    }
  }

  next();
};
