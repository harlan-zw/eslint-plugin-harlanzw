import { run } from './_test'
import rule, { RULE_NAME } from './no-unread-catch-error'

const errors = [{ messageId: 'unread' }]

run({
  name: RULE_NAME,
  rule,
  valid: [
    `load().catch(error => log(error))`,
    `load().catch((error) => { throw new Error('No sites', { cause: error }) })`,
    `load().catch(error => ({ _tag: 'Unavailable', error }))`,
    `load().catch(({ message }) => log(message))`,
    `load().catch((...reasons) => log(reasons))`,
    `load().catch(report)`,
    `load().then(use, error => log(error))`,
    `async function f() { try { await load() } catch (error) { log(error) } }`,
    `async function f() { try { await load() } catch (error) { if (error.status === 404) return null; throw error } }`,
    `async function f() { try { await load() } catch (error) { if (isGone(error)) return null; fail('No sites') } }`,
    `async function f() { let failure; try { await load() } catch (error) { failure = error } if (failure) log(failure) }`,
    `async function f() { try { await load() } catch (error) { state.error = error } }`,
    `async function f() { try { await load() } catch (error) { const { message } = error; log(message) } }`,
    `load().catch((error) => { const cause = error instanceof Error ? error.message : String(error); log(cause) })`,
    `const describe = (error: unknown) => String(error)\nload().catch(error => log(describe(error)))`,

    // A `try` without `await` guards a parse. The failure itself is the answer.
    `function parse(raw) { try { return JSON.parse(raw) } catch { return null } }`,
    `function hostOf(url) { try { return new URL(url).host } catch (_error) { return url.trim() } }`,
    `function read(raw) { try { return JSON.parse(raw) } catch { throw badRequest('Body is not JSON') } }`,
    `z.string().transform((raw, ctx) => { try { return JSON.parse(raw) } catch { ctx.addIssue({ code: 'custom', message: 'Invalid JSON' }); return z.NEVER } })`,

    // Another reader of the same promise gets the error. This branch only cleans up.
    `function once(key) { const pending = load(key); memo.set(key, pending); pending.catch(() => memo.delete(key)); return pending }`,
    `function once(key) { const pending = load(key); void pending.then(undefined, () => { if (memo.get(key) === pending) memo.delete(key) }); return pending }`,
    `function once() { const pending = load(); keepAlive(event, pending.then(() => persisted, () => {})); return pending }`,
    `async function f() { const early = scope ? load() : undefined; early?.catch(() => {}); await check(); return await early }`,

    // Both arms ignore their value: the code asks only whether the promise settled, and how.
    `const waited = await sleep(delay, signal).then(() => true, () => false)`,
    `const tail = previous.then(() => current, () => current)`,
    `const exists = await stat(path).then(() => true).catch(() => false)`,
    // A body that is not JSON. The status or the parse after it decides.
    `const body = schema.safeParse(await response.json().catch(() => null))`,
    `const detail = await response.text().catch(() => '')`,
    `const error = await response.json().then(errorCode, () => null)`,
    `const text = await response.text().catch(() => {\n// The tagged failure below covers it.\nreturn null\n})`,
    `async function read(response) { try { return await response.json() } catch { return undefined } }`,

    // A Zod default, not a rejection.
    `z.enum(['day', 'week']).catch(() => 'day')`,

    // The name says why the error does not matter.
    { code: `response.json().catch((_notJson: unknown) => null)`, options: [{ allow: ['_notJson'] }] },
    { code: `async function f() { try { return await response.json() } catch (_notJson) { return null } }`, options: [{ allow: ['_notJson'] }] },

    // The caller named the calls that only clean up.
    { code: `reader.cancel().catch(() => {})`, options: [{ cleanupCalls: ['cancel'] }] },
    { code: `void response.body?.cancel(reason).catch(() => undefined)`, options: [{ cleanupCalls: ['cancel'] }] },
    { code: `async function f() { try { await writer.abort(reason); await reader.cancel() } catch {} }`, options: [{ cleanupCalls: ['cancel', 'abort'] }] },
    { code: `load().catch(() => { controller.abort(); clearTimeout(timer) })`, options: [{ cleanupCalls: ['abort', 'clearTimeout'] }] },
    { code: `load().catch(() => controller.abort())`, options: [{ cleanupCalls: ['abort'] }] },
  ],
  invalid: [
    // The name does not matter.
    { code: `load().catch((_caughtError: unknown) => logFailure('load'))`, errors },
    { code: `load().catch((error) => { logFailure('load') })`, errors },
    { code: `load().catch(function (_e) { return null })`, errors },
    { code: `load().catch(({ message }) => logFailure('load'))`, errors },
    { code: `load().catch(() => logFailure('load'))`, errors },
    { code: `load().catch(async () => { await recover() })`, errors },
    { code: `load().catch(() => null)`, errors },
    { code: `load().catch(() => {})`, errors },
    { code: `load().then(use, () => null)`, errors },
    { code: `load().then(rows => rows, () => null)`, errors },
    { code: `write(data).then(() => true, () => { logWarn('write failed'); return false })`, errors },
    { code: `write(data).then(() => true, _error => false)`, errors },
    { code: `write(data).then(row => row.id).catch(() => false)`, errors },
    // The request can fail here, not only the body.
    { code: `fetch(url).then(response => response.json()).catch(() => null)`, errors },
    { code: `response.json().catch(() => { logWarn('body failed'); return null })`, errors },
    { code: `async function f() { try { const response = await fetch(url); return await response.json() } catch { return null } }`, errors },
    { code: `async function f() { try { return await response.json() } catch { logWarn('body failed'); return null } }`, errors },
    { code: `function f() { keepAlive(event, load().catch(() => {})) }`, errors },
    { code: `async function f() { try { await load() } catch { logFailure('load') } }`, errors },
    { code: `async function f() { try { await load() } catch (_error) { return null } }`, errors },
    { code: `async function f() { try { await load() } catch (error) { throw new Error('No sites') } }`, errors },
    { code: `async function f() { try { for await (const row of rows) use(row) } catch { return null } }`, errors },
    // A parse that logs has a cause to give.
    { code: `function parse(raw) { try { return JSON.parse(raw) } catch { console.warn('The cache entry is damaged'); return null } }`, errors },
    { code: `function write(row) { try { analytics.writeDataPoint(row) } catch (_error) { logWarn(createWideEvent({ msg: 'metric write failed' })) } }`, errors },

    // Forms that name the error and still lose it.
    { code: `load().catch((error) => { void error })`, errors },
    { code: `load().catch(error => void error)`, errors },
    { code: `load().catch((error) => { error; return null })`, errors },
    { code: `load().catch((error) => { error.message; return null })`, errors },
    { code: `load().catch((error) => { void error.message; return null })`, errors },
    { code: `load().catch(error => (error, null))`, errors },
    { code: `load().catch((error) => { const _ = error; return null })`, errors },
    { code: `load().catch((error) => { const _cause = error.cause; return null })`, errors },
    { code: `load().catch((error) => { const { message: _message } = error; return null })`, errors },
    { code: `load().catch((error) => { let _; _ = error; return null })`, errors },
    { code: `load().catch((error) => { String(error); return null })`, errors },
    { code: `load().catch((error) => { typeof error; return null })`, errors },
    { code: `load().catch((error) => { if (error) logFailure('load') })`, errors },
    { code: `load().catch((error) => { if (!error) return; logFailure('load') })`, errors },
    { code: `load().catch((error) => { if (error != null) logFailure('load') })`, errors },
    { code: `load().catch(error => error ? null : null)`, errors },
    { code: `load().catch(error => error && null)`, errors },
    { code: `load().catch((error) => { noop(error); return null })`, errors },
    { code: `function ignore(_error: unknown) {}\nload().catch(error => ignore(error))`, errors },
    { code: `load().catch(noop)`, errors },
    { code: `const ignore = () => {}\nload().catch(ignore)`, errors },
    { code: `function onFailure(_error: unknown) { logFailure('load') }\nload().catch(onFailure)`, errors },

    // Only this branch gets the error.
    { code: `async function f() { const pending = load(); await pending.catch(() => null) }`, errors },
    { code: `async function f() { const pending = load(); pending.catch(() => logFailure('load')) }`, errors },
    // The option names other calls.
    { code: `load().catch(() => { controller.abort(); return null })`, options: [{ cleanupCalls: ['abort'] }], errors },
    { code: `reader.read().catch(() => {})`, options: [{ cleanupCalls: ['cancel'] }], errors },
    { code: `async function f() { try { await load(); await reader.cancel() } catch {} }`, options: [{ cleanupCalls: ['cancel'] }], errors },
    { code: `reader.cancel().catch(() => {})`, errors },
    { code: `load().catch((_error) => null)`, options: [{ allow: ['_notJson'] }], errors },
  ],
})
