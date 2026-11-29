import { expect, test } from "bun:test"
import type { AccessRecord } from "../src/gui/access"
import { inspectAccess, settingsHandlers, type Endpoint } from "../src/gui/main"

// The endpoint carries a credential-shaped header on purpose: nothing in the record may echo it.
const credential = "Basic Z2hwX3N5bnRoZXRpY2NyZWRlbnRpYWw="
const endpoint = (patch: Partial<Endpoint> = {}): Endpoint => ({
  id: "sidecar", url: "http://127.0.0.1:4096/", headers: { authorization: credential }, sameMachine: true, ...patch,
})
const endpoints = (value: Endpoint | null = endpoint()) => ({
  get: (id: string) => id === "sidecar" && value ? value : undefined,
})
const scope = { server: "sidecar", sessionID: "ses_fixture", projectID: "project-1" }
const signal = () => new AbortController().signal
const session = (patch: Record<string, unknown> = {}) => ({
  id: scope.sessionID, projectID: "project-1", location: { directory: "C:/work/proj" }, ...patch,
})
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const withFetch = async (fetchImpl: () => Promise<Response>, run: () => Promise<AccessRecord>) => {
  const original = globalThis.fetch
  globalThis.fetch = fetchImpl as unknown as typeof fetch
  try { return await run() } finally { globalThis.fetch = original }
}

test("every ownership outcome is a record, never a thrown DOMException", async () => {
  expect(await inspectAccess(scope, signal(), endpoints(null))).toMatchObject({ owner: false, code: "no-endpoint", failed: "endpoint" })
  expect(await inspectAccess({ ...scope, server: "remote" }, signal(), endpoints())).toMatchObject({ owner: false, code: "not-sidecar" })
  expect(await inspectAccess({ ...scope, sessionID: "not-a-session" }, signal(), endpoints())).toMatchObject({ owner: false, code: "invalid-session" })
  expect(await inspectAccess({ ...scope, projectID: "" }, signal(), endpoints())).toMatchObject({ owner: false, code: "invalid-project" })
  const aborted = new AbortController()
  aborted.abort()
  expect(await inspectAccess(scope, aborted.signal, endpoints())).toMatchObject({ owner: false, code: "aborted", failed: "signal" })

  const notSameMachine = await inspectAccess(scope, signal(), endpoints(endpoint({ sameMachine: false })))
  expect(notSameMachine).toMatchObject({ owner: false, code: "not-same-machine", failed: "sameMachine" })
  expect(notSameMachine.detail).toBe("expected true; got false for 127.0.0.1:4096")

  const wrongId = await inspectAccess(scope, signal(), endpoints(endpoint({ id: "another" })))
  expect(wrongId).toMatchObject({ owner: false, code: "endpoint-id", failed: "endpoint.id" })

  const credentialId = await inspectAccess(scope, signal(), endpoints(endpoint({ id: "http://user:sekret@127.0.0.1:4096" })))
  expect(credentialId).toMatchObject({ owner: false, code: "endpoint-id" })
  expect(credentialId.detail).toContain("[redacted]@")
  expect(credentialId.detail).not.toContain("sekret")

  const refused = await withFetch(async () => answer({ error: "unauthorized" }, 401), () => inspectAccess(scope, signal(), endpoints()))
  expect(refused).toMatchObject({ owner: false, code: "session-refused", failed: "response" })
  expect(refused.detail).toBe("HTTP 401 from 127.0.0.1:4096")
  expect(refused.reason).toContain("desktop host refused the ownership check")

  const unreachable = await withFetch(async () => { throw new DOMException("The operation was aborted.", "AbortError") },
    () => inspectAccess(scope, signal(), endpoints()))
  expect(unreachable).toMatchObject({ owner: false, code: "session-unreachable", failed: "fetch" })
  expect(unreachable.detail).toBe("AbortError from 127.0.0.1:4096")

  const mismatch = await withFetch(async () => answer(session({ id: "ses_other" })), () => inspectAccess(scope, signal(), endpoints()))
  expect(mismatch).toMatchObject({ owner: false, code: "session-mismatch", failed: "session.id" })
  expect(mismatch.detail).toContain("ses_fixture")
  expect(mismatch.detail).toContain("ses_other")

  const project = await withFetch(async () => answer(session({ projectID: "project-2" })), () => inspectAccess(scope, signal(), endpoints()))
  expect(project).toMatchObject({ owner: false, code: "project-mismatch", failed: "projectMatch" })
  expect(project.detail).toBe('expected project-1; got project-2 for session project project-2 in C:/work/proj')

  const owner = await withFetch(async () => answer(session()), () => inspectAccess(scope, signal(), endpoints()))
  expect(owner).toMatchObject({ owner: true, code: "owner", failed: "none" })
  expect(owner.detail).toContain("127.0.0.1:4096")

  for (const record of [notSameMachine, wrongId, credentialId, refused, unreachable, mismatch, project, owner]) {
    expect(JSON.stringify(record)).not.toMatch(/authorization|Z2hwX3N5bnRoZXRpY2NyZWRlbnRpYWw|Bearer|ghp_|github_pat_|sekret/i)
  }
})

test("the read-only access method returns the record while a write still names the reason", async () => {
  const writer = settingsHandlers((input, callerSignal) => inspectAccess(input, callerSignal, endpoints(null)),
    { file: "unused/sync.json", home: "unused" })
  const caller = { window: 1, signal: signal() }
  const record = await writer.access(scope, caller)
  expect(record.code).toBe("no-endpoint")
  expect(record.reason).toContain("cannot change this project's sync settings")
  expect(record.reason).toContain("still work here")
  await expect(writer.writeProject({ ...scope, config: {} }, caller)).rejects.toThrow("cannot change this project's sync settings")
  await expect(writer.read(scope, caller)).rejects.toThrow("cannot change this project's sync settings")
  expect(JSON.stringify(record)).not.toMatch(/authorization|Z2hwX3N5bnRoZXRpY2NyZWRlbnRpYWw|Bearer|ghp_/i)
})

// The host's own client reads `value.data` from `GET /api/session/:id`, so the wire body is `{ data: <session> }`.
// The three cases are pinned separately: same chat passes, a different chat is refused, and an answer that cannot
// name the chat is refused for its own stated reason (never silently allowed).
const envelope = (value: unknown) => ({ data: value })

test("the host's { data } envelope for this chat grants ownership", async () => {
  const owner = await withFetch(async () => answer(envelope(session())), () => inspectAccess(scope, signal(), endpoints()))
  expect(owner).toMatchObject({ owner: true, code: "owner", failed: "none" })
  expect(owner.detail).toContain("127.0.0.1:4096")
})

test("a different chat is still refused when the host names its own id", async () => {
  for (const body of [envelope(session({ id: "ses_other" })), session({ id: "ses_other" })]) {
    const mismatch = await withFetch(async () => answer(body), () => inspectAccess(scope, signal(), endpoints()))
    expect(mismatch).toMatchObject({ owner: false, code: "session-mismatch", failed: "session.id" })
    expect(mismatch.detail).toContain("ses_fixture")
    expect(mismatch.detail).toContain("ses_other")
    expect(mismatch.reason).toContain("returned a different chat")
  }
})

test("a host that answers without an id is refused as unidentified, never allowed", async () => {
  const noId = await withFetch(async () => answer(envelope({ projectID: "project-1", location: { directory: "C:/work/proj" } })),
    () => inspectAccess(scope, signal(), endpoints()))
  expect(noId).toMatchObject({ owner: false, code: "session-unidentified", failed: "session.id" })
  expect(noId.reason).toContain("did not say which chat")
  expect(noId.detail).toBe("the host returned no session id")

  const notASession = await withFetch(async () => answer(envelope(null)), () => inspectAccess(scope, signal(), endpoints()))
  expect(notASession).toMatchObject({ owner: false, code: "session-unidentified", failed: "session" })

  const plainText = await withFetch(async () => answer("not a session"), () => inspectAccess(scope, signal(), endpoints()))
  expect(plainText).toMatchObject({ owner: false, code: "session-unidentified", failed: "session" })

  for (const record of [noId, notASession, plainText]) {
    expect(record.owner).toBe(false)
    expect(JSON.stringify(record)).not.toMatch(/authorization|Z2hwX3N5bnRoZXRpY2NyZWRlbnRpYWw|Bearer|ghp_|github_pat_/i)
  }
})
