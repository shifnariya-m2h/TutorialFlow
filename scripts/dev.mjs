// Starts the backend and frontend dev servers together (works in cmd, PowerShell and POSIX shells).
import { spawn } from "node:child_process";

for (const app of ["backend", "frontend"]) {
  spawn("npm", ["run", "dev", "--prefix", app], { stdio: "inherit", shell: true });
}
