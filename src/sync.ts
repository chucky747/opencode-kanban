// Live sync of the plugin's stores between app windows. The host persists every write, but a window that already
// loaded a value does not see another window's later write until it reloads (observed on Desktop 2.3.2). Windows of
// the app share one origin, so a BroadcastChannel reaches all of them.

export interface ChannelLike {
  postMessage(message: unknown): void
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void
  removeEventListener(type: "message", listener: (event: { data: unknown }) => void): void
  close?(): void
}

export interface SyncMessage {
  key: string
  value: string
  /** The sending window, so a window ignores its own echo. */
  from: string
}

export interface Sync {
  /** Tell other windows a store changed. */
  publish(key: string, value: string): void
  /** Apply other windows' changes to one store. Returns an unsubscribe function. */
  subscribe(key: string, apply: (value: string) => void): () => void
  close(): void
}

export function createSync(channel: ChannelLike | undefined, from = Math.random().toString(36).slice(2)): Sync {
  const listeners = new Map<string, Set<(value: string) => void>>()
  const onMessage = (event: { data: unknown }) => {
    const message = event.data as Partial<SyncMessage> | undefined
    if (!message || typeof message.key !== "string" || typeof message.value !== "string" || message.from === from) return
    for (const apply of listeners.get(message.key) ?? []) apply(message.value)
  }
  channel?.addEventListener("message", onMessage)
  return {
    publish(key, value) {
      channel?.postMessage({ key, value, from } satisfies SyncMessage)
    },
    subscribe(key, apply) {
      const set = listeners.get(key) ?? new Set()
      set.add(apply)
      listeners.set(key, set)
      return () => set.delete(apply)
    },
    close() {
      channel?.removeEventListener("message", onMessage)
      channel?.close?.()
      listeners.clear()
    },
  }
}

/** The window's channel, or undefined where BroadcastChannel does not exist (sync then degrades to reload). */
export function windowChannel(name = "opencode-kanban"): ChannelLike | undefined {
  const Ctor = (globalThis as { BroadcastChannel?: new (name: string) => ChannelLike }).BroadcastChannel
  return Ctor ? new Ctor(name) : undefined
}
