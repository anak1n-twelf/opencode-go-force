import { Schema } from "effect"
import type { MainContext } from "@opencode/plugin/gui/main"
import { consoleIpc, EXPORT_URL, type ExportRange, type ExportResult } from "./console"

const CACHE_MS = 60_000

type PendingExport = { controller: AbortController; result: Promise<ExportResult> }

/** Error codes the windows translate; the Console's own response text is never passed on. */
function failure(status: number): ExportResult {
  const error =
    status === 401
      ? "unauthorized"
      : status === 403
        ? "forbidden"
        : status === 429
          ? "rate"
          : status === 503
            ? "unavailable"
            : status === 400
              ? "request"
              : "server"
  return { ok: false, status, error }
}

/**
 * The main-process half: holds the Console API key encrypted with the OS keychain (Electron safeStorage: DPAPI on
 * Windows, Keychain on macOS, libsecret on Linux), calls the usage export, and hands windows only the CSV.
 */
export async function setupMain(ctx: MainContext) {
  const { safeStorage } = await import("electron")
  const ipc = consoleIpc(ctx.id)
  const stored = ctx.storage.store("console-key", { schema: Schema.String, initial: "" })
  const cache = new Map<ExportRange, { at: number; result: ExportResult }>()
  const pending = new Map<ExportRange, PendingExport>()
  let account = stored.value
  let connectionAttempt = 0

  const resetCache = () => {
    account = stored.value
    cache.clear()
    for (const { controller } of pending.values()) controller.abort()
    pending.clear()
  }

  const secure = () => {
    try {
      if (!safeStorage.isEncryptionAvailable()) return false
      // Electron reports `basic_text` when Linux has no keyring and encrypts with a hardcoded password.
      // That is not a secret store, so the Console key is not stored at all.
      const storage = safeStorage as typeof safeStorage & { getSelectedStorageBackend?: () => string }
      if (process.platform === "linux" && storage.getSelectedStorageBackend?.() === "basic_text") return false
      return true
    } catch {
      return false
    }
  }
  const readKey = (encrypted: string) => {
    if (!encrypted) return undefined
    try {
      return safeStorage.decryptString(Buffer.from(encrypted, "base64"))
    } catch {
      return undefined
    }
  }
  const request = async (key: string, range: ExportRange, signal = AbortSignal.timeout(20_000)): Promise<ExportResult> => {
    try {
      const response = await fetch(`${EXPORT_URL}?range=${range}`, {
        headers: { Authorization: `Bearer ${key}`, Accept: "text/csv" },
        signal,
      })
      if (!response.ok) return failure(response.status)
      return { ok: true, csv: await response.text(), updatedAt: Date.now() }
    } catch {
      return { ok: false, error: "network" }
    }
  }

  const exportUsage = async (range: ExportRange, refresh: boolean): Promise<ExportResult> => {
    if (account !== stored.value) resetCache()
    const running = pending.get(range)
    if (running) return running.result
    const cached = cache.get(range)
    if (!refresh && cached && Date.now() - cached.at < CACHE_MS) return cached.result
    const key = readKey(account)
    if (!key) return { ok: false, error: "disconnected" }

    const encrypted = account
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)])
    const result = request(key, range, signal).then((value): ExportResult => {
      if (encrypted !== stored.value || controller.signal.aborted) return { ok: false, error: "disconnected" }
      if (value.error === "unauthorized" || value.error === "forbidden") resetCache()
      if (value.ok) cache.set(range, { at: Date.now(), result: value })
      return value
    }).finally(() => {
      if (pending.get(range)?.controller === controller) pending.delete(range)
    })
    pending.set(range, { controller, result })
    return result
  }

  ctx.provide(ipc, {
    status: () => ({ connected: !!stored.value, secure: secure(), supportsRefresh: true }),
    connect: async (input) => {
      const key = input.trim()
      if (!key) return { ok: false, error: "empty" }
      // Never keep a key in plain text: without the OS keychain, nothing is stored.
      if (!secure()) return { ok: false, error: "insecure" }
      const attempt = ++connectionAttempt
      const result = await request(key, "7d")
      if (attempt !== connectionAttempt) return { ok: false, error: "disconnected" }
      if (!result.ok) return result
      stored.set(safeStorage.encryptString(key).toString("base64"))
      resetCache()
      cache.set("7d", { at: Date.now(), result })
      ctx.log.write("info", "go usage: console export connected")
      return { ok: true }
    },
    disconnect: () => {
      connectionAttempt++
      ctx.storage.remove("console-key")
      resetCache()
    },
    exportUsage: (range) => exportUsage(range, false),
    refreshUsage: (range) => exportUsage(range, true),
  })
}
