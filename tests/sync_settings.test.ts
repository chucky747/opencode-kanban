import { expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { createCard, defaultEnv } from "../src/board"
import { settingsHandlers } from "../src/gui/main"
import { emptyBoard, encodeBoard } from "../src/model"
import { read, write, type StoredBoard } from "../src/server-store"
import { bindingActions } from "../src/sync/bind"
import { validateConfig, type SyncConfig } from "../src/sync/config"
import { encodeRemote, GitHubError, type GitHubTransport } from "../src/sync/github"
import { projectBoard } from "../src/sync/projection"
import { MAX_BACKUP_BYTES, readConfigFile } from "../src/sync/settings-store"
import { workerStore } from "../src/sync/worker"

const firstHead = "a".repeat(40)
const secondHead = "b".repeat(40)
const config = (mode: "seed" | "join" = "join"): SyncConfig => ({
  version: 1, boardId: "board-fixture", repo: { id: "123", nameWithOwner: "fake/data" },
  branch: "main", path: "board.json", mode, intervalMs: 30_000, paused: false, replica: { name: "A fixture" },
})
const doc = encodeBoard(emptyBoard())
const scope = { server: "sidecar" as const, sessionID: "ses_fixture", projectID: "project-1" }
const caller = { window: 1, signal: new AbortController().signal }
const cwd = fileURLToPath(new URL("../../../artifacts/temp/", import.meta.url))

test("Desktop main confines writes, verifies project scope and refuses to replace malformed settings", async () => {
  await mkdir(cwd, { recursive: true })
  const root = await mkdtemp(join(cwd, "kanban-g4s-"))
  const home = join(root, "owner")
  const file = join(home, "sync.json")
  const foreign = join(root, "outside")
  const writer = settingsHandlers(async (input) => input.server === "sidecar" && input.sessionID === scope.sessionID && input.projectID === scope.projectID
    ? { owner: true, code: "owner", reason: "This Desktop profile owns this project and can change its sync settings." }
    : { owner: false, code: input.server === "sidecar" ? "project-mismatch" : "not-sidecar",
        reason: "This Desktop profile cannot change this project's sync settings.", failed: "scope" }, { file, home })
  try {
    expect(await writer.read(scope, caller)).toEqual([])
    await expect(writer.writeProject({ ...scope, projectID: "project-2", config: config() }, caller)).rejects.toThrow("cannot change this project's sync settings")
    await expect(writer.removeProject({ ...scope, server: "remote" } as never, caller)).rejects.toThrow("cannot change this project's sync settings")
    await expect(writer.writeProject({ ...scope, config: { ...config(), mode: "update" } }, caller)).rejects.toThrow("Invalid")
    await expect(writer.writeProject({ ...scope, config: { ...config(), token: "synthetic" } }, caller)).rejects.toThrow("Invalid")
    await expect(writer.writeProject({ ...scope, config: { ...config(), replica: { id: "replica-injection", name: "Fixture" } } }, caller))
      .rejects.toThrow("without supplying a replica ID")
    await writer.writeProject({ ...scope, config: config() }, caller)
    await writer.writeProject({ ...scope, config: { ...config(), intervalMs: 60_000 } }, caller)
    expect((await readConfigFile(file))[scope.projectID]?.intervalMs).toBe(60_000)
    expect(await readdir(home)).toEqual(["sync.json"])
    if (process.platform !== "win32") expect((await lstat(file)).mode & 0o777).toBe(0o600)
    expect(await writer.read(scope, caller)).toEqual([{ projectID: scope.projectID, name: "A fixture" }])
    for (const patch of [{ branch: "other" }, { repo: { id: "321", nameWithOwner: "other/data" } }]) {
      await expect(writer.writeProject({ ...scope, config: { ...config(), ...patch } }, caller)).rejects.toThrow("Disconnect")
    }
    const backup = await writer.backup({ ...scope, doc, version: 42 }, caller)
    expect(backup).toMatch(/^\d{4}-.*-v42-[a-f0-9-]{36}\.json$/)
    expect(await readFile(join(home, "backups", backup), "utf8")).toBe(doc)
    await expect(writer.backup({ ...scope, doc: "x".repeat(MAX_BACKUP_BYTES + 1), version: 42 }, caller)).rejects.toThrow("too large")
    await expect(writer.backup({ ...scope, doc: "not a board", version: 42 }, caller)).rejects.toThrow("board document")
    await rm(join(home, "backups"), { recursive: true })
    await mkdir(foreign)
    await symlink(foreign, join(home, "backups"), process.platform === "win32" ? "junction" : "dir")
    await expect(writer.backup({ ...scope, doc, version: 1 }, caller)).rejects.toThrow("unreadable or invalid")
    expect(await readdir(foreign)).toEqual([])
    await writer.removeProject(scope, caller)
    expect(await readConfigFile(file)).toEqual({})
    const invalid = '{"unfinished":'
    await writeFile(file, invalid)
    await expect(writer.writeProject({ ...scope, config: config() }, caller)).rejects.toThrow("unreadable or invalid")
    await expect(writer.removeProject(scope, caller)).rejects.toThrow("unreadable or invalid")
    expect(await readFile(file, "utf8")).toBe(invalid)
    await rm(file)
    await writeFile(join(foreign, "protected.json"), "unchanged")
    // A hard link also cannot redirect a read to another directory's file.
    const { link } = await import("node:fs/promises")
    await link(join(foreign, "protected.json"), file)
    await expect(writer.read(scope, caller)).rejects.toThrow("unreadable or invalid")
    expect(await readFile(join(foreign, "protected.json"), "utf8")).toBe("unchanged")
  } finally { await rm(root, { recursive: true, force: true }) }
})

const cardBoard = (title: string) => createCard(emptyBoard(), { title }, defaultEnv("Fixture")).board
function fixture(settings: SyncConfig | undefined, remote: boolean, failure?: "read" | "commit") {
  let value: StoredBoard | undefined
  let head = firstHead
  const calls: { reads: string[]; commits: string[]; backups: { doc: string; version: number }[]; writes: number } =
    { reads: [], commits: [], backups: [], writes: 0 }
  const store = {
    get: async () => value && structuredClone(value),
    set: async (_: string, next: StoredBoard) => { value = structuredClone(next); calls.writes++ },
  }
  const source = projectBoard(cardBoard("Remote card")).board
  let remoteText = encodeRemote(config().boardId, source, {}, [])
  const transport: GitHubTransport = {
    async check() { return { connected: true, private: true, account: "fixture", writeAccess: "verified" } },
    async locate() { return { repo: config().repo, defaultBranch: "main" } },
    async repo() { throw new Error("Unexpected repo request") },
    async assertDescendant() { throw new Error("Unexpected ancestry request") },
    async head() { return head },
    async read(_repo, _branch, _path, at) {
      calls.reads.push(at!)
      if (failure === "read") throw new GitHubError("timeout")
      if (!remote) throw new GitHubError("missing")
      return { text: remoteText, commit: head, blob: "fixture" }
    },
    async proveAbsent(_repo, _path, at) { expect(at).toBe(firstHead); expect(remote).toBe(false) },
    async commit(_repo, request) {
      expect(calls.backups).toHaveLength(1)
      expect(request).toMatchObject({ branch: "main", path: "board.json" })
      calls.commits.push(request.expectedHead)
      if (failure === "commit") throw new GitHubError("conflict")
      expect(request.text).toContain("Local card")
      remote = true
      remoteText = request.text
      head = secondHead
      return { head: secondHead }
    },
  }
  const replicaId = randomUUID()
  const actions = bindingActions({
    transport, store: workerStore(store, scope.projectID, async ({ name }) => ({
      version: 1, replicaId, name, createdAt: new Date(0).toISOString(),
    })), readConfig: async () => settings && validateConfig(settings),
    makeBoardId: () => config().boardId, changed: () => {},
    backup: async (doc, version) => { calls.backups.push({ doc, version }); return "fixture.json" },
  })
  return { actions, calls, value: () => read(store, scope.projectID),
    local: (title: string) => write(store, scope.projectID, cardBoard(title), 0) }
}

test("preview is read-only and a Seed commits once against the backed-up head", async () => {
  const f = fixture(config("seed"), false)
  const local = await f.local("Local card")
  expect(await f.actions.preview()).toMatchObject({ remotePresent: false, local: { cards: 1, comments: 0 }, quarantine: 0 })
  expect(f.calls).toEqual({ reads: [firstHead], commits: [], backups: [], writes: 1 })
  await f.actions.bind()
  expect(f.calls.commits).toEqual([firstHead])
  expect(f.calls.backups).toEqual([{ doc: local.doc, version: local.version }])
  const bound = await f.value()
  expect(bound).toMatchObject({ doc: local.doc, version: local.version, sync: { receipt: { head: secondHead }, pending: [] } })
  const id = bound?.sync?.config?.replica.id
  expect(id).toBeTruthy()
  await f.actions.bind()
  expect((await f.value())?.sync?.config?.replica.id).toBe(id)
  expect(f.calls.commits).toEqual([firstHead])
})

test("Seed refuses a populated remote, quarantined data, stale approval and a failed commit", async () => {
  for (const scenario of [
    { f: fixture(config("seed"), true), title: "Local card", error: "already exists" },
    { f: fixture(config("seed"), false), title: `Synthetic ${"ghp_"}${"a".repeat(36)}`, error: "quarantined" },
    { f: fixture({ ...config("seed"), approval: { head: secondHead, version: 1 } }, false), title: "Local card", error: "head changed" },
    { f: fixture(config("seed"), false, "commit"), title: "Local card", error: "branch moved" },
  ]) {
    await scenario.f.local(scenario.title)
    const before = await scenario.f.value()
    await expect(scenario.f.actions.bind()).rejects.toThrow(scenario.error)
    expect(await scenario.f.value()).toEqual(before)
    expect(scenario.f.calls.commits).toEqual(scenario.error === "branch moved" ? [firstHead] : [])
  }
})

test("Join uses the exact head, requires owner approval for replacement, and never publishes", async () => {
  const f = fixture({ ...config(), approval: { head: firstHead, version: 1 } }, true)
  const local = await f.local("Local card")
  await f.actions.bind()
  expect(f.calls.reads).toEqual([firstHead])
  expect(f.calls.commits).toEqual([])
  expect(f.calls.backups).toEqual([{ doc: local.doc, version: 1 }])
  expect(await f.value()).toMatchObject({ board: { cards: [{ title: "Remote card" }] }, sync: { receipt: { head: firstHead } } })
  for (const [another, error] of [
    [fixture(config(), false), "no shared document"],
    [fixture(config(), true), "Confirm replacement"],
    [fixture(config(), true, "read"), "timed out"],
    [fixture(undefined, true), "Save owner settings"],
  ] as const) {
    await another.local("Local card")
    const before = await another.value()
    await expect(another.actions.bind()).rejects.toThrow(error)
    expect(await another.value()).toEqual(before)
    expect(another.calls.commits).toEqual([])
  }
})
