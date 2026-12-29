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
  ],
  invalid: [
    { code: `function f(rows: Site[]) { return db.insert(sites).values(rows) }`, errors: [{ messageId: 'unbounded' }] },
    { code: `function f(rows: readonly Site[]) { return db.insert(sites).values(rows) }`, errors: [{ messageId: 'unbounded' }] },
    { code: `db.insert(sites).values(rows.map(row => toRow(row)))`, errors: [{ messageId: 'unbounded' }] },
    { code: `const values = rows.map(toRow)\ndb.insert(sites).values(values).onConflictDoNothing()`, errors: [{ messageId: 'unbounded' }] },
    { code: `const rows: Row[] = []\nfor (const page of pages) rows.push(toRow(page))\nawait db.insert(sites).values(rows)`, errors: [{ messageId: 'unbounded' }] },
    // A number written by hand goes stale when the table gains a column.
    { code: `for (let i = 0; i < rows.length; i += 15) { await db.insert(sites).values(rows.slice(i, i + 15)) }`, errors: [{ messageId: 'unbounded' }] },
  ],
})
