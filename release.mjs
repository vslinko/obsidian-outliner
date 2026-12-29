import inquirer from "inquirer";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

function isVersion(version) {
  return (
    typeof version === "string" &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) &&
    version.split(".").every((part) => Number.isSafeInteger(Number(part)))
  );
}

function nextVersion(version) {
  if (!isVersion(version)) {
    throw new Error(`Invalid current version: ${version}`);
  }
  const [currentYear, currentMonth, currentPatch] = version
    .split(".")
    .map(Number);
  // Four-digit years use CalVer; legacy versions such as 4.17.1 remain valid.
  if (/^\d{4}\./.test(version) && (currentMonth < 1 || currentMonth > 12)) {
    throw new Error(`Invalid calendar month in current version: ${version}`);
  }
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  if (currentYear > year || (currentYear === year && currentMonth > month)) {
    throw new Error(
      `Current version ${version} is ahead of UTC release month ${year}.${month}`,
    );
  }

  const patch =
    currentYear === year && currentMonth === month ? currentPatch + 1 : 0;
  if (!Number.isSafeInteger(patch)) {
    throw new Error(`Release counter overflow for version ${version}`);
  }
  return `${year}.${month}.${patch}`;
}

function runGit(...args) {
  const result = spawnSync("git", args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`git ${args[0]} failed: ${result.signal ?? result.status}`);
  }
}

function ensureCleanIndex() {
  const result = spawnSync("git", ["diff", "--cached", "--name-only"], {
    encoding: "utf8",
    stdio: ["inherit", "pipe", "inherit"],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`git diff failed: ${result.signal ?? result.status}`);
  }
  const stagedFiles = result.stdout
    .split(/\r?\n/)
    .filter((line) => line.length > 0);
  if (stagedFiles.length > 0) {
    throw new Error(
      `Cannot release with staged changes in Git index: ${stagedFiles.join(", ")}`,
    );
  }
}

async function main() {
  const args = process.argv.slice(2);
  const [minAppVersionArg] = args;

  if (
    args.length > 1 ||
    (minAppVersionArg !== undefined && !isVersion(minAppVersionArg))
  ) {
    throw new Error("Usage: node release.mjs [minAppVersion] (e.g. 1.15.0)");
  }

  ensureCleanIndex();

  const suppliedAnswers = {};
  if (minAppVersionArg !== undefined) {
    suppliedAnswers.minAppVersion = minAppVersionArg;
  }

  const manifestFile = JSON.parse(readFileSync("manifest.json"));
  const newVersion = nextVersion(manifestFile.version);

  console.log(`Current version ${manifestFile.version}`);
  console.log(`Next version ${newVersion}`);
  console.log(`Current minAppVersion ${manifestFile.minAppVersion}`);

  const { minAppVersion } = await inquirer.prompt(
    [
      {
        type: "input",
        name: "minAppVersion",
        message: "Minimum supported version of Obsidian:",
        default: manifestFile.minAppVersion,
        validate: (value) => isVersion(value) || "Use a version such as 1.15.0",
      },
    ],
    suppliedAnswers,
  );

  manifestFile.version = newVersion;
  manifestFile.minAppVersion = minAppVersion;
  writeFileSync("manifest.json", JSON.stringify(manifestFile, null, 2) + "\n");

  const packageLockFile = JSON.parse(readFileSync("package-lock.json"));
  packageLockFile.version = newVersion;
  packageLockFile.packages[""].version = newVersion;
  writeFileSync(
    "package-lock.json",
    JSON.stringify(packageLockFile, null, 2) + "\n",
  );

  const packageFile = JSON.parse(readFileSync("package.json"));
  packageFile.version = newVersion;
  writeFileSync("package.json", JSON.stringify(packageFile, null, 2) + "\n");

  const versionsFile = JSON.parse(readFileSync("versions.json"));
  const newVersionsFile = {
    [newVersion]: minAppVersion,
    ...versionsFile,
  };
  writeFileSync(
    "versions.json",
    JSON.stringify(newVersionsFile, null, 2) + "\n",
  );

  runGit(
    "add",
    "manifest.json",
    "package-lock.json",
    "package.json",
    "versions.json",
  );
  runGit("commit", "-m", newVersion);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
