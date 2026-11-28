import { BoardError } from "./board"

/** The host uses the same sentinel for every non-repository directory. */
export function boardProjectKey(projectID: string, directory: string) {
  if (projectID === "global") {
    const path = directory.replace(/\\/g, "/").replace(/\/+$/, "") || "/"
    return `path:${/^(?:[a-z]:|\/\/)/i.test(path) ? path.toLowerCase() : path}`
  }
  if (!projectID) throw new BoardError("This session has no project.")
  return projectID
}
