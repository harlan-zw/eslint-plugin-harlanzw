# no-catch-empty-fallback

An empty value after a failed read is a wrong answer. The caller sees "this Site has no issues" when the truth is "we could not look". A log inside the handler does not tell the caller.

## Reported

```ts
const issues = await loadIssues().catch((error) => {
  log.warn('issues failed', error)
  return []
})
```

It reports `[]`, `{}`, `new Map()`, `new Set()`, and `0` from a `.catch()` handler, or from the `catch` of a `try` that awaits.

## Alternatives

Let the error through. If the page can work without the data, return a variant that the caller must handle:

```ts
const issues = await loadIssues().then(
  rows => ({ _tag: 'Loaded', rows }),
  error => ({ _tag: 'Unavailable', error }),
)
```

`null` is allowed, because the type makes the caller check it.

A `try` without `await` is ignored: it guards a parse, where an empty value is a normal answer. The rule is off in every preset and has no options.
