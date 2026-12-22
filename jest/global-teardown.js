const cp = require("child_process"); // eslint-disable-line @typescript-eslint/no-require-imports, obsidianmd/no-nodejs-modules -- Jest teardown runs in Node, uses CommonJS, and stops the isolated desktop app.
const fs = require("fs"); // eslint-disable-line @typescript-eslint/no-require-imports, obsidianmd/no-nodejs-modules -- Jest teardown runs in Node, uses CommonJS, and restores the test profile.
const debug = require("debug")("jest-obsidian"); // eslint-disable-line @typescript-eslint/no-require-imports -- Jest harness uses CommonJS.

module.exports = () => {
  if (process.env.SKIP_OBSIDIAN) {
    return;
  }

  // eslint-disable-next-line obsidianmd/no-global-this -- Jest setup/teardown share the server through Node globals, not an Obsidian window.
  if (global.wss) {
    // eslint-disable-next-line obsidianmd/no-global-this -- Jest setup/teardown share the server through Node globals, not an Obsidian window.
    for (const client of global.wss.clients) {
      client.terminate();
    }
    global.wss.close(); // eslint-disable-line obsidianmd/no-global-this -- Jest setup/teardown share the server through Node globals, not an Obsidian window.
  }

  cp.spawnSync(KILL_CMD[0], KILL_CMD.slice(1));

  // eslint-disable-next-line obsidianmd/no-global-this -- Jest setup/teardown share the saved profile through Node globals, not an Obsidian window.
  if (global.originalObsidianConfig) {
    debug(`Restoring ${OBSIDIAN_CONFIG_PATH}`);
    fs.writeFileSync(OBSIDIAN_CONFIG_PATH, originalObsidianConfig);
  }
};
