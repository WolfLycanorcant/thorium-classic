const {spawnSync} = require("child_process");
const path = require("path");

const shimPath = path
  .resolve(__dirname, "fd-slicer-node26.cjs")
  .replace(/\\/g, "/");
const requireFlag = `--require="${shimPath}"`;
const existing = process.env.NODE_OPTIONS || "";
const env = {
  ...process.env,
  NODE_OPTIONS: existing.includes(shimPath)
    ? existing
    : `${existing} ${requireFlag}`.trim(),
};

const forgeCli = require.resolve("@electron-forge/cli/dist/electron-forge.js");
const result = spawnSync(
  process.execPath,
  [forgeCli, ...process.argv.slice(2)],
  {stdio: "inherit", env},
);

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status == null ? 1 : result.status);
