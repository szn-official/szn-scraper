import { PrismaPg } from '@prisma/adapter-pg'
import pg from 'pg'
import { Prisma, PrismaClient } from './generated/prisma/client.js'

// ---------------------------------------------------------------------------
// Connection strategy
//
// On Cloudflare Workers a TCP socket belongs to the request that opened it:
// reusing it from a later request hangs. So on Workers we build one Prisma
// client (and one small pg pool) per request, keyed on the request's
// ExecutionContext that OpenNext exposes, and we make sure its connection is
// released when the request is done instead of lingering until the isolate
// dies (lingering sockets pile up as Supavisor clients and new connections
// start failing).
//
// If the Worker has a Hyperdrive binding (env.HYPERDRIVE), we connect through
// it: Hyperdrive keeps warm, pooled connections next to the database, so a
// request skips the TLS + auth handshake with Supabase. Without the binding we
// use DATABASE_URL (Supabase transaction pooler).
//
// Under Node (local dev, scripts, tests) we fall back to one global client.
//
// DO NOT share one PrismaClient across requests on Workers (tried in #183, 27
// Dec 2026, reverted the same day). It cut CPU a lot (a new client costs
// ~70-140 ms CPU and its first query ~70-110 ms more; a reused client's query
// 2-6 ms), but the client keeps promises across requests (engine start,
// findUnique batching in one tick, transactions). With our compatibility date
// a promise can only settle in the request that created it, so requests that
// touched another request's pending promise hung until the runtime cancelled
// them ("code had hung", "promise was created by a request that has since
// ended"; 10 cancelled + 21 exceptions in 3 minutes under load).
// ---------------------------------------------------------------------------

const CF_CONTEXT = Symbol.for('__cloudflare-context__')

type WaitUntil = (p: Promise<unknown>) => void
type CfContext = {
  env?: { HYPERDRIVE?: { connectionString?: string } }
  ctx?: { waitUntil?: WaitUntil }
}

function cfContext(): CfContext | undefined {
  return (globalThis as Record<symbol, CfContext | undefined>)[CF_CONTEXT]
}

function resolveConnection(): { connectionString: string; schema: string; viaHyperdrive: boolean } {
  const raw = process.env.DATABASE_URL
  // The schema is carried on DATABASE_URL (?schema=sznapp). The pg driver
  // ignores Prisma's ?schema= param, so it is passed to the adapter instead.
  let schema = process.env.DATABASE_SCHEMA ?? 'sznapp'
  if (raw) {
    try {
      schema = new URL(raw).searchParams.get('schema') ?? schema
    } catch {
      /* keep default */
    }
  }

  const hyperdrive = cfContext()?.env?.HYPERDRIVE?.connectionString
  if (hyperdrive) return { connectionString: hyperdrive, schema, viaHyperdrive: true }

  if (!raw) throw new Error('DATABASE_URL is not set')
  const url = new URL(raw)
  url.searchParams.delete('schema')
  url.searchParams.delete('pgbouncer')
  return { connectionString: url.toString(), schema, viaHyperdrive: false }
}

/** How long an idle pooled connection is kept before it is closed. */
const IDLE_CLOSE_MS = 1_500
/** Upper bound on how long we keep a finished request alive to close sockets. */
const MAX_LINGER_MS = 25_000

/**
 * Everything one request (or, under Node, the process) talks to the database
 * with: one small pg pool, shared by the plain-SQL runner (`sql`) and, only
 * when something touches `db`, a Prisma client on top of the same pool.
 *
 * Building a Prisma client is the expensive part on Workers (~70-140 ms CPU
 * plus ~70-110 ms for its first query). A request that only uses `sql` never
 * builds one, which is how the hot signed-in reads stay under the 10 ms CPU
 * limit of Workers Free.
 */
type DbState = { pool: pg.Pool; schema: string; prisma?: PrismaClient }

function createState(waitUntil?: WaitUntil): DbState {
  const { connectionString, schema, viaHyperdrive } = resolveConnection()
  const pool = new pg.Pool({
    connectionString,
    // Hyperdrive connections are cheap (local to the colo), so allow a few in
    // parallel for Promise.all. Straight to Supabase every connection costs a
    // TLS + auth handshake and a Supavisor client slot, so keep it to one.
    max: viaHyperdrive ? 5 : 1,
    // Fail fast instead of hanging until the Worker is killed.
    connectionTimeoutMillis: 10_000,
    query_timeout: 25_000,
    // Close idle connections quickly so they don't outlive the request.
    idleTimeoutMillis: waitUntil ? IDLE_CLOSE_MS : 30_000,
  })
  // A broken idle connection must not crash the isolate. "This socket has been
  // closed" is the runtime closing an idle socket as its request winds down
  // (~270 log lines an hour, all harmless): not worth an error line each.
  pool.on('error', (err) => {
    if (!/socket has been closed/i.test(err.message)) console.error('[db] idle client error:', err.message)
  })

  if (waitUntil) {
    // Keep the request alive (after the response is sent) just long enough for
    // the pool's idle timer to close each connection it opened.
    pool.on('connect', () => {
      waitUntil(
        new Promise<void>((resolve) => {
          const done = () => {
            clearTimeout(timer)
            pool.off('remove', onRemove)
            resolve()
          }
          const onRemove = () => {
            if (pool.totalCount === 0) done()
          }
          const timer = setTimeout(done, MAX_LINGER_MS)
          pool.on('remove', onRemove)
        }),
      )
    })
  }
  return { pool, schema }
}

function createPrisma(state: DbState) {
  const adapter = new PrismaPg(state.pool, { schema: state.schema })
  return new PrismaClient({
    adapter,
    log: process.env.ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  })
}

declare global {
  var __dbState__: DbState | undefined
}

const perRequest = new WeakMap<object, DbState>()

function getState(): DbState {
  const cf = cfContext()
  const key = cf?.ctx
  if (key) {
    let state = perRequest.get(key)
    if (!state) {
      const waitUntil = cf?.ctx?.waitUntil?.bind(cf.ctx)
      state = createState(waitUntil)
      perRequest.set(key, state)
    }
    return state
  }
  if (!globalThis.__dbState__) globalThis.__dbState__ = createState()
  return globalThis.__dbState__
}

function getClient(): PrismaClient {
  const state = getState()
  if (!state.prisma) state.prisma = createPrisma(state)
  return state.prisma
}

// Lazy proxy: resolves the right client on every access.
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getClient()
    const value = Reflect.get(client, prop, client)
    return typeof value === 'function' ? value.bind(client) : value
  },
})

// ---------------------------------------------------------------------------
// Plain SQL (no Prisma)
//
// `sql(text, values)` runs one statement on this request's pool and returns
// the rows. Tables must be schema-qualified (sznapp."user"). Column values are
// parsed the way Prisma hands them back, so code can move between the two:
// - timestamp (no zone) is UTC, like Prisma assumes, regardless of the
//   process time zone; date is midnight UTC;
// - int8 (count(*)) becomes a number (counts here are small);
// - json/jsonb, arrays, booleans and timestamptz use pg's defaults.
// ---------------------------------------------------------------------------

export type SqlValues = readonly unknown[]
export type SqlQuery = <T = Record<string, unknown>>(text: string, values?: SqlValues) => Promise<T[]>
/** Anything with pg's pool.query(config) (a pg.Pool, a pg.Client). */
export type SqlQueryable = { query: (config: pg.QueryConfig) => Promise<{ rows: unknown[] }> }

const TIMESTAMP_OID = 1114
const DATE_OID = 1082
const INT8_OID = 20

function parseUtcTimestamp(v: string): Date | string {
  // "2026-12-27 10:00:00.123456" -> Date (UTC). Leave infinity etc. as text.
  if (!/^\d{4}-\d{2}-\d{2}/.test(v)) return v
  return new Date(`${v.replace(' ', 'T')}Z`)
}

function parseUtcDate(v: string): Date | string {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : v
}

/** pg type parsers matching Prisma's representation (see above). */
export const sqlTypes = {
  getTypeParser(oid: number, format?: string) {
    if (format !== 'binary') {
      if (oid === TIMESTAMP_OID) return parseUtcTimestamp
      if (oid === DATE_OID) return parseUtcDate
      if (oid === INT8_OID) return (v: string) => Number(v)
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (pg.types.getTypeParser as any)(oid, format)
  },
}

/** A SQL runner on the given pool or client (tests pass their own). */
export function createSqlQuery(getQueryable: () => SqlQueryable): SqlQuery {
  return async <T>(text: string, values: SqlValues = []) => {
    const res = await getQueryable().query({ text, values: values as unknown[], types: sqlTypes } as pg.QueryConfig)
    return res.rows as T[]
  }
}

/** Plain SQL on this request's pool. Never builds a Prisma client. */
export const sql: SqlQuery = createSqlQuery(() => getState().pool)

/** Code that only needs `$queryRaw` (single-statement reads). */
export type RawDb = Pick<PrismaClient, '$queryRaw'>

/**
 * `$queryRaw` (tagged template, Prisma.sql fragments allowed) on plain node-pg,
 * for code written against Prisma's raw queries. Rows come back like Prisma's
 * (Dates, parsed jsonb) except int8, which is a number instead of a bigint.
 */
export function sqlRaw(run: SqlQuery = sql): RawDb {
  const $queryRaw = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const q = Prisma.sql(strings, ...values)
    return run(q.text, q.values)
  }
  return { $queryRaw } as unknown as RawDb
}

export async function connectDb() {
  await db.$connect()
  console.log('✅ Database connected successfully')
}

export async function disconnectDb() {
  await db.$disconnect()
}

export async function checkDbHealth() {
  try {
    await db.$queryRaw`SELECT 1`
    return { status: 'healthy', timestamp: new Date().toISOString() }
  } catch (error) {
    return {
      status: 'unhealthy',
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString(),
    }
  }
}
