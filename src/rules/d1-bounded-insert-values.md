# d1-bounded-insert-values

Cloudflare D1 allows 100 bound parameters per statement. A multi-row insert binds one for each column of each row, so 15 rows of 9 columns already fail.

## Reported

```ts
await db.insert(sites).values(rows)
await db.insert(sites).values(rows.slice(start, start + 15))
```

A batch size written by hand is reported on purpose. It is correct until the table gains a column.

## Allowed

```ts
for (const chunk of chunkD1Items(rows, planForTable(sites)))
  await db.insert(sites).values(chunk)
```

## Options

`chunkers` names the functions that split a list. The default is `chunkD1Items` and `chunkD1FilterValues`.

The rule is off in every preset. It uses syntax, not types. It reports a list only when the code shows one: an array type, an array literal, or a method such as `map` or `slice`. It cannot see a list that arrives in an untyped parameter.
