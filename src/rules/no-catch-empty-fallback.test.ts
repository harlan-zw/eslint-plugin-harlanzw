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
    // A synchronous parse: empty is a normal answer.
    `function parse(raw) { try { return JSON.parse(raw) } catch { return {} } }`,
    // The await belongs to another function.
    `function f() { try { return list.map(async x => await x) } catch { return [] } }`,
    `async function f() { try { return await load() } catch (error) { return Err(error) } }`,
    // The empty value belongs to a callback, not to the handler.
    `load().catch((error) => { report(error, () => []) ; throw error })`,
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
    { code: `async function f() { try { return await load() } catch (error) { if (gone(error)) { return 0 } throw error } }`, errors: [{ messageId: 'emptyFallback' }] },
  ],
})
