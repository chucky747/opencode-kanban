import { homedir } from "node:os"
import { join } from "node:path"

export function syncHome() {
  if (process.env.OPENCODE_KANBAN_HOME) return process.env.OPENCODE_KANBAN_HOME
  const data = process.platform === "win32"
    ? process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local")
    : process.platform === "darwin"
      ? join(homedir(), "Library", "Application Support")
      : process.env.XDG_DATA_HOME || join(homedir(), ".local", "share")
  return join(data, "opencode-kanban")
}

export const configFile = () => join(syncHome(), "sync.json")
