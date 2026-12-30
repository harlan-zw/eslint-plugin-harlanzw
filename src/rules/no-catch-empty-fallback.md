# no-catch-empty-fallback

An empty value after a failed read is a wrong answer. The caller sees "this Site has no issues" when the truth is "we could not look". A log inside the handler does not tell the caller.

## Reported

```ts
const issues = await loadIssues().catch((error) => {
  log.warn('issues failed', error)
  return []
})
```

It reports `[]`, `{}`, `new Map()`, `new Set()`, and `0` from a `.catch()` handler, from a second `.then()` handler, or from the `catch` of a `try` that awaits. An object that holds only empty values, such as `{ rows: [], total: 0, nextCursor: null }`, is empty too.

One known error that leaves does not help the others. After `if (isTransient(error)) throw error`, a `return []` still answers "nothing" for every unknown failure, so it is reported.

## Alternatives

Let the error through. If the page can work without the data, return a variant that the caller must handle:

```ts
const issues = await loadIssues().then(
  rows => ({ _tag: 'Loaded', rows }),
  error => ({ _tag: 'Unavailable', error }),
)
```

If one error really means "nothing", answer that one and rethrow the rest:

```ts
const files = await readdir(dir).catch((error) => {
  if (error.code === 'ENOENT')
    return []
  throw error
})
```

`null` is allowed, because the type makes the caller check it. An object with an outcome field, such as `ok: false` or `status: 0`, is allowed too.

A `try` without `await` is ignored: it guards a parse, where an empty value is a normal answer.

## Options

`fallbackCalls` lists helpers that take the error and return a fallback. The rule then checks their arguments:

```js
export default {
  'harlanzw/no-catch-empty-fallback': ['error', { fallbackCalls: ['recoverWithFallback'] }],
}
```

```ts
loadIssues().catch(error => recoverWithFallback('issues', error, []))
```

The rule is off in every preset.
