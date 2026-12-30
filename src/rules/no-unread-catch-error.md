# no-unread-catch-error

A log that says "the webhook failed" and leaves out why cannot be acted on. This rule reports a `.catch()` handler, a second `.then()` handler, or a `catch` clause that never reads its error. The name of the parameter does not matter.

## Reported

```ts
await dispatch(event).catch((_caughtError: unknown) => logFailure('webhook'))
await dispatch(event).catch(() => logFailure('webhook'))
await client.sites().then(use, () => null)

try {
  await dispatch(event)
}
catch {
  logFailure('webhook')
}
```

Naming the error is not reading it. These forms are reported too: `void error`, `error;`, `const _ = error`, `if (error)`, `noop(error)`, `.catch(noop)`, and a call to a function in the same file that ignores its parameter.

## Alternatives

```ts
await dispatch(event).catch(error => logFailure('webhook', error))

throw new Error('The webhook failed', { cause: error })

return { _tag: 'Unavailable', error }
```

A required error argument on the log helper is stronger than this rule, because the compiler then finds every call.

## Not reported

- A `try` without `await`. It guards a parse, where the failure itself is the answer. If its handler writes a log, it is reported.
- `pending.catch(() => memo.delete(key))` or `waitUntil(pending.catch(() => {}))` when the same function also returns, awaits, or stores `pending`. That reader gets the error.
- `.then(() => true, () => false)`, also written `.then(() => true).catch(() => false)`. It asks only whether the promise settled.
- `response.json().catch(() => null)`, or the same read in a `try`. The body is not JSON, and the status or the parse after it decides. `fetch(url).then(response => response.json()).catch(() => null)` is reported, because the request can fail there too.

## Options

```js
export default {
  'harlanzw/no-unread-catch-error': ['error', {
    allow: ['_bestEffort'],
    cleanupCalls: ['cancel', 'abort', 'releaseLock'],
  }],
}
```

`allow` lists parameter names that say why the error does not matter, such as `_notJson` or `_bestEffort`. Keep the list short, because each name is a way out. A handler with no parameter has no name, so it is still reported.

`cleanupCalls` lists calls that only cancel or clean up. `reader.cancel().catch(() => {})` is then allowed, and so is a handler that makes only such calls. The default is empty, so each repository decides.

The rule is off in every preset. It cannot see a function in another file that ignores the error it gets.
