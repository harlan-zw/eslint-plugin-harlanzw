import { calleeName, receiver, unwrap } from '../ast-utils'
import { isFunctionValue, rejectionHandler, walkBody } from '../catch-utils'
import { createBindings } from '../d1-bounds'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'no-unread-catch-error'
export type MessageIds = 'unread'
export interface UnreadCatchErrorOptions {
  /** Parameter names that say why the error does not matter, such as `_notJson`. */
  allow?: string[]
  /** Calls that only cancel or clean up, such as `cancel`. A failure of one, or a handler that makes only such calls, is not reported. */
  cleanupCalls?: string[]
}
export type Options = [UnreadCatchErrorOptions?]

const LOG_METHOD = /^(?:log|warn|error|info|debug|trace|fatal|report|capture)(?:$|[A-Z])/
const LOG_OBJECT = /^(?:console|log)$|log(?:ger)?$/i
const BODY_READS = new Set(['json', 'text', 'formData', 'arrayBuffer', 'blob'])
/** Calls that only change the form of a value. */
const CONVERSIONS = new Set(['String', 'Boolean', 'Number', 'Object'])
const NAMES = { type: 'array', items: { type: 'string' }, uniqueItems: true } as const

function isNothing(node: any): boolean {
  return (node.type === 'Literal' && node.value === null) || (node.type === 'Identifier' && node.name === 'undefined')
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow a `.catch()` handler or a `catch` clause that never reads its error, because the cause is lost',
    },
    schema: [{ type: 'object', additionalProperties: false, properties: { allow: NAMES, cleanupCalls: NAMES } }],
    messages: {
      unread: 'Nothing here uses the error, so its cause is lost. Log it, pass it on as `cause`, or put it in the failed result.',
    },
  },
  defaultOptions: [{ allow: [], cleanupCalls: [] }],
  create(context, [options]) {
    const { sourceCode } = context
    const keys = sourceCode.visitorKeys as Record<string, readonly string[]>
    const { allow, cleanupCalls } = options as Required<UnreadCatchErrorOptions>
    const { functionOf, variableOf } = createBindings(sourceCode)
    const active = new Set<any>()

    /** Follows a value to the place that uses it. `derived` is true for a part of the error, such as its message. */
    function isUsed(node: any, derived = false): boolean {
      const { parent } = node
      if (unwrap(parent) !== parent)
        return isUsed(parent, derived)
      switch (parent.type) {
        case 'ExpressionStatement':
          return false
        case 'MemberExpression':
          return parent.object !== node || isUsed(parent, true)
        case 'UnaryExpression':
          return parent.operator !== 'void' && (derived || parent.operator === 'typeof') && isUsed(parent, true)
        case 'BinaryExpression':
          // `error != null` is always true in a handler.
          return (derived || !isNothing(parent.left === node ? parent.right : parent.left)) && isUsed(parent, true)
        case 'LogicalExpression':
          return parent.left === node && parent.operator === '&&' ? derived : isUsed(parent, derived)
        case 'ConditionalExpression':
          return parent.test === node ? derived : isUsed(parent, derived)
        case 'IfStatement':
          return derived
        case 'SequenceExpression':
          return parent.expressions.at(-1) === node && isUsed(parent, derived)
        case 'TemplateLiteral':
        case 'ArrayExpression':
        case 'ObjectExpression':
        case 'Property':
        case 'SpreadElement':
        case 'AwaitExpression':
          return isUsed(parent, true)
        case 'AssignmentExpression':
          return parent.left.type !== 'Identifier' || isRead(variableOf(parent.left))
        case 'VariableDeclarator':
          return sourceCode.getDeclaredVariables!(parent as any).some(isRead)
        case 'CallExpression':
          return isUsedByCall(parent, node)
        default:
          return true
      }
    }

    function isUsedByCall(call: any, argument: any): boolean {
      const name = calleeName(call)
      if (name === 'noop')
        return false
      if (call.callee.type === 'Identifier' && CONVERSIONS.has(name!))
        return isUsed(call, true)
      const fn = functionOf(call)
      return !fn || readsParameter(fn, call.arguments.indexOf(argument))
    }

    /** An unknown variable, such as a global, can have a reader in another file. */
    function isRead(variable: any): boolean {
      if (!variable)
        return true
      if (active.has(variable))
        return false
      active.add(variable)
      const read = variable.references.some((reference: any) => reference.isRead() && isUsed(reference.identifier))
      active.delete(variable)
      return read
    }

    const variablesIn = (owner: any, pattern: any): any[] => sourceCode.getDeclaredVariables!(owner).filter((variable: any) => {
      const name = variable.defs[0]?.name
      return name && name.range[0] >= pattern.range[0] && name.range[1] <= pattern.range[1]
    })

    function readsParameter(fn: any, index: number): boolean {
      const parameter = fn.params[index] ?? fn.params.find((candidate: any) => candidate.type === 'RestElement')
      return !!parameter && variablesIn(fn, parameter).some(isRead)
    }

    const isCleanup = (node: any): boolean => {
      node = unwrap(node)
      while (node?.type === 'AwaitExpression' || (node?.type === 'UnaryExpression' && node.operator === 'void'))
        node = unwrap(node.argument)
      return node?.type === 'CallExpression' && cleanupCalls.includes(calleeName(node) ?? '')
    }

    const onlyCleansUp = (body: any): boolean => body.type === 'BlockStatement'
      ? body.body.length > 0 && body.body.every((statement: any) => statement.type === 'ExpressionStatement' && isCleanup(statement.expression))
      : isCleanup(body)

    /** Another line awaits, returns or stores the same promise, so this branch is not the reader of the error. */
    function hasOtherReader(call: any): boolean {
      const promise = receiver(call)
      let statement = call.parent
      // `waitUntil(pending.then(...))` keeps the work alive and reads no result.
      while (unwrap(statement) !== statement || statement.type === 'CallExpression' || (statement.type === 'UnaryExpression' && statement.operator === 'void'))
        statement = statement.parent
      if (promise?.type !== 'Identifier' || statement.type !== 'ExpressionStatement')
        return false
      return variableOf(promise)?.references.some(({ identifier, init }: any) => {
        const inside = identifier.range[0] >= call.range[0] && identifier.range[1] <= call.range[1]
        return !init && !inside && !['MemberExpression', 'BinaryExpression'].includes(identifier.parent.type) && isUsed(identifier)
      }) ?? false
    }

    /** `() => false`: takes nothing, and does nothing else. */
    const isPlainAnswer = (arm: any): boolean => isFunctionValue(arm)
      && arm.params.length === 0
      && (arm.body.type !== 'BlockStatement' || (arm.body.body.length === 1 && arm.body.body[0].type === 'ReturnStatement'))
      && !calls(arm.body)

    const isBodyRead = (node: any): boolean => node?.type === 'CallExpression' && node.arguments.length === 0 && BODY_READS.has(calleeName(node) ?? '')

    /** `try { return await response.json() }` guards a parse, although it awaits. */
    function awaitsOnlyBody(block: any): boolean {
      const awaited: any[] = []
      walkBody(block, keys, (node) => {
        if (node.type === 'AwaitExpression' || (node.type === 'ForOfStatement' && node.await))
          awaited.push(unwrap(node.argument))
      })
      return awaited.every(isBodyRead)
    }

    /** `.then(() => true, () => false)` asks only whether the promise settled. `.json()` fails because the body is not JSON. */
    function answersByFailing(call: any, handler: any): boolean {
      if (!isPlainAnswer(handler))
        return false
      const source = receiver(call)
      if (isBodyRead(source))
        return true
      const use = call.arguments[0] !== handler ? call.arguments[0] : calleeName(source) === 'then' ? source.arguments[0] : undefined
      return isPlainAnswer(use)
    }

    function check(owner: any, parameter: any): void {
      if (parameter?.type === 'Identifier' && allow.includes(parameter.name))
        return
      if (onlyCleansUp(owner.body))
        return
      if (!parameter || !variablesIn(owner, parameter).some(isRead))
        context.report({ node: parameter ?? owner, messageId: 'unread' })
    }

    /** `logWarn('metric write failed')` tells somebody, and leaves out why. */
    function logs(body: any): boolean {
      let found = false
      walkBody(body, keys, (node) => {
        found ||= node.type === 'CallExpression'
          && (LOG_METHOD.test(calleeName(node) ?? '') || LOG_OBJECT.test(receiver(node)?.name ?? receiver(node)?.property?.name ?? ''))
      })
      return found
    }

    function calls(body: any): boolean {
      let found = false
      walkBody(body, keys, (node) => {
        found ||= node.type === 'CallExpression'
      })
      return found
    }

    return {
      CallExpression(node) {
        const handler = rejectionHandler(node)
        if (!handler || isCleanup(receiver(node)) || hasOtherReader(node))
          return
        if (answersByFailing(node, handler))
          return
        if (isFunctionValue(handler)) {
          check(handler, handler.params[0])
        }
        else if (handler.type === 'Identifier') {
          const fn = functionOf({ callee: handler })
          if (handler.name === 'noop' || (fn && !readsParameter(fn, 0)))
            context.report({ node: handler, messageId: 'unread' })
        }
      },
      TryStatement(node) {
        if (!node.handler || onlyCleansUp(node.block))
          return
        if (!awaitsOnlyBody(node.block) || logs(node.handler.body))
          check(node.handler, node.handler.param)
      },
    }
  },
})
