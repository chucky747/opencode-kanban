// Deterministic environment for unit tests.
import type { Env } from "./board"

export function testEnv(actor = "me", start = Date.UTC(2026, 10, 22, 12, 0, 0)): Env & { tick(ms?: number): void } {
  let now = start
  let n = 0
  return {
    actor,
    now: () => new Date(now).toISOString(),
    id: () => `id${++n}`,
    tick(ms = 1000) {
      now += ms
    },
  }
}
