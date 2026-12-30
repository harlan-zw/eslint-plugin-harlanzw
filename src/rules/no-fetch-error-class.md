# no-fetch-error-class

In Node and in browsers, `fetch` rejects a lost connection with a `TypeError`. Cloudflare Workers reject it with a plain `Error`, such as `Network connection lost.`. A test for the class passes in Node tests and never matches in production, so the "retry" or "unreachable" branch is dead.

Use this rule for code that runs in Workers. Set `files` to your server directories. In a browser or in a Node script, the class test is correct.

## Reported

```ts
if (error instanceof TypeError || error instanceof DOMException)
  return { _tag: 'Unreachable' }

if (error.name === 'TypeError' || error.name === 'TimeoutError')
  return retry()

if (error instanceof TypeError && error.message === 'fetch failed')
  return retry()

const isNetworkError = (error: unknown) => error instanceof TypeError
```

It also reports a `TypeError` test in the handler of a request, and a list of names that holds `TypeError` beside `AbortError` or `TimeoutError`.

## Alternatives

Put only the request in the promise. Then each rejection is a network failure:

```ts
const response = await fetch(url, { signal }).then(
  response => ({ _tag: 'Response', response }),
  error => ({ _tag: 'Unreachable', error }),
)
```

In a test, throw what Workers throw: `new Error('Network connection lost.')`.

## Not reported

A `TypeError` test with no sign of a request, such as one after `new URL()` or `formData()`. A `DOMException` test alone is correct, because our own timeout has that class on every runtime.

The rule is off in every preset and has no options.
