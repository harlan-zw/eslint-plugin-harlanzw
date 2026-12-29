import { run } from './_test'
import rule, { RULE_NAME } from './d1-bounded-in-array'

const imports = `import { inArray, notInArray } from 'drizzle-orm'\n`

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
  ],
  invalid: [
    { code: `${imports}function f(ids: string[]) { return inArray(sites.id, ids) }`, errors: [{ messageId: 'unbounded' }] },
    { code: `${imports}notInArray(sites.id, rows.map(row => row.id))`, errors: [{ messageId: 'unbounded' }] },
    { code: `${imports}inArray(sites.id, [first, ...rest])`, errors: [{ messageId: 'unbounded' }] },
    { code: `import { inArray as within } from 'drizzle-orm'\nwithin(sites.id, ids)`, errors: [{ messageId: 'unbounded' }] },
    // `let` can be reassigned after the literal.
    { code: `${imports}let ids = ['a']\ninArray(sites.id, ids)`, errors: [{ messageId: 'unbounded' }] },
    // A `const` array still grows.
    { code: `${imports}const ids: string[] = []\nfor (const row of rows) ids.push(row.id)\ninArray(sites.id, ids)`, errors: [{ messageId: 'unbounded' }] },
    { code: `${imports}const ids = []\nids[ids.length] = row.id\ninArray(sites.id, ids)`, errors: [{ messageId: 'unbounded' }] },
    // The inner name is not the chunk.
    { code: `${imports}for (const ids of chunkD1Items(all)) { load(ids => inArray(sites.id, ids)) }`, errors: [{ messageId: 'unbounded' }] },
    // The index callback parameter is not the chunk.
    { code: `${imports}[...chunkD1Items(all)].map((_, ids) => inArray(sites.id, ids))`, errors: [{ messageId: 'unbounded' }] },
  ],
})
