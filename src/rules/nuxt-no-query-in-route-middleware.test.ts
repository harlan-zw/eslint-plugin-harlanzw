import { run } from './_test'
import rule, { RULE_NAME } from './nuxt-no-query-in-route-middleware'

run({
  name: RULE_NAME,
  rule,
  valid: [
    `export default defineNuxtRouteMiddleware(async () => { const user = await $fetch('/api/me') })`,
    `export default defineNuxtPlugin(() => { watch(source, run) })`,
    `const { data } = useFetch('/api/me')`,
    `export default defineNuxtRouteMiddleware(() => { scope.run(() => useFetch('/api/me')) })`,
  ],
  invalid: [
    { code: `export default defineNuxtRouteMiddleware(async () => { const { data } = await useFetch('/api/me') })`, errors: [{ messageId: 'subscription' }] },
    { code: `export default defineNuxtRouteMiddleware((to) => { if (to.path) { watch(source, run) } })`, errors: [{ messageId: 'subscription' }] },
  ],
})
