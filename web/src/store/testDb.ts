/** A small Supabase for the tests of the stores: tables in memory, as far as the stores use them.
 *  Use: vi.mock("../lib/supabaseClient", async () => (await import("./testDb")).supabaseClientMock); */
type Row = Record<string, unknown>;
type Op = "select" | "insert" | "update" | "delete" | "upsert";

export const db = {
  tables: {} as Record<string, Row[]>,
  /** what the rpc functions answer */
  rpc: {} as Record<string, (args: Row) => unknown>,
  /** who is signed in */
  user: "anna",
  /** requests without an answer */
  down: (() => false) as (table: string, op: Op) => boolean,
  /** requests that did what they should, but the answer got lost */
  lost: (() => false) as (table: string, op: Op) => boolean,
  /** what the access rules let this person change or delete */
  may: (() => true) as (table: string, op: Op, row: Row) => boolean,
  /** every request that arrived */
  log: [] as string[],
  reset(tables: Record<string, Row[]>) {
    Object.assign(db, { tables, rpc: {}, user: "anna", down: () => false, lost: () => false, may: () => true, log: [] });
  },
};

/** Postgres' `jsonb @> jsonb`. */
const holds = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(b)) return Array.isArray(a) && b.every((y) => a.some((x) => holds(x, y)));
  if (typeof b === "object" && b !== null) return typeof a === "object" && a !== null && Object.entries(b).every(([k, v]) => holds((a as Row)[k], v));
  return a === b;
};

const NO_ANSWER = { data: null, error: { message: "Failed to fetch" } };

function query(table: string) {
  const tests: ((r: Row) => boolean)[] = [];
  let op: Op = "select", body: Row = {}, keys: string[] = [], returns = false, first = 0, max = 1000; // the server gives no more in one answer
  let count: number | null = null, counts = false;
  const sorts: ((a: Row, b: Row) => number)[] = [];

  const rows = (): Row[] | null => {
    db.log.push(`${op} ${table}`);
    if (db.down(table, op)) return null;
    const all = (db.tables[table] ??= []);
    if (op === "insert") {
      const row = { id: `new-${all.length}`, ...body };
      all.push(row);
      return db.lost(table, op) ? null : [row];
    }
    if (op === "upsert") { // "insert … on conflict (keys) do update"
      const old = all.find((r) => keys.every((k) => r[k] === body[k]));
      if (!db.may(table, op, old ?? body)) return null; // here the server says no
      const row = old ? Object.assign(old, body) : { id: `new-${all.length}`, ...body };
      if (!old) all.push(row);
      return db.lost(table, op) ? null : [row];
    }
    // a change that the access rules refuse is no error: the row is just not touched
    const hit = all.filter((r) => tests.every((t) => t(r)) && (op === "select" || db.may(table, op, r)));
    if (op === "update") for (const r of hit) Object.assign(r, body);
    if (op === "delete") db.tables[table] = all.filter((r) => !hit.includes(r));
    if (counts) count = hit.length;
    if (db.lost(table, op)) return null;
    hit.sort((a, b) => sorts.reduce((d, s) => d || s(a, b), 0));
    return hit.slice(first, first + max).map((r) => structuredClone(r));
  };
  const change = (o: Op, b: Row = {}) => { op = o; body = b; return q; };
  const one = async (needed: boolean) => {
    const r = rows();
    if (!r) return NO_ANSWER;
    return r.length > 1 || (needed && !r.length) ? { data: null, error: { message: `${r.length} rows` } } : { data: r[0] ?? null, error: null };
  };
  const q = {
    select: (_?: string, o?: { count: "exact" }) => { returns = true; counts = !!o; return q; },
    insert: (b: Row) => change("insert", b),
    update: (b: Row) => change("update", b),
    upsert: (b: Row, { onConflict }: { onConflict: string }) => { keys = onConflict.split(","); return change("upsert", b); },
    delete: () => change("delete"),
    eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q; },
    is: (k: string, v: null) => { tests.push((r) => (r[k] ?? null) === v); return q; },
    /** "a->b" goes into the jsonb of a row */
    not: (k: string, _: "is", v: null) => { tests.push((r) => (k.split("->").reduce<unknown>((o, key) => (o as Row | undefined)?.[key], r) ?? null) !== v); return q; },
    contains: (k: string, v: unknown) => { tests.push((r) => holds(r[k], v)); return q; },
    order: (k: string, o = { ascending: true }) => {
      sorts.push((a, b) => String(a[k]).localeCompare(String(b[k])) * (o.ascending ? 1 : -1));
      return q;
    },
    limit: (n: number) => { max = n; return q; },
    range: (from: number, to: number) => { first = from; max = Math.min(1000, to - from + 1); return q; },
    single: () => one(true),
    maybeSingle: () => one(false),
    then: (...a: Parameters<Promise<unknown>["then"]>) => {
      const r = rows();
      return Promise.resolve(r ? { data: returns ? r : null, count, error: null } : NO_ANSWER).then(...a);
    },
  };
  return q;
}

export const supabaseClientMock = {
  cloudEnabled: true,
  supabase: {
    // like the real client: every request from one table object starts with no filters
    from: (table: string) => ({
      select: (c?: string, o?: { count: "exact" }) => query(table).select(c, o), insert: (b: Row) => query(table).insert(b),
      update: (b: Row) => query(table).update(b), delete: () => query(table).delete(), upsert: (b: Row, o: { onConflict: string }) => query(table).upsert(b, o),
    }),
    rpc: async (name: string, args: Row) => (db.down(name, "select") ? NO_ANSWER : { data: db.rpc[name](args), error: null }),
    auth: { getSession: async () => ({ data: { session: { user: { id: db.user } } } }) },
  },
};
