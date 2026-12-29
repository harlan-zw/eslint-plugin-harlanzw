import { run } from './_test'
import rule, { RULE_NAME } from './d1-bounded-in-array'

const imports = `import { inArray, notInArray, sql } from 'drizzle-orm'\n`
const unbounded = [{ messageId: 'unbounded' }]

run({
  name: RULE_NAME,
  rule,
  valid: [
    `${imports}inArray(sites.status, ['open', 'closed'])`,
    `${imports}const OPEN = ['open'] as const\ninArray(sites.status, OPEN)`,
    `${imports}inArray(sites.id, db.select({ id: teams.id }).from(teams))`,
    `${imports}const ids = db.selectDistinct({ id: teams.id }).from(teams)\ninArray(sites.id, ids)`,
    `${imports}for (const ids of chunkD1Items(all)) { inArray(sites.id, ids) }`,
    `${imports}for (const rows of chunkD1Items(all)) { inArray(sites.id, rows.map(row => row.id)) }`,
    `${imports}const chunks = [...chunkD1Items(all)]\nchunks.map(ids => inArray(sites.id, ids))`,
    `${imports}Array.from(chunkD1Items(all), ids => inArray(sites.id, ids))`,
    { code: `${imports}for (const ids of chunkItems(all)) { inArray(sites.id, ids) }`, options: [{ chunkers: ['chunkItems'] }] },
    `import { inArray } from './own'\ninArray(sites.id, ids)`,

    // One bound parameter holds the whole list.
    `${imports}inArray(sites.id, sql\`(SELECT value FROM json_each(\${JSON.stringify(ids)}))\`)`,
    // A read is a promise, so a call that takes the database and is not awaited builds a subquery.
    `${imports}inArray(users.id, hostedUserIds(db))`,
    `${imports}inArray(users.id, activeTeamIds(ctx.db, cutoff(now)))`,

    // These methods never make a list longer.
    `${imports}for (const ids of chunkD1Items(all)) { inArray(sites.id, ids.filter(id => id.startsWith('s'))) }`,
    `${imports}for (const ids of chunkD1Items(all)) { const urls = ids.filter(isUrl)\ninArray(sites.id, urls.toSorted()) }`,
    `${imports}for (const rows of chunkD1Items(all)) { inArray(sites.id, [...new Set(rows.map(row => row.id))]) }`,

    // A fixed set, in the forms that a `Set` or a table of definitions needs.
    `${imports}const STOPPED = new Set(['failed', 'paused'])\ninArray(sites.state, [...STOPPED])`,
    `${imports}const STATES = { open: 1, closed: 2 } as const\ninArray(sites.state, Object.keys(STATES) as State[])`,
    `import { STOPPED_STATES } from './states'\n${imports}inArray(sites.state, [...STOPPED_STATES])`,
    `import { AUDIT_STATES } from './states'\n${imports}inArray(sites.state, AUDIT_STATES.active)`,
    // Nitro auto-imports a server constant, so no import shows.
    `${imports}inArray(sites.state, STOPPED_STATES.filter(state => state !== 'paused'))`,
    `${imports}inArray(sites.state, open ? ['open'] : ['closed', 'paused'])`,
    `${imports}function phasesBefore(phase: string) { if (phase === 'done') return ['new', 'running']\nreturn ['new'] }\ninArray(jobs.phase, phasesBefore(phase))`,

    // A width that the code states.
    `${imports}for (let i = 0; i < ids.length; i += 90) { inArray(sites.id, ids.slice(i, i + 90)) }`,
    `${imports}const PAGE = 50\nfor (let i = 0; i < ids.length; i += PAGE) { const page = ids.slice(i, i + PAGE)\ninArray(sites.id, page) }`,
    `${imports}inArray(sites.id, ids.slice(0, 25))`,
    `${imports}while (queue.length) { const next = queue.splice(0, 50)\ninArray(sites.id, next) }`,
    `${imports}const due = await db.select({ id: sites.id }).from(sites).orderBy(sites.id).limit(50).all()\ninArray(jobs.siteId, due.map(row => row.id))`,

    // Every caller in the file passes a chunk, and nobody else can call it.
    `${imports}function load(db: Db, ids: string[]) { return db.select().from(sites).where(inArray(sites.id, ids)) }\nfor (const ids of chunkD1Items(all)) await load(db, ids)`,
    `${imports}const load = (ids: string[]) => inArray(sites.id, ids)\nchunkD1Items(all).map(load)\nchunkD1Items(others).map(ids => load(ids))`,
    // A helper runs the callback once per chunk.
    `${imports}await mapWithConcurrency(chunkD1Items(all), 4, async ids => inArray(sites.id, ids))`,
    `${imports}const batches = narrow ? chunkD1Items(all, wide) : chunkD1Items(all)\nbatches.map(ids => inArray(sites.id, ids))`,
    `${imports}for (const [index, ids] of chunkD1Items(all).entries()) { inArray(sites.id, ids) }`,

    // A helper of this file that hands each chunk to its callback, or that returns the chunks.
    `${imports}async function inChunks(ids: string[], build: (chunk: string[]) => Promise<Row[]>) { for (const chunk of chunkD1Items(ids)) await build(chunk) }\nawait inChunks(all, chunk => db.select().from(sites).where(inArray(sites.id, chunk)))`,
    `${imports}const inChunks = (ids: string[], build: Build) => Promise.all(chunkD1Items(ids).map(build))\nawait inChunks(all, chunk => inArray(sites.id, chunk))`,
    `${imports}function split(ids: string[]) { return [...chunkD1Items(ids, plan)] }\nfor (const ids of split(all)) inArray(sites.id, ids)`,
    // A loop that builds the chunks by hand.
    `${imports}const SIZE = 50\nfunction split(ids: string[]) { const chunks: string[][] = []\nfor (let i = 0; i < ids.length; i += SIZE) chunks.push(ids.slice(i, i + SIZE))\nreturn chunks }\nfor (const ids of split(all)) inArray(sites.id, ids)`,
    // The option also names a helper that takes a callback.
    { code: `${imports}selectByIds(all, ids => inArray(sites.id, ids))`, options: [{ chunkers: ['selectByIds'] }] },
    // Only some callers narrow the read.
    `${imports}function filter(ids?: readonly string[]) { return ids ? inArray(sites.id, [...ids]) : undefined }\nfilter()\nfilter(undefined)\nfor (const ids of chunkD1Items(all)) filter(ids)`,
    `${imports}const page = await db.select().from(sites).limit(50)\nconst keys = new Map(page.map(row => [row.id, row.key]))\ninArray(sends.key, [...keys.values()])`,

    // Raw SQL with a fixed list or a chunk.
    `${imports}const STATES = ['open'] as const\nsql\`state IN (\${sql.join(STATES.map(state => sql\`\${state}\`), sql\`, \`)})\``,
    `${imports}for (const ids of chunkD1Items(all)) { sql\`id IN (\${sql.join(ids.map(id => sql\`\${id}\`), sql\`, \`)})\` }`,
    `${imports}for (const ids of chunkD1Items(all)) { const marks = ids.map(() => '?').join(', ')\ndb.prepare(\`SELECT 1 FROM sites WHERE id IN (\${marks})\`).bind(...ids) }`,
    // The number of conditions is the number of filters, not the number of rows.
    `${imports}sql\`\${sql.join(conditions, sql\` AND \`)}\``,
    `${imports}sql\`id IN \${db.select({ id: sites.id }).from(sites)}\``,
    `${imports}sql\`id IN (\${scope})\``,
    // One row of a `VALUES` list, not a list of rows.
    `${imports}const tuples = rows.map(values => sql\`(\${sql.join(values.map(value => sql\`\${value}\`), sql\`, \`)})\`)`,
    `rows.map(() => 'why?')`,
    // One placeholder per column of one row.
    `db.prepare(\`INSERT INTO sites (\${columns.join()}) VALUES (\${columns.map(() => '?').join(', ')})\`)`,
  ],
  invalid: [
    { code: `${imports}function f(ids: string[]) { return inArray(sites.id, ids) }`, errors: unbounded },
    { code: `${imports}notInArray(sites.id, rows.map(row => row.id))`, errors: unbounded },
    { code: `${imports}inArray(sites.id, [first, ...rest])`, errors: unbounded },
    { code: `import { inArray as within } from 'drizzle-orm'\nwithin(sites.id, ids)`, errors: unbounded },
    // `let` can be reassigned after the literal.
    { code: `${imports}let ids = ['a']\ninArray(sites.id, ids)`, errors: unbounded },
    // A `const` array still grows.
    { code: `${imports}const ids: string[] = []\nfor (const row of rows) ids.push(row.id)\ninArray(sites.id, ids)`, errors: unbounded },
    { code: `${imports}const ids = []\nids[ids.length] = row.id\ninArray(sites.id, ids)`, errors: unbounded },
    // So does a `Set`.
    { code: `${imports}const seen = new Set(['a'])\nfor (const row of rows) seen.add(row.id)\ninArray(sites.id, [...seen])`, errors: unbounded },
    { code: `${imports}const seen = new Set<string>()\ncollect(seen)\ninArray(sites.id, [...seen])`, errors: unbounded },
    { code: `${imports}inArray(sites.id, [...new Set(ids)])`, errors: unbounded },
    // The inner name is not the chunk.
    { code: `${imports}for (const ids of chunkD1Items(all)) { load(ids => inArray(sites.id, ids)) }`, errors: unbounded },
    // The index callback parameter is not the chunk.
    { code: `${imports}[...chunkD1Items(all)].map((_, ids) => inArray(sites.id, ids))`, errors: unbounded },

    { code: `${imports}inArray(sites.id, ids.filter(Boolean))`, errors: unbounded },
    // `flatMap` can return more items than it reads.
    { code: `${imports}for (const rows of chunkD1Items(all)) { inArray(pages.url, rows.flatMap(row => row.urls)) }`, errors: unbounded },
    // The read finished, so this is a list of rows.
    { code: `${imports}inArray(users.id, await hostedUserIds(db))`, errors: unbounded },
    { code: `${imports}const ids = await hostedUserIds(db)\ninArray(users.id, ids)`, errors: unbounded },
    // Too wide, or a width that the code does not state.
    { code: `${imports}inArray(sites.id, ids.slice(0, 500))`, errors: unbounded },
    { code: `${imports}inArray(sites.id, ids.slice(1))`, errors: unbounded },
    { code: `${imports}inArray(sites.id, ids.slice(start, end))`, errors: unbounded },
    { code: `${imports}const due = await db.select().from(sites).limit(200)\ninArray(jobs.siteId, due.map(row => row.id))`, errors: unbounded },
    // Another file can call it with any list.
    { code: `${imports}export function load(ids: string[]) { return inArray(sites.id, ids) }\nfor (const ids of chunkD1Items(all)) load(ids)`, errors: unbounded },
    { code: `${imports}function load(ids: string[]) { return inArray(sites.id, ids) }\nfor (const ids of chunkD1Items(all)) load(ids)\nexport { load }`, errors: unbounded },
    // One caller passes the whole list.
    { code: `${imports}function load(ids: string[]) { return inArray(sites.id, ids) }\nfor (const ids of chunkD1Items(all)) load(ids)\nload(all)`, errors: unbounded },
    { code: `${imports}function idsOf(rows: Row[]) { return rows.map(row => row.id) }\ninArray(sites.id, idsOf(rows))`, errors: unbounded },

    // One push that is not a chunk, or a size that the code does not state.
    { code: `${imports}const chunks = []\nfor (let i = 0; i < all.length; i += 50) chunks.push(all.slice(i, i + 50))\nchunks.push(others)\nfor (const ids of chunks) inArray(sites.id, ids)`, errors: unbounded },
    { code: `${imports}function split(ids, size) { const chunks = []\nfor (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size))\nreturn chunks }\nfor (const ids of split(all, 50)) inArray(sites.id, ids)`, errors: unbounded },
    { code: `${imports}const chunks = []\nfor (const ids of chunks) inArray(sites.id, ids)`, errors: unbounded },
    // Later code can make a chunk longer.
    { code: `${imports}for (const ids of chunkD1Items(all)) { ids.push(...extra)\ninArray(sites.id, ids) }`, errors: unbounded },
    { code: `${imports}chunkD1Items(all).map((ids) => { ids = ids.concat(extra)\nreturn inArray(sites.id, ids) })`, errors: unbounded },
    // The helper passes the whole list too.
    { code: `${imports}function inChunks(ids: string[], build: Build) { if (ids.length < 200) return build(ids)\nfor (const chunk of chunkD1Items(ids)) build(chunk) }\ninChunks(all, chunk => inArray(sites.id, chunk))`, errors: unbounded },
    { code: `${imports}selectByIds(all, ids => inArray(sites.id, ids))`, errors: unbounded },
    { code: `${imports}const keys = new Map(rows.map(row => [row.id, row.key]))\ninArray(sends.key, [...keys.values()])`, errors: unbounded },
    { code: `${imports}const keys = new Map(pairs.slice(0, 5))\nkeys.set(key, value)\ninArray(sends.key, [...keys.values()])`, errors: unbounded },

    // Raw SQL binds one parameter per item too.
    { code: `${imports}sql\`site_id IN (\${sql.join(siteIds.map(id => sql\`\${id}\`), sql\`, \`)})\``, errors: unbounded },
    { code: `${imports}sql\`site_id NOT IN (\${sql.join([...siteIds].map(id => sql\`\${id}\`), sql.raw(', '))})\``, errors: unbounded },
    { code: `${imports}const list = sql.join(siteIds.map(id => sql\`\${id}\`), sql\`, \`)\nsql\`SELECT 1 FROM jobs WHERE site_id in (\${list})\``, errors: unbounded },
    { code: `${imports}const marks = siteIds.map(id => sql\`\${id}\`)\nsql\`site_id IN (\${sql.join(marks, sql\`, \`)})\``, errors: unbounded },
    // A helper hides the list, not the parameters.
    { code: `${imports}export function sqlList(values: string[]) { return sql.join(values.map(value => sql\`\${value}\`), sql\`, \`) }`, errors: unbounded },
    { code: `${imports}export const idList = (ids: string[]) => sql\`(\${sql.join(ids.map(id => sql\`\${id}\`), sql\`, \`)})\``, errors: unbounded },
    // Drizzle expands an array in a template to one parameter per item.
    { code: `${imports}function f(ids: string[]) { return sql\`site_id IN \${ids}\` }`, errors: unbounded },
    { code: `${imports}sql\`site_id IN \${rows.map(row => row.id)}\``, errors: unbounded },
    { code: `import { sql as query } from 'drizzle-orm'\nquery\`site_id IN (\${query.join(ids.map(id => query\`\${id}\`), query\`, \`)})\``, errors: unbounded },
    // Placeholders for a prepared statement.
    { code: `const marks = siteIds.map(() => '?').join(',')`, errors: unbounded },
    { code: `const marks = siteIds.map((_, index) => \`?\${index + 1}\`).join(',')`, errors: unbounded },
    { code: `const rows = [...overrides].map(() => '(?, ?)').join(', ')`, errors: unbounded },
    { code: `db.prepare(\`INSERT INTO sites VALUES \${rows.map(() => '(?, ?)').join(', ')}\`)`, errors: unbounded },
    { code: `db.prepare(\`SELECT 1 FROM sites WHERE id IN (\${ids.map(() => '?').join(', ')})\`)`, errors: unbounded },
    { code: `const marks = siteIds.map(function () { return '?' })`, errors: unbounded },
    { code: `const marks = Array.from(siteIds, () => '?').join()`, errors: unbounded },
    { code: `const marks = Array.from({ length: siteIds.length }, () => '?').join()`, errors: unbounded },
    { code: `const marks = new Array(siteIds.length).fill('?').join(',')`, errors: unbounded },
    { code: `const marks = '?,'.repeat(siteIds.length - 1)`, errors: unbounded },
  ],
})
