// Verifies every blob SHA in docs/PORTING.md against a checkout of jtmb/veyra-monorepo.
// Usage: node scripts/verify-porting.mjs <path-to-veyra-monorepo-checkout>
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = process.argv[2]
if (!repo) {
  console.error("usage: node scripts/verify-porting.mjs <veyra-monorepo checkout>")
  process.exit(2)
}
const here = dirname(fileURLToPath(import.meta.url))
const doc = readFileSync(join(here, "..", "docs", "PORTING.md"), "utf8")
const commit = /commit `([0-9a-f]{40})`/.exec(doc)?.[1]
if (!commit) throw new Error("PORTING.md names no commit")
let failed = 0
let checked = 0
for (const line of doc.split("\n")) {
  const match = /^\| `([^`]+)`[^|]*\| `([0-9a-f]{40})` \|/.exec(line)
  if (!match) continue
  const path = `apps/veyra/${match[1]}`
  const actual = execFileSync("git", ["-C", repo, "rev-parse", `${commit}:${path}`], {
    encoding: "utf8",
    windowsHide: true,
  }).trim()
  checked++
  const ok = actual === match[2]
  if (!ok) failed++
  console.log(`${ok ? "OK  " : "FAIL"} ${actual} ${path}`)
}
console.log(`${checked} rows checked, ${failed} mismatches`)
process.exit(failed || !checked ? 1 : 0)
