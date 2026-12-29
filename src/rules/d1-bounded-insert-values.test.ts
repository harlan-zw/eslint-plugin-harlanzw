import { run } from './_test'
import rule, { RULE_NAME } from './d1-bounded-insert-values'

run({
  name: RULE_NAME,
  rule,
  valid: [
    `db.insert(sites).values({ id })`,
    `db.insert(sites).values([{ id: 'a' }, { id: 'b' }])`,
    `function f(row: Site) { return db.insert(sites).values(row) }`,
    `const row = { id }\ndb.insert(sites).values(row)`,
    `for (const rows of chunkD1Items(all, size)) { await db.insert(sites).values(rows).onConflictDoNothing() }`,
    `for (const rows of chunkD1Items(all, size)) { await db.insert(sites).values(rows.map(row => toRow(row))) }`,
    `const chunk = 5\nform.values(rows.map(row => row))`,
    // The size comes from the table, so it counts the columns that a row leaves out.
    `const plan = defineD1ParameterPlan({ parametersPerItem: Object.keys(getTableColumns(sites)).length, reservedParameters: 0 })\nfor (const rows of chunkD1Items(all, plan)) { await db.insert(sites).values(rows) }`,
    `const columns = getTableColumns(sites)\nconst plan = { parametersPerItem: Object.keys(columns).length }\nfor (const rows of chunkD1Items(all, plan)) { await db.insert(sites).values(rows) }`,
    // A fixed list works on the first run or never.
    `const TABLES = ['pages', 'queries'] as const\ndb.insert(watermarks).values(TABLES.map(table => ({ table, siteId })))`,
  ],
  invalid: [
    { code: `function f(rows: Site[]) { return db.insert(sites).values(rows) }`, errors: [{ messageId: 'unbounded' }] },
    { code: `function f(rows: readonly Site[]) { return db.insert(sites).values(rows) }`, errors: [{ messageId: 'unbounded' }] },
    { code: `db.insert(sites).values(rows.map(row => toRow(row)))`, errors: [{ messageId: 'unbounded' }] },
    { code: `const values = rows.map(toRow)\ndb.insert(sites).values(values).onConflictDoNothing()`, errors: [{ messageId: 'unbounded' }] },
    { code: `const rows: Row[] = []\nfor (const page of pages) rows.push(toRow(page))\nawait db.insert(sites).values(rows)`, errors: [{ messageId: 'unbounded' }] },
    // A number written by hand goes stale when the table gains a column.
    { code: `for (let i = 0; i < rows.length; i += 15) { await db.insert(sites).values(rows.slice(i, i + 15)) }`, errors: [{ messageId: 'unbounded' }] },
    { code: `const rows = await db.select().from(sites).limit(50)\nawait db.insert(copies).values(rows.map(toCopy))`, errors: [{ messageId: 'unbounded' }] },

    // Three fields in the code, five parameters in the statement: Drizzle binds the column defaults.
    { code: `const plan = defineD1ParameterPlan({ parametersPerItem: 3, reservedParameters: 1 })\nfor (const emails of chunkD1Items(all, plan)) { await db.insert(invites).values(emails.map(email => ({ email, batch, grantedAt }))) }`, errors: [{ messageId: 'handCounted' }] },
    { code: `const COLUMNS = 3\nfor (const rows of chunkD1Items(all, { parametersPerItem: COLUMNS, reservedParameters: 0 })) { await db.insert(invites).values(rows) }`, errors: [{ messageId: 'handCounted' }] },
    { code: `for (const rows of chunkRows(all, 30)) { await db.insert(invites).values(rows) }`, options: [{ chunkers: ['chunkRows'] }], errors: [{ messageId: 'handCounted' }] },
    // The fields of a row are not the columns of the table.
    { code: `const plan = { parametersPerItem: Object.keys(rows[0]).length }\nfor (const chunk of chunkD1Items(rows, plan)) { await db.insert(invites).values(chunk) }`, errors: [{ messageId: 'handCounted' }] },
    // One parameter per item fits an `inArray`, not a row.
    { code: `for (const rows of chunkForD1(all)) { await db.insert(invites).values(rows) }`, options: [{ chunkers: ['chunkForD1'] }], errors: [{ messageId: 'handCounted' }] },
  ],
})
