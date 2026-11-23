import { describe, expect, test } from "bun:test"
import { createSync, type ChannelLike } from "./sync"

/** In-memory bus with BroadcastChannel semantics: a post reaches every other channel, not the sender. */
function bus() {
  const channels: FakeChannel[] = []
  class FakeChannel implements ChannelLike {
    listeners = new Set<(event: { data: unknown }) => void>()
    constructor() {
      channels.push(this)
    }
    postMessage(message: unknown) {
      for (const other of channels) if (other !== this) for (const l of other.listeners) l({ data: structuredClone(message) })
    }
    addEventListener(_: "message", l: (event: { data: unknown }) => void) {
      this.listeners.add(l)
    }
    removeEventListener(_: "message", l: (event: { data: unknown }) => void) {
      this.listeners.delete(l)
    }
  }
  return () => new FakeChannel()
}

describe("window sync", () => {
  test("a change published in one window is applied in the other", () => {
    const make = bus()
    const a = createSync(make(), "a")
    const b = createSync(make(), "b")
    const seen: string[] = []
    b.subscribe("board|sidecar|/p", (v) => seen.push(v))
    a.publish("board|sidecar|/p", '{"doc":1}')
    expect(seen).toEqual(['{"doc":1}'])
  })
  test("other keys and own echoes are ignored", () => {
    const make = bus()
    const a = createSync(make(), "a")
    const b = createSync(make(), "b")
    const seenA: string[] = []
    const seenB: string[] = []
    a.subscribe("k", (v) => seenA.push(v))
    b.subscribe("other", (v) => seenB.push(v))
    a.publish("k", "x")
    expect(seenA).toEqual([])
    expect(seenB).toEqual([])
  })
  test("unsubscribe stops updates and malformed messages are dropped", () => {
    const make = bus()
    const ch = make()
    const a = createSync(ch, "a")
    const b = createSync(make(), "b")
    const seen: string[] = []
    const off = b.subscribe("k", (v) => seen.push(v))
    ch.postMessage({ key: "k" })
    ch.postMessage("junk")
    a.publish("k", "1")
    off()
    a.publish("k", "2")
    expect(seen).toEqual(["1"])
  })
  test("without a channel sync is a no-op", () => {
    const s = createSync(undefined)
    expect(() => s.publish("k", "v")).not.toThrow()
    expect(typeof s.subscribe("k", () => {})).toBe("function")
  })
})
