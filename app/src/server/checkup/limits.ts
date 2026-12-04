/**
 * Persistence decision + in-memory fallback limiter for /api/checkup.
 *
 * When Supabase or CHECKUP_IP_SALT is missing (e.g. Vercel preview deployments),
 * the route still runs the check but does not save; DB-counted limits are then
 * unavailable, so a per-instance in-memory limit keeps the endpoint from being
 * used as an unthrottled fetcher.
 */

export interface PersistenceEnv {
  supabaseConfigured: boolean;
  serviceRoleKey: string;
  salt: string;
}

/** True when the request can be stored (and DB-counted limits/cache can be used). */
export function canPersist(e: PersistenceEnv): boolean {
  return e.supabaseConfigured && e.serviceRoleKey !== "" && e.salt !== "";
}

const MEMORY_WINDOW_MS = 3600_000;
const MEMORY_MAX_PER_KEY = 5;
const hits = new Map<string, number[]>();

// @MX:WARN: [AUTO] Module-level mutable state (per serverless instance only)
// @MX:REASON: Fallback only; real limits are DB-counted when persistence is available
export function memoryRateLimit(key: string, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < MEMORY_WINDOW_MS);
  if (recent.length >= MEMORY_MAX_PER_KEY) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) hits.clear(); // crude memory bound
  return true;
}
