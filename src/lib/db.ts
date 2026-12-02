import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * Neon suspends idle compute; waking it can take longer than Prisma's default
 * 5s connect timeout, so the first query after a pause failed with P1001.
 * Neon recommends `connect_timeout=15` for Prisma — add it unless the URL
 * already sets one.
 */
function datasourceUrl(): string | undefined {
  const url = process.env.DATABASE_URL
  if (!url || !url.startsWith('postgres')) return url
  if (/[?&]connect_timeout=/.test(url)) return url
  return `${url}${url.includes('?') ? '&' : '?'}connect_timeout=15`
}

/** Queries slower than this are logged, so a slow page points at the query behind it. */
const SLOW_QUERY_MS = Number(process.env.DB_SLOW_QUERY_MS ?? 2000)

function createClient(): PrismaClient {
  const client = new PrismaClient({
    datasourceUrl: datasourceUrl(),
    log: [{ emit: 'event', level: 'query' }, 'warn', 'error'],
  })
  client.$on('query' as never, (e: { duration: number; query: string }) => {
    if (e.duration >= SLOW_QUERY_MS) console.warn(`[slow query] ${e.duration}ms — ${e.query.replace(/\s+/g, ' ').slice(0, 160)}`)
  })
  return client
}

export const db = globalForPrisma.prisma ?? createClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
