import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { it } from "vitest"

it("exercises the scheduled review, merge and public readback controls in a clean node process", () => {
  execFileSync(process.execPath, ["--test", fileURLToPath(new URL("../../scripts/trust-refresh.test.mjs", import.meta.url))], {
    timeout: 30_000, stdio: "pipe",
  })
}, 35_000)
