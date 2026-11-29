import { randomUUID } from "node:crypto"
import { watchFile, unwatchFile, type Stats } from "node:fs"
import { dirname } from "node:path"
import { emptyBoard } from "../model"
import type { ServerStore } from "../server-store"
import { bindingActions } from "./bind"
import { targetKey, validateConfig } from "./config"
import { configFile, syncHome } from "./paths"
import { identityStore } from "./identity"
import { layoutStatus } from "./layout-remote"
import { boardLibrary } from "./library"
import { projectBoard } from "./projection"
import { backupBoard, readConfigFile } from "./settings-store"
import { createGitHubTransport } from "./github"
import { registerWorker } from "./registry"
import { workerSleep, workerStore, type WorkerDependencies } from "./worker"

/** Called by normal server plugin setup, independent of UI or RPC calls. */
export function setupProjectSync(projectKey: string, store: ServerStore,
  callbacks: Pick<WorkerDependencies, "emit" | "changed">, checkout?: string,
  overrides: Partial<Pick<WorkerDependencies, "now" | "sleep" | "jitter" | "log">> & {
    file?: string; transport?: ReturnType<typeof createGitHubTransport>; backup?: (doc: string, version: number) => Promise<string>
  } = {}) {
  const file = overrides.file ?? configFile()
  const readConfig = async () => {
    const projects = await readConfigFile(file)
    return Object.hasOwn(projects, projectKey) ? projects[projectKey] : undefined
  }
  const local = workerStore(store, projectKey, identityStore(projectKey, overrides.file ? dirname(file) : syncHome()))
  const transport = overrides.transport ?? createGitHubTransport()
  const worker = registerWorker(projectKey, {
    now: Date.now, sleep: workerSleep, jitter: (ms) => (Math.random() - 0.5) * ms * 0.1,
    transport,
    log: (safe) => console.warn("[kanban] GitHub sync:", safe),
    ...overrides, ...callbacks, checkout, store: local, readConfig,
  })
  // Observe atomic replacements, removals and repairs, even while the worker is backing off.
  // Fake-clock tests intentionally drive the worker without real-time file watchers.
  const onSettingsChanged = (next: Stats, prior: Stats) => {
    if (next.mtimeMs !== prior.mtimeMs || next.size !== prior.size || next.ino !== prior.ino) worker.reload()
  }
  if (!overrides.sleep) watchFile(file, { interval: 1_000, persistent: false }, onSettingsChanged)
  const actions = bindingActions({
    transport, store: local, readConfig, changed: callbacks.changed, checkout, makeBoardId: randomUUID, projectKey,
    projectName: projectKey,
    backup: overrides.backup ?? ((doc, version) => backupBoard(dirname(file), doc, version)),
  })
  /** The layout operations, on the same verified repository and default branch as the worker. */
  const shared = async () => {
    const config = await readConfig()
    if (!config) throw new Error("Save owner settings for this project before managing the shared layout.")
    const settings = validateConfig(config)
    const metadata = await transport.repo(settings.repo)
    return {
      settings, metadata,
      library: boardLibrary({ transport, repo: settings.repo, branch: settings.branch, defaultBranch: metadata.defaultBranch,
        legacyPath: settings.path }),
    }
  }
  const layoutBoard = async () => {
    const current = await local.inspect()
    return projectBoard(current?.board ?? emptyBoard(), checkout).board
  }
  return {
    ...worker,
    async info() {
      const saved = (await local.inspect())?.sync?.config
      const config = await readConfig()
      return { ...(config && { config: validateConfig(config) }), bound: Boolean(saved && config && targetKey(saved) === targetKey(config)),
        retained: Boolean(saved) }
    },
    preview: actions.preview,
    async bind() { await actions.bind(); worker.reload(); worker.now() },
    async disconnect() {
      if (await readConfig()) throw new Error("Remove this connection in local owner settings first.")
      worker.reload()
    },
    /** Register this project in the shared index and write its first board file in one commit. */
    async register(name?: string) {
      const { settings, library } = await shared()
      // The index project ID and the board document's board ID are one value:
      // it is the identity every read and write resolves through.
      return library.create({ project: { id: settings.boardId, name: (name ?? projectKey).trim() || projectKey },
        board: await layoutBoard(), boardId: settings.boardId })
    },
    async rename(name: string) {
      const { settings, library } = await shared()
      return library.rename(settings.boardId, name)
    },
    async archive() {
      const { settings, library } = await shared()
      return library.archive(settings.boardId)
    },
    /** Explicit migration of a legacy one-file-per-branch board; never automatic. */
    async migrateLegacy(input: { branch?: string; path?: string } = {}) {
      const { settings, library } = await shared()
      return library.migrateLegacy({ project: { id: settings.boardId, name: projectKey }, boardId: settings.boardId,
        branch: input.branch ?? settings.branch, ...(input.path && { path: input.path }) })
    },
    /** Read-only verify/status: which projects have files and which are unregistered. */
    async layout() {
      const config = await readConfig()
      if (!config) throw new Error("Save owner settings for this project before checking the shared layout.")
      const settings = validateConfig(config)
      const metadata = await transport.repo(settings.repo)
      return layoutStatus({ transport, repo: settings.repo, branch: settings.branch, projectId: settings.boardId,
        legacyPath: settings.path, defaultBranch: metadata.defaultBranch })
    },
    release() {
      if (!overrides.sleep) unwatchFile(file, onSettingsChanged)
      return worker.release()
    },
  }
}
