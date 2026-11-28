import { startWorker, type WorkerDependencies, type WorkerStore } from "./worker"

type Worker = ReturnType<typeof startWorker>
type Entry = { worker: Worker; owners: Set<WorkerDependencies> }
const active = new Map<string, Entry>()
const draining = new Map<string, Promise<void>>()

export const wakeProjectWorker = (projectKey: string) => active.get(projectKey)?.worker.localWrite()

/** A location lends its host context until it unloads; another location can take over. */
export function registerWorker(projectKey: string, owner: WorkerDependencies) {
  let entry = active.get(projectKey)
  if (!entry) {
    const owners = new Set([owner])
    let last = owner
    const get = () => (last = owners.values().next().value ?? last)
    const store: WorkerStore = {
      inspect: () => get().store.inspect(),
      setConfig: (...args) => get().store.setConfig(...args),
      reconcile: (...args) => get().store.reconcile(...args),
      saveCooldown: (...args) => get().store.saveCooldown(...args),
      preparePublish: (...args) => get().store.preparePublish(...args),
      applyRemote: (...args) => get().store.applyRemote(...args),
    }
    const fanout = (send: (owner: WorkerDependencies) => void) => {
      for (const listener of owners) {
        try { send(listener) } catch { /* notifications cannot undo durable work */ }
      }
    }
    const worker = startWorker({
      ...owner, store, readConfig: () => get().readConfig(),
      emit: (status) => fanout((listener) => listener.emit(status)),
      changed: (version) => fanout((listener) => listener.changed(version)),
    }, draining.get(projectKey))
    entry = { worker, owners }
    active.set(projectKey, entry)
  } else {
    entry.owners.add(owner)
  }
  const { worker, owners } = entry
  let released = false
  return {
    status: worker.status,
    idle: worker.idle,
    now: worker.now,
    reload: worker.reload,
    localWrite: worker.localWrite,
    release() {
      if (released) return
      released = true
      owners.delete(owner)
      if (owners.size) return
      active.delete(projectKey)
      const done = worker.stop().catch(() => {})
      draining.set(projectKey, done)
      void done.then(() => { if (draining.get(projectKey) === done) draining.delete(projectKey) })
      // A location can unload immediately; the next worker waits for any already
      // submitted request to drain before it starts up.
      return done
    },
  }
}
