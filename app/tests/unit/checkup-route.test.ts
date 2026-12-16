/**
 * /api/checkup rate limits + cache, and /api/cron/checkup-purge auth,
 * exercised against an in-memory fake of the Supabase query builder.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => {
  const state = { rows: [] as Record<string, unknown>[], seq: 0 };
  const BASE = Date.parse("2026-12-04T03:00:00Z");

  class Query {
    private op: "select" | "insert" | "update" | "delete" = "select";
    private filters: Array<(r: Record<string, unknown>) => boolean> = [];
    private payload: Record<string, unknown> = {};
    private countMode = false;
    private head = false;
    private one = false;
    private desc = false;
    private orderCol: string | null = null;
    private lim: number | null = null;

    select(_cols?: string, opts?: { count?: string; head?: boolean }) {
      if (opts?.count) this.countMode = true;
      if (opts?.head) this.head = true;
      return this;
    }
    insert(p: Record<string, unknown>) {
      this.op = "insert";
      this.payload = p;
      return this;
    }
    update(p: Record<string, unknown>) {
      this.op = "update";
      this.payload = p;
      return this;
    }
    delete(opts?: { count?: string }) {
      this.op = "delete";
      if (opts?.count) this.countMode = true;
      return this;
    }
    eq(c: string, v: unknown) {
      this.filters.push((r) => r[c] === v);
      return this;
    }
    gt(c: string, v: string) {
      this.filters.push((r) => String(r[c]) > v);
      return this;
    }
    gte(c: string, v: string) {
      this.filters.push((r) => String(r[c]) >= v);
      return this;
    }
    lte(c: string, v: string) {
      this.filters.push((r) => String(r[c]) <= v);
      return this;
    }
    not(c: string, _op: string, _v: null) {
      this.filters.push((r) => r[c] !== null && r[c] !== undefined);
      return this;
    }
    or(_expr: string) {
      return this;
    }
    order(c: string, o: { ascending: boolean }) {
      this.orderCol = c;
      this.desc = !o.ascending;
      return this;
    }
    limit(n: number) {
      this.lim = n;
      return this;
    }
    single() {
      this.one = true;
      return this;
    }
    then<T>(res: (v: unknown) => T, rej?: (e: unknown) => T) {
      return this.exec().then(res, rej);
    }
    private async exec() {
      await new Promise((r) => setTimeout(r, 0)); // let concurrent requests interleave
      const match = (r: Record<string, unknown>) => this.filters.every((f) => f(r));
      if (this.op === "insert") {
        const row = {
          id: `row-${++state.seq}`,
          created_at: new Date(BASE + state.seq).toISOString(),
          result: null,
          fetched: false,
          status: "new",
          ...this.payload,
        };
        state.rows.push(row);
        return { data: this.one ? row : [row], error: null };
      }
      if (this.op === "update") {
        state.rows.filter(match).forEach((r) => Object.assign(r, this.payload));
        return { data: null, error: null };
      }
      if (this.op === "delete") {
        const gone = state.rows.filter(match);
        state.rows = state.rows.filter((r) => !match(r));
        return { data: null, error: null, count: gone.length };
      }
      let out = state.rows.filter(match);
      if (this.orderCol) {
        const c = this.orderCol;
        out = [...out].sort((a, b) => (String(a[c]) < String(b[c]) ? -1 : 1) * (this.desc ? -1 : 1));
      }
      if (this.lim !== null) out = out.slice(0, this.lim);
      return { data: this.head ? null : out, error: null, count: this.countMode ? out.length : null };
    }
  }

  const blocked = (url: string) => ({
    kind: "blocked",
    version: 1,
    checkedAt: new Date(BASE).toISOString(),
    url,
    host: new URL(url).hostname,
    status: 403,
  });

  return {
    state,
    BASE,
    blocked,
    db: { from: () => new Query() },
  };
});

vi.mock("@/lib/env", () => ({
  env: { supabase: { isConfigured: true, serviceRoleKey: "service-role-key", url: "", anonKey: "" } },
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => h.db }));
vi.mock("@/server/checkup/run", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/server/checkup/run")>();
  return { ...orig, runCheckup: vi.fn(async (url: string) => h.blocked(url)) };
});

const { POST } = await import("@/app/api/checkup/route");
const { GET: purge } = await import("@/app/api/cron/checkup-purge/route");
const { runCheckup } = await import("@/server/checkup/run");

function post(url: string, ip: string) {
  return POST(
    new NextRequest("http://localhost/api/checkup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": ip },
      body: JSON.stringify({ url, email: "owner" + "@" + "example.co.kr", consent: true }),
    }),
  );
}

/** Seed a finished row (created 1 minute "before" the fake clock). */
function seed(p: Partial<Row>) {
  h.state.rows.push({
    id: `seed-${h.state.rows.length}`,
    created_at: new Date(h.BASE - 60_000).toISOString(),
    ip_hash: "someone-else",
    result: null,
    fetched: true,
    status: "new",
    ...p,
  });
}

beforeEach(() => {
  h.state.rows = [];
  h.state.seq = 0;
  vi.stubEnv("CHECKUP_IP_SALT", "test-salt");
  vi.mocked(runCheckup).mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/checkup rate limits", () => {
  it("concurrent requests from one IP cannot all pass (insert-then-count)", async () => {
    const res = await Promise.all(
      Array.from({ length: 8 }, (_, i) => post(`site${i}.example.com`, "203.0.113.7")),
    );
    const codes = res.map((r) => r.status);
    expect(codes.filter((c) => c === 200)).toHaveLength(5);
    expect(codes.filter((c) => c === 429)).toHaveLength(3);
    expect(h.state.rows).toHaveLength(5); // rejected requests removed their own rows
    const body = (await res.find((r) => r.status === 200)!.json()) as { saved: boolean };
    expect(body.saved).toBe(true);
  });

  it("IPv6 clients are bucketed by /64", async () => {
    const codes: number[] = [];
    for (let i = 1; i <= 6; i++) codes.push((await post(`v6-${i}.example.com`, `2001:db8:1:2::${i}`)).status);
    expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
    expect((await post("v6-other.example.com", "2001:db8:1:3::1")).status).toBe(200);
  });

  it("per-host limit counts fresh runs only; a cache hit is still served", async () => {
    for (let i = 0; i < 10; i++) {
      seed({ host: "busy.example.com", cache_key: `busy.example.com/p${i}`, fetched: true, result: null });
    }
    seed({
      host: "busy.example.com",
      cache_key: "busy.example.com/",
      fetched: false,
      result: h.blocked("https://busy.example.com/"),
    });

    const hit = await post("https://www.busy.example.com/", "198.51.100.1");
    expect(hit.status).toBe(200);
    expect(runCheckup).not.toHaveBeenCalled();
    const ownHit = h.state.rows.find((r) => String(r.id).startsWith("row-"))!;
    expect(ownHit.fetched).toBe(false);

    // different path → no shared result → fresh run → host limit (10 fetched) applies
    const fresh = await post("https://busy.example.com/about", "198.51.100.2");
    expect(fresh.status).toBe(429);
    expect(runCheckup).not.toHaveBeenCalled();
    expect(h.state.rows.filter((r) => String(r.id).startsWith("row-"))).toHaveLength(1);
  });

  it("different paths of one host do not share a cached result", async () => {
    seed({ host: "shop.example.com", cache_key: "shop.example.com/", fetched: true, result: h.blocked("https://shop.example.com/") });
    expect((await post("shop.example.com/menu", "198.51.100.3")).status).toBe(200);
    expect(runCheckup).toHaveBeenCalledTimes(1);
    expect((await post("shop.example.com/?utm=x", "198.51.100.4")).status).toBe(200);
    expect(runCheckup).toHaveBeenCalledTimes(1); // query ignored → cache hit on "/"
  });

  it("global 24h limit counts only fresh runs", async () => {
    for (let i = 0; i < 300; i++) seed({ host: `h${i}.example.com`, cache_key: `h${i}.example.com/`, fetched: true });
    expect((await post("new-site.example.com", "198.51.100.5")).status).toBe(429);
    for (const r of h.state.rows) r.fetched = false;
    expect((await post("new-site.example.com", "198.51.100.5")).status).toBe(200);
  });

  it("degrades to saved:false without the salt and skips the DB", async () => {
    vi.stubEnv("CHECKUP_IP_SALT", "");
    const res = await post("preview.example.com", "198.51.100.9");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { saved: boolean }).saved).toBe(false);
    expect(h.state.rows).toHaveLength(0);
  });
});

describe("GET /api/cron/checkup-purge auth", () => {
  const call = (token?: string) =>
    purge(
      new NextRequest("http://localhost/api/cron/checkup-purge", {
        headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
      }),
    );

  it("rejects the service-role key and missing/empty secrets", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret");
    expect((await call("service-role-key")).status).toBe(401);
    expect((await call()).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("")).status).toBe(401);
  });

  it("accepts the CRON_SECRET bearer", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret");
    expect((await call("cron-secret")).status).toBe(200);
  });
});
