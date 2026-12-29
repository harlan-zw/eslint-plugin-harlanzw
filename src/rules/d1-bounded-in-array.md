# d1-bounded-in-array

Cloudflare D1 allows 100 bound parameters per statement. `inArray(column, ids)` binds one for each item, so a list that grows with a customer breaks one day in production and never in a small test.

## Allowed lists

```ts
inArray(sites.status, ['open', 'closed'])
inArray(sites.teamId, db.select({ id: teams.id }).from(teams))

for (const ids of chunkD1Items(siteIds))
  await db.select().from(sites).where(inArray(sites.id, ids))
```

A `const` that holds one of these is allowed too. A `let` is not, because later code can replace it. An array that `push`, `unshift`, `splice`, or an index assignment can grow is not allowed either.

## Options

`chunkers` names the functions that split a list into chunks that fit. The default is `chunkD1Items` and `chunkD1FilterValues` from `@harlan-zw/nuxt-cloudflare`.

The rule is off in every preset. It covers `inArray` and `notInArray` from `drizzle-orm`. It does not read `sql.join` or relational `{ in: list }` filters.

If another limit already caps the list, disable the rule on that line and name the limit.
