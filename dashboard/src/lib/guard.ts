// Spend guard for routes that reach a billable key (Anthropic, Bedrock, the
// voice Lambda): same-origin, body cap and hourly limits.

const HOUR_MS = 3_600_000

// Used when Upstash is unconfigured or unreachable. Per serverless instance,
// so weaker than the shared counter but never open-ended.
const memory = new Map<string, number>()

async function count(key: string): Promise<number> {
  if (process.env.UPSTASH_REDIS_REST_URL) {
    try {
      const { redis } = await import('@/lib/redis')
      const n = await redis.incr(key)
      if (n === 1) await redis.expire(key, 3600)
      return n
    } catch {
      // fall through to the in-memory counter
    }
  }
  if (memory.size > 5000) memory.clear()
  const n = (memory.get(key) ?? 0) + 1
  memory.set(key, n)
  return n
}

function json(status: number, error: string): Response {
  return Response.json({ error }, { status })
}

/** A browser sends Origin on every POST; it must name this host. */
function sameOrigin(headers: Headers): boolean {
  const origin = headers.get('origin')
  const host = headers.get('x-forwarded-host') ?? headers.get('host')
  if (!origin || !host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/** Per-IP, then global, hourly limit. Returns a 429 response or null. */
export async function rateLimit(
  headers: Headers,
  scope: string,
  perIp: number,
  global: number
): Promise<Response | null> {
  // Only trust the header the current platform overwrites.
  const ip =
    (process.env.FLY_APP_NAME
      ? headers.get('fly-client-ip')
      : headers.get('x-real-ip')) ??
    headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ??
    'unknown'
  const window = Math.floor(Date.now() / HOUR_MS)
  const prefix = `wave:rl:${scope}:${window}`
  if ((await count(`${prefix}:${ip}`)) > perIp) return json(429, 'Too many requests')
  if ((await count(`${prefix}:global`)) > global) return json(429, 'Too many requests')
  return null
}

/**
 * Guard a paid POST. Returns the parsed body, or the response to send instead.
 */
export async function guardPost(
  request: Request,
  opts: { scope: string; maxBytes: number; perIp: number; global: number }
): Promise<{ body: Record<string, unknown> } | { response: Response }> {
  if (!sameOrigin(request.headers)) return { response: json(403, 'Forbidden') }
  const raw = await request.text()
  if (Buffer.byteLength(raw) > opts.maxBytes) {
    return { response: json(413, 'Request too large') }
  }
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return { response: json(400, 'Invalid request body') }
  }
  if (!body || typeof body !== 'object') {
    return { response: json(400, 'Invalid request body') }
  }
  const limited = await rateLimit(request.headers, opts.scope, opts.perIp, opts.global)
  if (limited) return { response: limited }
  return { body: body as Record<string, unknown> }
}

/** Run a paid probe at most once per `ttlMs` per instance. */
export function cached<T>(ttlMs: number, run: () => Promise<T>): () => Promise<T> {
  let entry: { at: number; value: Promise<T> } | null = null
  return () => {
    if (!entry || Date.now() - entry.at > ttlMs) {
      const value = run()
      entry = { at: Date.now(), value }
      value.catch(() => {
        entry = null
      })
    }
    return entry.value
  }
}
