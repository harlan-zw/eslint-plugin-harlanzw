import type { ChunkerOptions } from '../d1-bounds'
import { calleeName, CHUNKER_SCHEMA, createBoundCheck, DEFAULT_CHUNKERS, unwrap } from '../d1-bounds'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'd1-bounded-insert-values'
export type MessageIds = 'unbounded'
export type Options = [ChunkerOptions?]

const LIST_METHODS = new Set(['map', 'filter', 'flatMap', 'slice', 'concat', 'from', 'toSorted'])

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'require a fixed or chunked list in a Drizzle multi-row insert, because each row spends one D1 bound parameter per column',
    },
    schema: CHUNKER_SCHEMA as any,
    messages: {
      unbounded: 'D1 allows 100 bound parameters per statement, and each row uses one per column. Insert the chunks of {{chunkers}}(...), with a size that comes from the table.',
    },
  },
  defaultOptions: [{ chunkers: DEFAULT_CHUNKERS }],
  create(context, [options]) {
    const chunkers = options!.chunkers!
    const isBounded = createBoundCheck(context.sourceCode, chunkers)

    function isList(node: any): boolean {
      node = unwrap(node)
      if (node?.type === 'ArrayExpression')
        return true
      if (node?.type === 'CallExpression')
        return LIST_METHODS.has(calleeName(node) ?? '')
      if (node?.type !== 'Identifier')
        return false
      for (let scope: any = context.sourceCode.getScope(node); scope; scope = scope.upper) {
        const definition = scope.set?.get(node.name)?.defs[0]
        if (!definition)
          continue
        const annotation = definition.name?.typeAnnotation?.typeAnnotation
        if (annotation) {
          return annotation.type === 'TSArrayType'
            || annotation.type === 'TSTypeOperator'
            || ['Array', 'ReadonlyArray'].includes(annotation.typeName?.name)
        }
        return definition.type === 'Variable' && definition.node.id === definition.name && !!definition.node.init && isList(definition.node.init)
      }
      return false
    }

    return {
      CallExpression(node) {
        if (calleeName(node) !== 'values')
          return
        const insert = unwrap((unwrap(node.callee) as any).object)
        if (insert?.type !== 'CallExpression' || calleeName(insert) !== 'insert')
          return
        const rows = node.arguments[0]
        if (rows && isList(rows) && !isBounded(rows))
          context.report({ node: rows, messageId: 'unbounded', data: { chunkers: chunkers.join(' or ') } })
      },
    }
  },
})
