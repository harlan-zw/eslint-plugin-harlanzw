import { calleeName, receiver, unwrap } from '../ast-utils'
import { awaitsInTry, isFunctionValue, rejectionHandler, walkBody } from '../catch-utils'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'no-catch-empty-fallback'
export type MessageIds = 'emptyFallback'
export interface EmptyFallbackOptions {
  /** Helpers that take the error and return a fallback, such as `recoverWithFallback('scope', error, [])`. */
  fallbackCalls?: string[]
}
export type Options = [EmptyFallbackOptions?]

const COLLECTIONS = new Set(['Map', 'Set'])
/** Fields whose `false` or `0` tells the caller about the failure. */
const OUTCOME_FIELD = /^(?:ok|success|succeeded|available|loaded|ready|known|complete|status|statusCode|code)$/i

/** `[]`, `{}`, `0`, `new Map()`, or an object that holds nothing else. */
function isEmptyValue(node: any): boolean {
  node = unwrap(node)
  switch (node?.type) {
    case 'ArrayExpression':
      return node.elements.length === 0
    case 'Literal':
      return node.value === 0
    case 'NewExpression':
      return node.arguments.length === 0 && COLLECTIONS.has(node.callee.name)
    case 'CallExpression':
      return calleeName(node) === 'resolve' && receiver(node)?.name === 'Promise' && isEmptyValue(node.arguments[0])
    case 'ObjectExpression':
      return node.properties.length === 0
        || (node.properties.every((property: any) => property.type === 'Property' && !OUTCOME_FIELD.test(property.key.name ?? property.key.value) && (isEmptyValue(property.value) || saysNothing(property.value)))
          && node.properties.some((property: any) => isEmptyValue(property.value)))
    default:
      return false
  }
}

/** `cursor: null` or `hasMore: false` beside an empty list. */
function saysNothing(node: any): boolean {
  const value = unwrap(node)
  return (value.type === 'Identifier' && value.name === 'undefined')
    || (value.type === 'Literal' && [null, '', false].includes(value.value))
}

/** Reports whether a test refuses a known error: `!isMissing(error)` or `error.code !== 'ENOENT'`. */
function isNegative(test: any): boolean {
  if (test.type === 'LogicalExpression') {
    return test.operator === '||'
      ? isNegative(test.left) || isNegative(test.right)
      : isNegative(test.left) && isNegative(test.right)
  }
  return (test.type === 'UnaryExpression' && test.operator === '!') || (test.type === 'BinaryExpression' && ['!==', '!='].includes(test.operator))
}

function endsInThrow(node: any): boolean {
  const last = node?.type === 'BlockStatement' ? node.body.at(-1) : node
  return last?.type === 'ThrowStatement'
}

/**
 * Reports whether only a known error reaches this return, while the handler rethrows the rest.
 * `if (isTransient(error)) throw error; return []` still answers "nothing" for every unknown failure.
 */
function answersKnownError(statement: any, body: any): boolean {
  for (let node = statement; node !== body; node = node.parent) {
    const { parent } = node
    if (parent.type === 'IfStatement' && node !== parent.test && isNegative(parent.test) === (node === parent.alternate))
      return true
    if (parent.type === 'SwitchCase' && parent.test)
      return true
    const earlier = parent.type === 'BlockStatement' ? parent.body.slice(0, parent.body.indexOf(node)) : []
    if (earlier.some((sibling: any) => sibling.type === 'IfStatement' && isNegative(sibling.test) && endsInThrow(sibling.consequent)))
      return true
  }
  return false
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow returning an empty value when an async read fails, because the caller cannot tell a failure from "no data"',
    },
    schema: [{
      type: 'object',
      additionalProperties: false,
      properties: { fallbackCalls: { type: 'array', items: { type: 'string' }, uniqueItems: true } },
    }],
    messages: {
      emptyFallback: 'This returns `{{value}}` when the read fails, so the caller sees a real answer of "nothing". Let it throw, or return a failed variant that the caller must handle.',
    },
  },
  defaultOptions: [{ fallbackCalls: [] }],
  create(context, [options]) {
    const keys = context.sourceCode.visitorKeys as Record<string, readonly string[]>
    const fallbackCalls = options!.fallbackCalls!

    function report(node: any): void {
      if (!isEmptyValue(node))
        return
      const text = context.sourceCode.getText(unwrap(node)).replace(/\s+/g, ' ')
      context.report({ node, messageId: 'emptyFallback', data: { value: text.length > 60 ? '{ ... }' : text } })
    }

    function checkReturns(block: any): void {
      let throws = false
      const returns: any[] = []
      walkBody(block, keys, (node) => {
        throws ||= node.type === 'ThrowStatement'
        if (node.type === 'ReturnStatement')
          returns.push(node)
      })
      for (const statement of returns) {
        if (!throws || !answersKnownError(statement, block))
          report(statement.argument)
      }
    }

    return {
      CallExpression(node) {
        if (fallbackCalls.includes(calleeName(node) ?? '')) {
          for (const argument of node.arguments as any[])
            report(isFunctionValue(argument) && argument.body.type !== 'BlockStatement' ? argument.body : argument)
        }
        const handler = rejectionHandler(node)
        if (!isFunctionValue(handler))
          return
        if (handler.body.type === 'BlockStatement')
          checkReturns(handler.body)
        else
          report(handler.body)
      },
      TryStatement(node) {
        if (node.handler && awaitsInTry(node, keys))
          checkReturns(node.handler.body)
      },
    }
  },
})
