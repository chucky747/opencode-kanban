import { describe, expect, test } from "bun:test"
import { boardProjectKey } from "./project-key"
import { boardFailureText, destinationPlan } from "./destination"
import { locationKey, projectLocation, sessionDirectory } from "./store"

describe("RPC destination", () => {
  test("a session sends its own location directory, not a project worktree that resolves elsewhere", () => {
    const session = {
      server: { id: "sidecar" }, id: "ses_scheduled", directory: "C:\\work\\repo\\plugins\\scheduled",
      location: { directory: "C:\\work\\repo\\plugins\\scheduled" },
      project: { id: "project-scheduled", worktree: "C:\\work\\repo" },
    }
    // The board scope (display, index, legacy store) stays the project root.
    expect(projectLocation(session)?.directory).toBe("C:\\work\\repo")
    // The RPC destination is the field the host resolves to this session's own project.
    expect(sessionDirectory(session)).toBe("C:\\work\\repo\\plugins\\scheduled")
    expect(destinationPlan(sessionDirectory(session), projectLocation(session)!.directory)).toEqual([
      "C:\\work\\repo\\plugins\\scheduled", "C:\\work\\repo",
    ])
    expect(boardProjectKey(session.project.id, sessionDirectory(session)!)).toBe(session.project.id)
  })

  test("two worktrees of one git project still key one board", () => {
    const one = { server: { id: "sidecar" }, directory: "C:\\work\\repo\\wt-one", location: { directory: "C:\\work\\repo\\wt-one" }, project: { id: "project-repo", worktree: "C:\\work\\repo" } }
    const two = { server: { id: "sidecar" }, directory: "C:/work/repo/wt-two", location: { directory: "C:/work/repo/wt-two" }, project: { id: "project-repo", worktree: "C:/work/repo" } }
    expect(locationKey(projectLocation(one)!)).toBe(locationKey(projectLocation(two)!))
    expect(sessionDirectory(one)).not.toBe(sessionDirectory(two))
    // Keying by projectID is what shares the board; the destination directory is not the grouping rule.
    expect(boardProjectKey(one.project.id, sessionDirectory(one)!)).toBe(boardProjectKey(two.project.id, sessionDirectory(two)!))
    expect(boardProjectKey(one.project.id, sessionDirectory(one)!)).toBe("project-repo")
  })

  test("a global-sentinel session keys by its own path, never by the sentinel worktree", () => {
    const session = {
      server: { id: "sidecar" }, directory: "C:\\work\\scratch",
      location: { directory: "C:\\work\\scratch" }, project: { id: "global", worktree: "/" },
    }
    expect(projectLocation(session)?.directory).toBe("C:\\work\\scratch")
    expect(sessionDirectory(session)).toBe("C:\\work\\scratch")
    expect(boardProjectKey("global", sessionDirectory(session)!)).toBe("path:c:/work/scratch")
    expect(boardProjectKey("global", "/")).not.toBe(boardProjectKey("global", sessionDirectory(session)!))
    expect(destinationPlan(sessionDirectory(session), projectLocation(session)!.directory)).toEqual(["C:\\work\\scratch"])
  })

  test("the fallback list is one retry at most", () => {
    expect(destinationPlan("C:/work/repo", "C:/work/repo")).toEqual(["C:/work/repo"])
    expect(destinationPlan("C:/work/repo", undefined)).toEqual(["C:/work/repo"])
    expect(destinationPlan(undefined, "C:/work/repo")).toEqual(["C:/work/repo"])
    expect(destinationPlan(undefined, undefined)).toEqual([])
    expect(destinationPlan("C:/work/repo/sub", "C:/work/repo")).toEqual(["C:/work/repo/sub", "C:/work/repo"])
    expect(destinationPlan("C:/work/repo/sub", "C:/work/repo")).toHaveLength(2)
  })

  test("an identity refusal is shown verbatim when the server already explains the registration", () => {
    const guided = 'The selected session does not belong to the RPC destination project: this chat is in project "scheduled".\n\n' +
      "To use the board in that project, add both entries below to that project's opencode.jsonc (at C:/work/scheduled/opencode.jsonc), then reload OpenCode."
    expect(boardFailureText(new Error(guided), "C:\\work\\repo\\plugins\\scheduled")).toBe(guided)
  })

  test("a bare refusal from an older server is rewritten without the circular reopen advice", () => {
    const error = new Error("The selected session does not belong to the RPC destination project.")
    const text = boardFailureText(error, "C:\\work\\repo\\plugins\\scheduled")
    expect(text).toContain('project "scheduled"')
    expect(text).toContain("C:\\work\\repo\\plugins\\scheduled")
    expect(text).toContain("opencode.jsonc")
    expect(text).toContain("reload OpenCode")
    expect(text).not.toContain("Reopen this chat")
    expect(boardFailureText(new Error("The board is unreadable."), "C:/work/x")).toBe("The board is unreadable.")
  })
})
