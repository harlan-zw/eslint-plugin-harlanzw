# d1-bounded-in-array

Cloudflare D1 allows 100 bound parameters per statement. `inArray(column, ids)` binds one for each item, so a list that grows with a customer breaks one day in production and never in a small test. Raw SQL has the same limit.

## Reported

```ts
inArray(sites.id, siteIds)
sql`site_id IN (${sql.join(siteIds.map(id => sql`${id}`), sql`, `)})`
sql`site_id IN ${siteIds}`
siteIds.map(() => '?').join(', ')
```

## Better: a filter for a list of any length

```ts
import { inD1List } from '@harlan-zw/nuxt-cloudflare/drizzle'

db.delete(jobs).where(inD1List(jobs.siteId, siteIds))
```

`inD1List` sends a long list as one JSON parameter, so the statement stays whole. A loop over chunks splits a delete into several commits.

In a prepared statement, write `id IN (SELECT value FROM json_each(?))` and bind `JSON.stringify(ids)`. Do this for long lists. SQLite plans each JSON list as 25 rows, so beside another condition a list of one or two items can make it read far more rows.

## Allowed lists

```ts
inArray(sites.status, ['open', 'closed'])
inArray(sites.status, [...OPEN_STATES])
inArray(sites.teamId, db.select({ id: teams.id }).from(teams))
inArray(sites.teamId, activeTeamIds(db))
inArray(sites.id, siteIds.slice(start, start + 50))

for (const ids of chunkD1Items(siteIds))
  await db.select().from(sites).where(inArray(sites.id, ids))
```

- **Fixed sets.** A literal, a `Set` or an object of literals, or an imported `UPPER_CASE` constant.
- **Subqueries.** A `select`, a `sql` template, or a call that takes the database and is not awaited. A read is a promise, so that call can only build a query.
- **Stated widths.** `slice`, `splice`, or `limit` with a number of 90 or less. Ten parameters stay free for the other conditions.
- **Chunks.** A loop, a callback, or a function in the same file whose every caller passes a chunk. An exported function has callers that the rule cannot see, so it is reported.

`map`, `filter`, `slice`, `sort` and a spread keep a bounded list bounded. `flatMap` does not. A `const` that holds a bounded list is allowed. A `let` is not, because later code can replace it. A list or a `Set` that `push`, `add`, `splice`, or an index assignment can grow is not allowed either.

## Options

`chunkers` names the functions that split a list into chunks that fit, or that call a callback once per chunk. The default is `chunkD1Items` and `chunkD1FilterValues`.

The rule is off in every preset. It covers `inArray`, `notInArray` and `sql` from `drizzle-orm`, and placeholder lists in any prepared statement. It does not read relational `{ in: list }` filters or `or(...ids.map(id => eq(column, id)))`. Placeholder lists for another database, such as DuckDB, look the same, so set `files` to your D1 code.

If another limit already caps the list, disable the rule on that line and name the limit.
