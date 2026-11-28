import { randomUUID } from "node:crypto"
import { watchFile, unwatchFile, type Stats } from "node:fs"
import { dirname } from "node:path"
import type { ServerStore } from "../server-store"
import { bindingActions } from "./bind"
import { targetKey, validateConfig } from "./config"
import { configFile, syncHome } from "./paths"
import { identityStore } from "./identity"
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
    backup: overrides.backup ?? ((doc, version) => backupBoard(dirname(file), doc, version)),
  })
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
    release() {
      if (!overrides.sleep) unwatchFile(file, onSettingsChanged)
      return worker.release()
    },
  }
}
