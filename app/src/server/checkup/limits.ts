/**
 * Persistence decision + in-memory fallback limiter for /api/checkup.
 *
 * When Supabase or CHECKUP_IP_SALT is missing (e.g. Vercel preview deployments),
 * the route still runs the check but does not save; DB-counted limits are then
 * unavailable, so a per-instance in-memory limit keeps the endpoint from being
 * used as an unthrottled fetcher.
 */

import net from "node:net";

/**
 * Rate-limit bucket for a client IP: IPv4 → full address, IPv6 → its /64 prefix
 * (one subscriber usually owns a whole /64, so per-address limits are trivial to dodge).
 */
export function ipBucket(ip: string): string {
  const v = ip.trim().toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (mapped) return mapped[1]!;
  if (net.isIP(v) !== 6) return v;
  const [head = "", tail] = v.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups =
    tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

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
