import type { MountedSession, usePlugin } from "@opencode/plugin/gui"
import type { UsageLimitsInfo } from "@opencode/client/promise"
import { createMemo, createRoot, createSignal, type Accessor } from "solid-js"

export interface LimitsState {
  readonly info: UsageLimitsInfo | null | undefined
  readonly error?: string
  readonly loading: boolean
  readonly updatedAt?: number
}

interface Entry {
  readonly state: Accessor<LimitsState>
  refresh(): Promise<void>
  /** The poll interval each current user asked for. */
  requests: number[]
  timer?: ReturnType<typeof setInterval>
  interval: number
}

const entries = new Map<string, Entry>()

/** Calm refresh for the header chip; the open panel asks for a faster one. */
export const SLOW = 120_000
export const FAST = 30_000

type Source = Pick<MountedSession, "server" | "location">

export function useUsageWorkspace(ctx: Pick<ReturnType<typeof usePlugin>, "servers" | "sessions">) {
  const server = createMemo(() => {
    const ids = ctx.servers.list()
    const id = ids.find((value) => ctx.servers.get(value)?.builtin) ?? ids[0]
    return id ? ctx.servers.get(id) : undefined
  })
  const location = () => ctx.sessions.list().find((session) => session.location)?.location ?? server()?.data.location.default()
  return { server, location }
}

const keyOf = (source: Source) => `${source.server.id}\n${source.location?.directory ?? ""}`

/**
 * One shared Go limits reading per server and workspace, so the header chip and the panel agree and the account is
 * asked once. Each user holds it while mounted; the poll runs at the fastest interval any user asked for.
 */
export function limitsFor(source: Source): Entry {
  const key = keyOf(source)
  const existing = entries.get(key)
  if (existing) return existing
  const [state, setState] = createRoot(() => createSignal<LimitsState>({ info: undefined, loading: false }))
  let inFlight: Promise<void> | undefined
  const refresh = (): Promise<void> => {
    if (inFlight) return inFlight
    setState((current) => ({ ...current, loading: true }))
    const directory = source.location?.directory
    const request = source.server.client.experimental.usage
      .limits(directory ? { location: { directory } } : undefined, { signal: AbortSignal.timeout(15_000) })
      .then((response) => {
        setState({ info: response.data, loading: false, updatedAt: Date.now() })
      })
      .catch((error: unknown) => {
        setState((current) => ({
          ...current,
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        }))
      })
      .finally(() => {
        inFlight = undefined
      })
    inFlight = request
    return request
  }
  const entry: Entry = { state, refresh, requests: [], interval: 0 }
  entries.set(key, entry)
  return entry
}

function schedule(entry: Entry) {
  const interval = entry.requests.length ? Math.min(...entry.requests) : 0
  if (interval === entry.interval && entry.timer) return
  if (entry.timer) clearInterval(entry.timer)
  entry.timer = undefined
  entry.interval = interval
  if (interval) entry.timer = setInterval(() => void entry.refresh(), interval)
}

/** Holds the reading while the caller is mounted and polls at `interval`; returns the release. */
export function hold(entry: Entry, interval: number) {
  entry.requests.push(interval)
  schedule(entry)
  const updated = entry.state().updatedAt
  if (!updated || Date.now() - updated > Math.min(interval, 60_000)) void entry.refresh()
  let released = false
  return () => {
    if (released) return
    released = true
    entry.requests.splice(entry.requests.indexOf(interval), 1)
    schedule(entry)
  }
}

export function clearLimits() {
  for (const entry of entries.values()) if (entry.timer) clearInterval(entry.timer)
  entries.clear()
}
