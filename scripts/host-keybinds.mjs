// Lists keybind-like strings ("mod+shift+k", "alt+arrowup", ...) found in the OpenCode Desktop app bundle,
// so a new plugin keybind can be checked for collisions. Usage: node scripts/host-keybinds.mjs <app.asar> [chord...]
import { openSync, readSync, closeSync, fstatSync } from "node:fs"

const [file, ...wanted] = process.argv.slice(2)
if (!file) {
  console.error("usage: node scripts/host-keybinds.mjs <path to app.asar> [chord ...]")
  process.exit(2)
}
const fd = openSync(file, "r")
const size = fstatSync(fd).size
const chunk = Buffer.alloc(8 * 1024 * 1024)
const found = new Map()
const pattern = /["'`]((?:mod|ctrl|alt|shift|meta|cmd)(?:\+[A-Za-z0-9[\]\\/,.;'=`-]+)+)["'`]/g
let carry = ""
for (let pos = 0; pos < size; pos += chunk.length) {
  const n = readSync(fd, chunk, 0, chunk.length, pos)
  const text = carry + chunk.subarray(0, n).toString("latin1")
  for (const match of text.matchAll(pattern)) {
    const key = match[1].toLowerCase()
    found.set(key, (found.get(key) ?? 0) + 1)
  }
  carry = text.slice(-64)
}
closeSync(fd)
const keys = [...found.keys()].sort()
if (wanted.length) {
  for (const chord of wanted) console.log(`${chord}: ${found.has(chord.toLowerCase()) ? "USED by the host bundle" : "free"}`)
} else {
  console.log(keys.join("\n"))
}
console.log(`${keys.length} distinct chords scanned`)
