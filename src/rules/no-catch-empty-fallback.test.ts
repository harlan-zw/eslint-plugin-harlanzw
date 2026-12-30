import { run } from './_test'
import rule, { RULE_NAME } from './no-catch-empty-fallback'

run({
  name: RULE_NAME,
  rule,
  valid: [
    `load().catch(() => null)`,
    `load().catch(error => ({ _tag: 'Unavailable', error }))`,
    `load().catch((error) => { log(error); throw error })`,
    `load().catch(() => cached)`,
    `isLive().catch(() => false)`,
    // A Zod default, not a rejection.
    `z.array(z.string()).catch(() => [])`,
    // A synchronous parse: empty is a normal answer.
    `function parse(raw) { try { return JSON.parse(raw) } catch { return {} } }`,
    // The await belongs to another function.
    `function f() { try { return list.map(async x => await x) } catch { return [] } }`,
    `async function f() { try { return await load() } catch (error) { return Err(error) } }`,
    // The empty value belongs to a callback, not to the handler.
    `load().catch((error) => { report(error, () => []) ; throw error })`,
    // One known error has an empty answer, and every other error still reaches the caller.
    `readdir(dir).catch((error) => { if (error.code === 'ENOENT') return []\nthrow error })`,
    `async function f() { try { return await load() } catch (error) { if (gone(error)) { return 0 } throw error } }`,
    `readdir(dir).catch((error) => { if (error.code !== 'ENOENT') throw error\nreturn [] })`,
    `readdir(dir).catch((error) => { if (!(error instanceof Error) || error.code !== 'ENOENT') throw error\nreturn [] })`,
    `readdir(dir).catch((error) => { if (!isMissing(error)) { log(error); throw error } else { return [] } })`,
    `load().catch((error) => { switch (error.status) { case 404: return []\ndefault: throw error } })`,
    // The caller can see the failure.
    `load().catch(error => ({ ok: false, rows: [] }))`,
    `load().catch(error => ({ rows: [], error }))`,
    `load().catch(() => ({ ...previous, rows: [] }))`,
    `request().catch(() => ({ status: 0, body: null }))`,
    `load().catch(() => ({ credentials: null }))`,
    `load().catch(error => recoverWithFallback('sites', error, []))`,
    { code: `load().catch(error => recoverWithFallback('sites', error, null))`, options: [{ fallbackCalls: ['recoverWithFallback'] }] },
    { code: `load().catch(error => recoverWithFallback('sites', error, { _tag: 'Unavailable' }))`, options: [{ fallbackCalls: ['recoverWithFallback'] }] },
  ],
  invalid: [
    { code: `load().catch(() => [])`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch(() => [] as Site[])`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch(() => ({}))`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch(() => new Map())`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `count().catch(() => 0)`, errors: [{ messageId: 'emptyFallback' }] },
    // A log does not tell the caller.
    { code: `load().catch((error) => { log.warn(error); return [] })`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `async function f() { try { return await load() } catch (error) { log.warn(error); return [] } }`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().then(rows => rows, () => [])`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch(() => Promise.resolve([]))`, errors: [{ messageId: 'emptyFallback' }] },
    // One known error leaves, and every other failure still reads as "nothing".
    { code: `load().catch((error) => { if (isTransient(error)) throw error\nlog(error)\nreturn {} })`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch((error) => { if (signal.aborted) { throw error } else { return [] } })`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch((error) => { if (gone(error)) return []\nif (isTransient(error)) throw error\nreturn [] })`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch((error) => { if (gone(error)) { return 0 } return null })`, errors: [{ messageId: 'emptyFallback' }] },
    // An object of empty values is an empty value.
    { code: `load().catch(() => ({ rows: [], total: 0 }))`, errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch(() => ({ page: { items: [], nextCursor: null }, hasMore: false }))`, errors: [{ messageId: 'emptyFallback' }] },
    // A helper that takes the fallback.
    { code: `load().catch(error => recoverWithFallback('sites', error, []))`, options: [{ fallbackCalls: ['recoverWithFallback'] }], errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch(error => errors.recoverWithFallback('sites', error, [] as string[]))`, options: [{ fallbackCalls: ['recoverWithFallback'] }], errors: [{ messageId: 'emptyFallback' }] },
    { code: `load().catch(error => recoverWithFallback('sites', error, () => ({ rows: [] })))`, options: [{ fallbackCalls: ['recoverWithFallback'] }], errors: [{ messageId: 'emptyFallback' }] },
    { code: `async function f() { try { return await load() } catch (error) { const rows = recoverWithFallback('sites', error, new Map()); return rows } }`, options: [{ fallbackCalls: ['recoverWithFallback'] }], errors: [{ messageId: 'emptyFallback' }] },
  ],
})
