const cp = require("child_process"); // eslint-disable-line @typescript-eslint/no-require-imports -- Jest harness uses CommonJS.
const fs = require("fs"); // eslint-disable-line @typescript-eslint/no-require-imports -- Jest harness uses CommonJS.
const debug = require("debug")("jest-obsidian"); // eslint-disable-line @typescript-eslint/no-require-imports -- Jest harness uses CommonJS.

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
