import { run } from './_test'
import rule, { RULE_NAME } from './no-fetch-error-class'

const errors = [{ messageId: 'fetchErrorClass' }]

run({
  name: RULE_NAME,
  rule,
  valid: [
    // A `TypeError` that is not about the network.
    `try { return new URL(value) } catch (error) { if (error instanceof TypeError) return null; throw error }`,
    `request.formData().catch((error) => { if (!(error instanceof TypeError)) throw error; return null })`,
    `const reason = error instanceof TypeError ? 'invalid_request' : 'internal_error'`,
    `const DEFECTS = new Set(['TypeError', 'ReferenceError', 'RangeError'])`,
    // The fetch input can be the invalid URL.
    `async function f() { try { return await fetch(new URL(path, base)) } catch (error) { if (error instanceof TypeError) return 'invalid'; throw error } }`,
    // A corrupt stream, named on both sides.
    `if (cause instanceof TypeError || (cause instanceof DOMException && cause.name === 'DataError')) skip()`,
    // Our own deadline has a class of its own on every runtime.
    `if (error instanceof DOMException && error.name === 'TimeoutError') retry()`,
    `if (error instanceof SyntaxError || error instanceof DOMException) retry()`,
    // Every rejection of the request is a network failure.
    `async function f() { try { return await fetch(url) } catch (error) { return { _tag: 'Unreachable', error } } }`,
    `function isInputError(error: unknown) { return error instanceof TypeError }`,
  ],
  invalid: [
    { code: `if (error instanceof TypeError || error instanceof DOMException) retry()`, errors },
    { code: `if (!(error instanceof TypeError || error instanceof DOMException)) throw error`, errors },
    { code: `if (!(error instanceof DOMException) && !(error instanceof TypeError)) throw error`, errors },
    { code: `if (error instanceof TypeError || (error instanceof DOMException && error.name === 'AbortError')) retry()`, errors },
    { code: `if (error.status === undefined && (error.name === 'TypeError' || error.name === 'TimeoutError')) retry()`, errors },
    { code: `if (['TypeError', 'AbortError', 'TimeoutError'].includes(error.name)) retry()`, errors },
    { code: `const RETRYABLE = new Set(['TimeoutError', 'TypeError'])`, errors },
    // The Node message is as absent as the Node class.
    { code: `if (error instanceof TypeError && error.message === 'fetch failed') retry()`, errors },
    { code: `if (error instanceof TypeError && /fetch|network/i.test(error.message)) retry()`, errors },
    { code: `if (error?.name === 'TypeError' && NETWORK_FAILURE_RE.test(error.message)) retry()`, errors },
    // The code around it says that this is about a request.
    { code: `async function f() { try { return await fetch(url) } catch (error) { if (error instanceof TypeError) return 'unreachable'; throw error } }`, errors },
    { code: `const body = await publicFetch(url).then(read).catch((error) => { if (error instanceof TypeError) return null; throw error })`, errors },
    { code: `const body = await fetch(url).then(read, error => error.constructor === TypeError ? null : raise(error))`, errors },
    { code: `function isNetworkError(error: unknown) { return error instanceof TypeError }`, errors },
    { code: `const isTransportFailure = (error: unknown) => error instanceof TypeError`, errors },
    { code: `function isTransportFailure(error) { if (error instanceof TypeError) return true\nreturn error.name === 'TimeoutError' }`, errors },
  ],
})
