# d1-bounded-insert-values

Cloudflare D1 allows 100 bound parameters per statement. A multi-row insert binds one for each column of each row, so 15 rows of 9 columns already fail.

Drizzle also binds columns that your row leaves out. A `.default(value)`, a `.$defaultFn()` and an `.$onUpdateFn()` each cost one parameter per row. An insert with three fields per row failed at 20 rows, because the table had two more columns with a default.

## Reported

```ts
await db.insert(sites).values(rows)
await db.insert(sites).values(rows.slice(start, start + 15))

const plan = defineD1ParameterPlan({ parametersPerItem: 3, reservedParameters: 0 })
for (const chunk of chunkD1Items(rows, plan))
  await db.insert(sites).values(chunk)
```

A size written by hand is reported on purpose. It counts the fields that you see, not the defaults, and it is correct only until the table gains a column. The fields of one row, `Object.keys(rows[0]).length`, have the same fault. So does a chunker that takes no size.

## Allowed

```ts
const plan = defineD1ParameterPlan({
  parametersPerItem: Object.keys(getTableColumns(sites)).length,
  reservedParameters: 0,
})

for (const chunk of chunkD1Items(rows, plan))
  await db.insert(sites).values(chunk)
```

The number of columns is never too small, because no column binds more than one parameter.

The rule does not count the columns itself. The table is almost always in another file, and a rule sees one file at a time. Your code can count them at run time, where the table is at hand.

A fixed list, such as `TABLES.map(...)` over a constant, is allowed. It works on the first run or never.

## Options

`chunkers` names the functions that split a list. The default is `chunkD1Items` and `chunkD1FilterValues`.

The rule is off in every preset. It uses syntax, not types. It reports a list only when the code shows one: an array type, an array literal, or a method such as `map` or `slice`. It cannot see a list that arrives in an untyped parameter.
