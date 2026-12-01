import { spawn } from "node:child_process";

const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

const children = [
  spawn(npmCmd, ["run", "dev:api"], { stdio: "inherit", shell: isWin }),
  spawn(npmCmd, ["run", "dev:web"], { stdio: "inherit", shell: isWin }),
];

function shutdown() {
  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

for (const child of children) {
  child.on("exit", (code) => {
    if (code && code !== 0) {
      shutdown();
    }
  });
}
