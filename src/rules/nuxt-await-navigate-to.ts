import type { TSESTree } from '@typescript-eslint/utils'
import { getNodeScope, isFunctionCall, isInAsyncFunction, isReturned, receiver, unwrap } from '../ast-utils'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'nuxt-await-navigate-to'
export type MessageIds = 'mustAwaitNavigateTo' | 'mustAwaitOrReturnNavigateTo' | 'mustReturnFromMiddleware'
export type Options = []

const MIDDLEWARE = new Set(['defineNuxtRouteMiddleware', 'addRouteMiddleware'])

const CHAIN = new Set(['then', 'catch', 'finally'])

/** Reports whether the parent passes the promise on: a choice, a chain, or a group such as `Promise.all([...])`. */
function passesOn(node: any): boolean {
  const { parent } = node
  switch (parent.type) {
    case 'ConditionalExpression':
      return parent.test !== node
    case 'LogicalExpression':
      return parent.right === node
    case 'MemberExpression':
      return CHAIN.has(parent.property.name) && parent.parent.type === 'CallExpression' && parent.parent.callee === parent
    case 'CallExpression':
      return parent.callee === node || receiver(parent)?.name === 'Promise'
    case 'ArrayExpression':
      return parent.parent.type === 'CallExpression' && receiver(parent.parent)?.name === 'Promise'
    default:
      return unwrap(parent) !== parent
  }
}

/** The operator that receives the promise. */
function consumerOf(call: TSESTree.CallExpression): 'await' | 'void' | undefined {
  let node: any = call
  while (passesOn(node))
    node = node.parent
  if (node.parent.type === 'AwaitExpression')
    return 'await'
  if (node.parent.type === 'UnaryExpression' && node.parent.operator === 'void')
    return 'void'
}

/** `if (import.meta.client) { ... }`: the server never runs it. */
function isClientOnly(node: any, sourceCode: any): boolean {
  for (; node.parent; node = node.parent) {
    if (node.parent.type === 'IfStatement' && node.parent.consequent === node && /(?<!!\s*)import\.meta\.client\b/.test(sourceCode.getText(node.parent.test)))
      return true
  }
  return false
}

function isInMiddleware(node: any): boolean {
  while (node && !/Function/.test(node.type))
    node = node.parent
  return node?.parent.type === 'CallExpression' && MIDDLEWARE.has(node.parent.callee.name)
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'enforce that navigateTo() calls are properly awaited or returned',
    },
    fixable: 'code',
    schema: [],
    messages: {
      mustAwaitNavigateTo: 'navigateTo() must be awaited in Vue script setup',
      mustAwaitOrReturnNavigateTo: 'navigateTo() must be awaited or returned in functions. Use `void` when an event handler does not wait for it',
      mustReturnFromMiddleware: 'Route middleware must return navigateTo(). Without the return, the first navigation continues',
    },
  },
  defaultOptions: [],
  create: (context) => {
    return {
      CallExpression(node) {
        if (!isFunctionCall(node, 'navigateTo')) {
          return
        }

        const consumer = consumerOf(node)
        if (consumer === 'await')
          return

        const { inFunction, atTopLevel: inVueScriptSetup } = getNodeScope(node)

        if (inVueScriptSetup) {
          if (consumer === 'void' && isClientOnly(node, context.sourceCode))
            return
          // The server render waits only for an awaited redirect, so `void` is not enough here.
          context.report({
            node,
            messageId: 'mustAwaitNavigateTo',
            fix: consumer === 'void' ? undefined : fixer => fixer.insertTextBefore(node, 'await '),
          })
        }
        else if (consumer === 'void') {
          if (isInMiddleware(node))
            context.report({ node, messageId: 'mustReturnFromMiddleware' })
        }
        else if (inFunction && !isReturned(node)) {
          // Inside a function - must be awaited or returned
          context.report({
            node,
            messageId: 'mustAwaitOrReturnNavigateTo',
            fix: isInAsyncFunction(node) ? fixer => fixer.insertTextBefore(node, 'await ') : undefined,
          })
        }
      },
    }
  },
})
