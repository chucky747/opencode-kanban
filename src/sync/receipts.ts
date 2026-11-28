import { randomUUID } from "node:crypto"

export type Accepted = Record<string, { ids: string[] }>
export const MAX_ACCEPTED_IDS = 2_000
export const newOpId = (replicaId: string, seq: number) => `${replicaId}:${seq}:${randomUUID()}`
export function operationId(id: string) {
  // The token is optional only for already-persisted legacy operations.
  const match = /^([a-z0-9][a-z0-9_-]{7,127}):([1-9]\d*)(?::[a-z0-9_-]{8,128})?$/i.exec(id)
  const seq = Number(match?.[2])
  return match && Number.isSafeInteger(seq) ? { replicaId: match[1]!, seq } : undefined
}
export const receiptFor = (accepted: Accepted | undefined, replicaId: string) =>
  accepted && Object.hasOwn(accepted, replicaId) ? accepted[replicaId] : undefined
export function isAccepted(accepted: Accepted | undefined, id: string) {
  const op = operationId(id)
  if (!op) return false
  return receiptFor(accepted, op.replicaId)?.ids.includes(id) ?? false
}

export function addAccepted(accepted: Accepted, replicaId: string, ids: readonly string[]): Accepted | undefined {
  const prior = receiptFor(accepted, replicaId)
  const exact = [...new Set([...(prior?.ids ?? []), ...ids])]
  if (exact.length > MAX_ACCEPTED_IDS) return
  return { ...accepted, [replicaId]: { ids: exact } }
}
