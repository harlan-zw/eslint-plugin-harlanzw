import { createEslintRule } from '../utils'

export const RULE_NAME = 'nuxt-no-query-in-route-middleware'
export type MessageIds = 'subscription'
export type Options = []

const SUBSCRIPTIONS = new Set([
  'computedAsync',
  'useAsyncData',
  'useEventListener',
  'useFetch',
  'useIntervalFn',
  'useLazyAsyncData',
  'useLazyFetch',
  'useMutation',
  'useQuery',
  'watch',
  'watchEffect',
])

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow queries and watchers in Nuxt route middleware, where no component scope disposes them',
    },
    schema: [],
    messages: {
      subscription: '`{{name}}()` in route middleware has no component scope, so each navigation leaves one more running. Use `$fetch`, or read the query cache.',
    },
  },
  defaultOptions: [],
  create(context) {
    function isMiddlewareScope(node: any): boolean {
      for (let current = node.parent; current; current = current.parent) {
        if (current.type !== 'ArrowFunctionExpression' && current.type !== 'FunctionExpression')
          continue
        const call = current.parent
        // `effectScope().run(() => ...)` and any other callback own their work.
        return call?.type === 'CallExpression'
          && call.callee.type === 'Identifier'
          && call.callee.name === 'defineNuxtRouteMiddleware'
      }
      return false
    }
    return {
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && SUBSCRIPTIONS.has(node.callee.name) && isMiddlewareScope(node))
          context.report({ node, messageId: 'subscription', data: { name: node.callee.name } })
      },
    }
  },
})
