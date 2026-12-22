/* eslint-disable @typescript-eslint/no-require-imports -- Jest teardown runs in Node and uses CommonJS. */
/* eslint-disable obsidianmd/no-nodejs-modules -- Jest teardown uses Node APIs to stop the isolated desktop app and restore its profile. */
/* eslint-disable obsidianmd/no-global-this -- Jest setup/teardown share state through Node globals, not an Obsidian window. */

const cp = require("child_process");
const fs = require("fs");
const debug = require("debug")("jest-obsidian");

module.exports = () => {
  if (process.env.SKIP_OBSIDIAN) {
    return;
  }

  if (global.wss) {
    for (const client of global.wss.clients) {
      client.terminate();
    }
    global.wss.close();
  }

  cp.spawnSync(KILL_CMD[0], KILL_CMD.slice(1));

  if (global.originalObsidianConfig) {
    debug(`Restoring ${OBSIDIAN_CONFIG_PATH}`);
    fs.writeFileSync(OBSIDIAN_CONFIG_PATH, originalObsidianConfig);
  }
};
