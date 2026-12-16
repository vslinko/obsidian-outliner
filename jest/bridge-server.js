// The bridge forwards editor commands to Obsidian, so only local clients may
// reach it: the Obsidian renderer and the Jest environments, which connect
// without an Origin header. Browsers always send an Origin, so a web page on
// the same machine is refused.
const ALLOWED_ORIGINS = new Set(["app://obsidian.md"]);

function isAllowedOrigin(origin) {
  return origin === undefined || ALLOWED_ORIGINS.has(origin);
}

function bridgeServerOptions({ port }) {
  return {
    host: "127.0.0.1",
    port,
    verifyClient: ({ req }, done) => {
      if (isAllowedOrigin(req.headers.origin)) {
        done(true);
      } else {
        done(false, 403, "Forbidden");
      }
    },
  };
}

module.exports = { bridgeServerOptions };
