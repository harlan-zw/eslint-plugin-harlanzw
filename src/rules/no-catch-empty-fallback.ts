import type { TSESTree } from '@typescript-eslint/utils'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'no-catch-empty-fallback'
export type MessageIds = 'emptyFallback'
export type Options = []

type FunctionNode = TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression

const COLLECTIONS = new Set(['Map', 'Set'])

function unwrap(node: TSESTree.Node | null | undefined): TSESTree.Node | null | undefined {
  while (node?.type === 'TSAsExpression' || node?.type === 'TSSatisfiesExpression' || node?.type === 'TSTypeAssertion')
    node = node.expression
  return node
}

function emptyValue(node: TSESTree.Node | null | undefined): string | undefined {
  node = unwrap(node)
  if (node?.type === 'ArrayExpression' && node.elements.length === 0)
    return '[]'
  if (node?.type === 'ObjectExpression' && node.properties.length === 0)
    return '{}'
  if (node?.type === 'NewExpression' && node.arguments.length === 0 && node.callee.type === 'Identifier' && COLLECTIONS.has(node.callee.name))
    return `new ${node.callee.name}()`
  if (node?.type === 'Literal' && node.value === 0)
    return '0'
}

const NESTED = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration', 'ClassExpression', 'ClassDeclaration'])

/** Visits the statements of one function body. Nested functions run at another time, so they are skipped. */
function walk(node: any, keys: Record<string, readonly string[]>, visit: (node: any) => void): void {
  visit(node)
  for (const key of keys[node.type] ?? []) {
    for (const child of [node[key]].flat()) {
      if (child?.type && !NESTED.has(child.type))
        walk(child, keys, visit)
    }
  }
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow returning an empty value when an async read fails, because the caller cannot tell a failure from "no data"',
    },
    schema: [],
    messages: {
      emptyFallback: 'This returns `{{value}}` when the read fails, so the caller sees a real answer of "nothing". Let it throw, or return a failed variant that the caller must handle.',
    },
  },
  defaultOptions: [],
  create(context) {
    const keys = context.sourceCode.visitorKeys as Record<string, readonly string[]>

    function report(node: TSESTree.Node | null | undefined): void {
      const value = emptyValue(node)
      if (value)
        context.report({ node: node!, messageId: 'emptyFallback', data: { value } })
    }

    function checkReturns(block: TSESTree.BlockStatement): void {
      walk(block, keys, (node) => {
        if (node.type === 'ReturnStatement')
          report(node.argument)
      })
    }

    return {
      CallExpression(node) {
        if (node.callee.type !== 'MemberExpression' || node.callee.property.type !== 'Identifier' || node.callee.property.name !== 'catch')
          return
        const handler = node.arguments[0] as FunctionNode | undefined
        if (handler?.type !== 'ArrowFunctionExpression' && handler?.type !== 'FunctionExpression')
          return
        if (handler.body.type === 'BlockStatement')
          checkReturns(handler.body)
        else
          report(handler.body)
      },
      // A `try` without `await` guards a synchronous parse, where an empty value is a normal answer.
      TryStatement(node) {
        if (!node.handler)
          return
        let awaits = false
        walk(node.block, keys, (child) => {
          awaits ||= child.type === 'AwaitExpression' || (child.type === 'ForOfStatement' && child.await)
        })
        if (awaits)
          checkReturns(node.handler.body)
      },
    }
  },
})
