export const SYNC_STATES = ["off", "connected", "syncing", "paused", "needs-attention", "error"] as const
export type SyncStatus = {
  state: (typeof SYNC_STATES)[number]
  lastCheckAt: number | null
  nextRetryAt: number | null
  pending: number
  conflicts: number
  message?: string
}

export const OFF_STATUS: SyncStatus = { state: "off", lastCheckAt: null, nextRetryAt: null, pending: 0, conflicts: 0 }
