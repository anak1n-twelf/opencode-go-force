import type { OpenCodeClient, SessionStatsInfo } from "@opencode/client/promise"
import type { Bucket } from "./report-model"

/**
 * Finished buckets never change, so each is read once per app run. The open one (ending now) is always re-read.
 * The cache is kept per server client and keyed by time zone, so another server's or zone's numbers never show.
 */
let caches = new WeakMap<OpenCodeClient, Map<string, SessionStatsInfo>>()
const SETTLED = 10 * 60_000

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

const cacheFor = (client: OpenCodeClient) => {
  let cache = caches.get(client)
  if (!cache) {
    cache = new Map()
    caches.set(client, cache)
  }
  return cache
}

export function rangeStats(client: OpenCodeClient, from: number, to: number, signal: AbortSignal) {
  return client.experimental.session.stats({ from, to, timezone: zone(), tools: "detail" }, { signal })
}

/**
 * Stats for each bucket, six requests at a time. OpenCode reports per-model tokens only for a whole range, so a
 * per-day (or per-hour) chart asks once per bucket; the cache keeps a 90-day view to one request per new day.
 */
export async function bucketStats(
  client: OpenCodeClient,
  list: readonly Bucket[],
  signal: AbortSignal,
): Promise<(SessionStatsInfo | undefined)[]> {
  const results = new Array<SessionStatsInfo | undefined>(list.length)
  const cache = cacheFor(client)
  const timezone = zone()
  let next = 0
  const now = Date.now()
  const worker = async () => {
    while (!signal.aborted) {
      const index = next++
      if (index >= list.length) return
      const bucket = list[index]!
      const key = `${timezone}:${bucket.from}:${bucket.to}`
      const cached = cache.get(key)
      if (cached) {
        results[index] = cached
        continue
      }
      try {
        const value = await client.experimental.session.stats(
          { from: bucket.from, to: bucket.to, timezone, tools: "none" },
          { signal },
        )
        results[index] = value
        if (bucket.to < now - SETTLED) cache.set(key, value)
      } catch {
        results[index] = undefined
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, list.length) }, worker))
  return results
}

export function clearHistory() {
  caches = new WeakMap()
}
