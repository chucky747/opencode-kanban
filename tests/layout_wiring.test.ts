import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { createCard, defaultEnv } from "../src/board"
import { emptyBoard } from "../src/model"
import { read, write, type StoredBoard } from "../src/server-store"
import type { SyncConfig } from "../src/sync/config"
import { encodeRemote, GitHubError, validateRemote, type CommitRequest, type GitHubTransport } from "../src/sync/github"
import { INDEX_PATH, parseIndex } from "../src/sync/layout"
import { layoutTransport } from "../src/sync/layout-remote"
import { boardLibrary, BoardLibraryError, validateBoardFile } from "../src/sync/library"
import { projectBoard } from "../src/sync/projection"
import { setupProjectSync } from "../src/sync/server"
import { writeProject } from "../src/sync/settings-store"

const repo = { id: "123", nameWithOwner: "test/wired" }
const key = "wired-project"
const config: SyncConfig = {
  version: 1, boardId: "wired-board-1", repo, branch: "main", path: "board.json",
  intervalMs: 30_000, paused: false, mode: "join", replica: { name: "Wired" },
}

/**
 * A branch repository with one immutable tree per head and a compare-and-set
 * commit. Reading an old head still works (as Git does), so a stale write is
 * refused by the head check rather than by a missing read.
 */
function wiredRepository() {
  let generation = 0
  const sha = () => (++generation).toString(16).padStart(40, "0")
  const heads = new Map<string, string>()
  const trees = new Map<string, Map<string, string>>()
  const commits: { message: string; files: string[]; legacy: boolean }[] = []
  let beforeCommit: (() => void) | undefined
  const current = (branch: string) => {
    if (!heads.has(branch)) { const head = sha(); heads.set(branch, head); trees.set(head, new Map()) }
    return trees.get(heads.get(branch)!)!
  }
  const transport: GitHubTransport = {
    async repo() { return { id: repo.id, private: true, defaultBranch: "main" } },
    async locate() { return { repo, defaultBranch: "main" } },
    async check() { return { connected: true, private: true, account: "fixture", writeAccess: "verified" } },
    async head(_ref, branch) { current(branch); return heads.get(branch)! },
    async read(_ref, branch, path, at) {
      const files = at === undefined ? trees.get(heads.get(branch) ?? "") : trees.get(at)
      if (!files) throw new GitHubError("missing")
      const text = files.get(path)
      if (text === undefined) throw new GitHubError("missing")
      return { text, commit: at ?? heads.get(branch)!, blob: "fixture" }
    },
    async list(_ref, branch, dir) {
      const files = trees.get(heads.get(branch) ?? "") ?? new Map<string, string>()
      const names = new Set<string>()
      for (const path of files.keys()) {
        if (!path.startsWith(`${dir}/`)) continue
        const name = path.slice(dir.length + 1).split("/")[0]
        if (name) names.add(name)
      }
      return { entries: [...names].map((name) => ({
        path: `${dir}/${name}`,
        type: [...files.keys()].some((path) => path.startsWith(`${dir}/${name}/`)) ? "dir" as const : "file" as const,
      })), commit: heads.get(branch) ?? sha() }
    },
    async proveAbsent(_ref, path, at) {
      const files = trees.get(at)
      if (!files) return
      if (files.has(path) || [...files.keys()].some((file) => file.startsWith(`${path}/`))) throw new GitHubError("unsafe")
    },
    async commit(_ref, request: CommitRequest) {
      if (request.expectedHead !== heads.get(request.branch)) throw new GitHubError("conflict")
      const prior = trees.get(request.expectedHead)
      if (!prior) throw new GitHubError("conflict")
      beforeCommit?.()
      beforeCommit = undefined
      if (request.expectedHead !== heads.get(request.branch)) throw new GitHubError("conflict")
      if (!request.files) {
        commits.push({ message: request.message, files: [request.path], legacy: true })
        throw new Error("the old single-file publish reached the wired transport")
      }
      const next = new Map(prior)
      for (const file of request.files) next.set(file.path, file.text)
      const head = sha()
      trees.set(head, next)
      heads.set(request.branch, head)
      commits.push({ message: request.message, files: request.files.map((file) => file.path), legacy: false })
      return { head }
    },
    async assertDescendant() {},
  }
  const head = (branch = "main") => heads.get(branch)!
  return {
    transport,
    commits,
    head,
    file: (path: string) => trees.get(head())?.get(path),
    paths: () => [...trees.get(head())?.keys() ?? []].sort(),
    write(path: string, text: string) { current("main").set(path, text) },
    commitTree(path: string, text: string) {
      const next = new Map(current("main"))
      next.set(path, text)
      const id = sha()
      trees.set(id, next)
      heads.set("main", id)
    },
    at(path: string) {
      const text = trees.get(head())?.get(path)
      return text === undefined ? undefined : JSON.parse(text) as Record<string, unknown>
    },
    beforeNextCommit(hook: () => void) { beforeCommit = hook },
  }
}

function memoryStore() {
  let record: StoredBoard | undefined
  return {
    async get(_key: string) { return structuredClone(record) },
    async set(_key: string, next: StoredBoard) { record = structuredClone(next) },
  }
}

/** A controllable clock: sleeps resolve only when time is advanced. */
function clock() {
  let time = 0
  const sleepers = new Map<() => void, number>()
  const workers = new Set<{ idle: () => Promise<void> }>()
  const advance = (next: number) => {
    time = next
    for (const [wake, due] of sleepers) if (due <= time) wake()
  }
  return {
    now: () => time,
    sleep: (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
      const wake = () => { signal.removeEventListener("abort", wake); sleepers.delete(wake); resolve() }
      sleepers.set(wake, time + ms)
      if (signal.aborted) wake()
      else signal.addEventListener("abort", wake, { once: true })
    }),
    advance,
    async at(next: number) {
      advance(next)
      await Promise.all([...workers].map((worker) => worker.idle()))
    },
    track<T extends { idle: () => Promise<void> }>(worker: T) { workers.add(worker); return worker },
  }
}

async function withFile(fn: (file: string) => Promise<void>) {
  const dir = fileURLToPath(new URL("../../../artifacts/temp/", import.meta.url))
  await mkdir(dir, { recursive: true })
  const temp = await mkdtemp(join(dir, "kanban-wiring-"))
  try { await fn(join(temp, "sync.json")) } finally { await rm(temp, { force: true, recursive: true }) }
}

async function start(file: string, repository: ReturnType<typeof wiredRepository>, store = memoryStore()) {
  await writeProject(file, key, config)
  const time = clock()
  const worker = time.track(setupProjectSync(key, store, { emit: () => {}, changed: () => {} }, "/wired", {
    ...time, file, transport: repository.transport, jitter: () => 0, log: () => {},
    backup: async () => "fixture.json",
  }))
  return { time, worker, store }
}

/** The wire document inside a board file, as the old single-file format saw it. */
const wireOf = (file: Record<string, unknown>) => ({
  schema: 2, boardId: file.boardId, board: file.board, accepted: file.accepted,
  conflicts: file.conflicts, updatedAt: file.updatedAt,
})

test("register, publish, rename and archive round trip through the server entry points", async () => withFile(async (file) => {
  const repository = wiredRepository()
  const { time, worker, store } = await start(file, repository)
  try {
    const registered = await worker.register("Wired Project")
    expect(registered.created).toBe(true)
    expect(registered.entry).toEqual({ id: config.boardId, name: "Wired Project", file: "boards/wired-project.json" })
    // The index and the board file are one atomic commit.
    expect(repository.commits.at(-1)).toMatchObject({
      files: [INDEX_PATH, "boards/wired-project.json"], legacy: false, message: "Create Kanban board for Wired Project",
    })

    // Join the registered project and publish a local card through the worker.
    expect(await worker.preview()).toMatchObject({ remotePresent: true })
    await worker.bind()
    const saved = (await read(store, key))!
    await write(store, key, createCard(saved.board, { title: "Wired card" }, defaultEnv("Wired")).board, saved.version)
    worker.localWrite()
    await time.at(2_000)
    const published = repository.at("boards/wired-project.json")!
    expect(validateBoardFile(JSON.stringify(published), { projectId: config.boardId })).toMatchObject({
      value: { projectId: config.boardId, projectName: "Wired Project", version: 2 },
    })
    expect((published.board as { cards: { title: string }[] }).cards.map((card) => card.title)).toContain("Wired card")
    expect(repository.commits.at(-1)!.files).toEqual(["boards/wired-project.json"])

    // Rename keeps the slug and moves the index and the board document together.
    const renamed = await worker.rename("Renamed Project")
    expect(renamed.entry.file).toBe("boards/wired-project.json")
    expect(repository.commits.at(-1)!.files).toEqual([INDEX_PATH, "boards/wired-project.json"])
    expect(repository.at("boards/wired-project.json")).toMatchObject({ projectName: "Renamed Project", version: 3 })
    const index = repository.at(INDEX_PATH)!
    expect((index.projects as { name: string }[])[0]!.name).toBe("Renamed Project")

    // Deletion archives: the index and the archive copy commit together; the
    // original file and its history are left in place.
    const archived = await worker.archive()
    expect(archived.entry.archive).toStartWith("boards/archive/wired-project-")
    expect(repository.commits.at(-1)!.files).toEqual([INDEX_PATH, archived.entry.archive])
    expect(repository.file("boards/wired-project.json")).toBeDefined()
    expect(repository.file(archived.entry.archive)).toBeDefined()

    const layout = await worker.layout()
    expect(layout).toMatchObject({ registered: false, file: null, legacy: false, problems: [],
      index: { present: true, projects: 0, archived: 1 } })
    expect(layout.archived).toMatchObject([{ id: config.boardId, name: "Renamed Project", file: "boards/wired-project.json",
      archive: archived.entry.archive, present: true, updatedAt: expect.any(String) }])

    // A file the index does not name is reported, not adopted.
    repository.write("boards/stray.json", "{}")
    expect((await worker.layout()).unregistered).toEqual(["boards/stray.json"])

    // No write in the whole round trip used the old single-file shape, and the
    // old path was never created.
    expect(repository.commits.every((commit) => !commit.legacy)).toBe(true)
    expect(repository.paths()).not.toContain("board.json")
  } finally { await worker.release() }
}))

test("a stale head refuses the wired publish and the peer's board survives", async () => withFile(async (file) => {
  const repository = wiredRepository()
  const { time, worker, store } = await start(file, repository)
  try {
    await worker.register("Wired Project")
    await worker.preview()
    await worker.bind()
    const saved = (await read(store, key))!
    await write(store, key, createCard(saved.board, { title: "Mine" }, defaultEnv("Wired")).board, saved.version)
    // A peer lands a board write after our read and before our commit. Only the
    // index and the board file move; our expected head is now stale.
    repository.beforeNextCommit(() => {
      const current = repository.at("boards/wired-project.json")!
      const peer = projectBoard(createCard(emptyBoard(), { title: "Peer" }, defaultEnv("Peer")).board).board
      repository.commitTree("boards/wired-project.json", JSON.stringify({
        ...current, version: Number(current.version) + 1, board: peer,
      }))
    })
    worker.localWrite()
    await time.at(2_000)
    await time.at(2_250)
    const shared = repository.at("boards/wired-project.json")!
    // Refusal is not loss: the worker re-read the newer board and re-applied its
    // own queued change on top instead of overwriting the peer's.
    expect((shared.board as { cards: { title: string }[] }).cards.map((card) => card.title).sort()).toEqual(["Mine", "Peer"])
    expect(Number(shared.version)).toBeGreaterThan(2)
  } finally { await worker.release() }
}))

test("a version conflict refuses without writing, and every write carries the head it read", async () => withFile(async (file) => {
  const repository = wiredRepository()
  const { worker } = await start(file, repository)
  try {
    await worker.register("Wired Project")
    const head = repository.head()
    const library = boardLibrary({ transport: repository.transport, repo, branch: "main", defaultBranch: "main" })
    const before = await library.read(config.boardId)
    expect(before.file.version).toBe(1)

    // A peer moves the branch and the board file to revision 2.
    repository.commitTree("boards/wired-project.json", JSON.stringify({
      ...repository.at("boards/wired-project.json")!, version: 2,
    }))
    expect(repository.head()).not.toBe(head)
    const conflict = await library.publish(config.boardId, { board: projectBoard(emptyBoard()).board }, before.file.version)
      .then(() => undefined, (error: unknown) => error)
    expect(conflict).toBeInstanceOf(BoardLibraryError)
    expect((conflict as BoardLibraryError).code).toBe("version_conflict")
    expect(repository.at("boards/wired-project.json")).toMatchObject({ version: 2 })

    // The wired adapter always commits against the head it read; a stale head is
    // refused by compare-and-set and nothing is written.
    const layout = layoutTransport({ transport: repository.transport, repo, branch: "main", projectId: config.boardId,
      defaultBranch: "main", legacyPath: config.path })
    const stale = await layout.commit(repo, { branch: "main", expectedHead: head, path: config.path, message: "Stale",
      text: encodeRemote(config.boardId, projectBoard(emptyBoard()).board, {}, []) })
      .then(() => undefined, (error: unknown) => error)
    expect(stale).toBeInstanceOf(GitHubError)
    expect((stale as GitHubError).code).toBe("conflict")
    expect(repository.at("boards/wired-project.json")).toMatchObject({ version: 2 })
    expect(repository.commits.every((commit) => !commit.legacy)).toBe(true)
  } finally { await worker.release() }
}))

test("a non-default branch is refused by the wired connection", async () => withFile(async (file) => {
  const repository = wiredRepository()
  await writeProject(file, key, { ...config, branch: "feature/alpha" })
  const time = clock()
  const worker = time.track(setupProjectSync(key, memoryStore(), { emit: () => {}, changed: () => {} }, "/wired", {
    ...time, file, transport: repository.transport, jitter: () => 0, log: () => {}, backup: async () => "fixture.json",
  }))
  try {
    const refused = await worker.preview().then(() => undefined, (error: unknown) => error)
    expect(refused).toBeInstanceOf(GitHubError)
    expect((refused as GitHubError).code).toBe("not_default_branch")
    expect(repository.paths()).toEqual([])
  } finally { await worker.release() }
}))

test("a legacy board is reported and migrated explicitly through the wired path", async () => withFile(async (file) => {
  const repository = wiredRepository()
  const { worker } = await start(file, repository)
  try {
    const legacy = projectBoard(createCard(emptyBoard(), { title: "Legacy" }, defaultEnv("Old")).board).board
    const legacyText = encodeRemote(config.boardId, legacy, {}, [], new Date(0).toISOString())
    repository.write("board.json", legacyText)

    const report = await worker.layout()
    expect(report).toMatchObject({ legacy: true, index: { present: false }, registered: false, problems: ["legacy_layout"] })
    const refused = await worker.register("Legacy").then(() => undefined, (error: unknown) => error)
    expect(refused).toBeInstanceOf(BoardLibraryError)
    expect((refused as BoardLibraryError).code).toBe("legacy_layout")
    expect(repository.paths()).toEqual(["board.json"])

    const migrated = await worker.migrateLegacy()
    expect(migrated.migrated).toBe(true)
    expect(migrated.entry.file).toBe("boards/wired-project.json")
    expect(repository.commits.at(-1)!.files).toEqual([INDEX_PATH, "boards/wired-project.json"])
    expect(repository.file("board.json")).toBe(legacyText)
    const file = repository.at("boards/wired-project.json")!
    expect(file).toMatchObject({ projectId: config.boardId, projectName: "wired-project", version: 1 })
    expect(validateRemote(JSON.stringify(wireOf(file)), { boardId: config.boardId }))
      .toMatchObject({ value: { board: { cards: [{ title: "Legacy" }] } } })
    expect((await worker.layout()).registered).toBe(true)

    // Calling migration again is safe and writes nothing new.
    const commits = repository.commits.length
    expect((await worker.migrateLegacy()).migrated).toBe(false)
    expect(repository.commits).toHaveLength(commits)
    const index = parseIndex(repository.file(INDEX_PATH)!)
    if ("error" in index) throw new Error(index.error)
    expect(index.value.projects).toHaveLength(1)
  } finally { await worker.release() }
}))
