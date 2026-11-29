import { createHash, randomUUID } from "node:crypto"
import { link, lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { syncIdentifier } from "./config"
import { syncHome } from "./paths"

export type ReplicaIdentity = { version: 1; replicaId: string; name: string; createdAt: string }
export type IdentityStore = (request: {
  legacyId?: string; boundId?: string; name: string; used: ReadonlySet<string>
}) => Promise<ReplicaIdentity>

export class IdentityError extends Error {
  constructor() { super("Kanban could not safely read or save this installation's sync identity.") }
}

export function identityStore(projectKey: string, home = syncHome()): IdentityStore {
  const file = join(home, `identity-${createHash("sha256").update(projectKey).digest("hex").slice(0, 16)}.json`)
  async function read(): Promise<ReplicaIdentity | undefined> {
    const folder = await lstat(home).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error
    })
    if (!folder) return
    if (!folder.isDirectory()) throw new IdentityError()
    const info = await lstat(file).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error
    })
    if (!info) return
    if (!info.isFile() || info.size > 4096) throw new IdentityError()
    const value = JSON.parse(await readFile(file, "utf8"))
    if (value?.version !== 1 || !syncIdentifier(value.replicaId) || typeof value.name !== "string" ||
        typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt))) throw new IdentityError()
    return value
  }
  const tempWrite = async (value: ReplicaIdentity, install: (temp: string) => Promise<void>) => {
    const temp = `${file}.${randomUUID()}.tmp`
    await mkdir(home, { recursive: true, mode: 0o700 })
    if (!(await lstat(home)).isDirectory()) throw new IdentityError()
    try {
      await writeFile(temp, JSON.stringify(value), { flag: "wx", mode: 0o600 })
      await install(temp)
    } finally { await rm(temp, { force: true }) }
  }
  return async ({ legacyId, boundId, name, used }) => {
    try {
      let existing = await read()
      if (existing && (existing.replicaId === boundId || !used.has(existing.replicaId))) return existing
      let replicaId = !existing && legacyId && !used.has(legacyId) ? legacyId : randomUUID()
      while (used.has(replicaId) || replicaId === existing?.replicaId) replicaId = randomUUID()
      const value: ReplicaIdentity = { version: 1, replicaId, name, createdAt: new Date().toISOString() }
      if (existing) {
        await tempWrite(value, async (temp) => {
          for (let attempt = 0; ; attempt++) {
            try { await rename(temp, file); return } catch (error) {
              // A scanner can briefly hold the destination open on Windows.
              if (process.platform !== "win32" || attempt >= 3 ||
                  !["EPERM", "EBUSY", "EACCES"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error
              await delay(10 * (attempt + 1))
            }
          }
        })
        return value
      }
      // Publish the complete file without replacing another process's first identity.
      await tempWrite(value, async (temp) => {
        for (let attempt = 0; ; attempt++) {
          try { await link(temp, file); return } catch (error) {
            const code = (error as NodeJS.ErrnoException).code ?? ""
            if (code === "EEXIST") {
              existing = await read()
              if (!existing || used.has(existing.replicaId) && existing.replicaId !== boundId) throw new IdentityError()
              return
            }
            // A scanner can briefly hold the destination open on Windows.
            if (process.platform !== "win32" || attempt >= 3 || !["EPERM", "EBUSY", "EACCES"].includes(code)) throw error
            await delay(10 * (attempt + 1))
          }
        }
      })
      return existing ?? value
    } catch { throw new IdentityError() }
  }
}
