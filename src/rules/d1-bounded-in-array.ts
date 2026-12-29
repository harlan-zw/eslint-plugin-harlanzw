import type { ChunkerOptions } from '../d1-bounds'
import { CHUNKER_SCHEMA, createBoundCheck, DEFAULT_CHUNKERS, unwrap } from '../d1-bounds'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'd1-bounded-in-array'
export type MessageIds = 'unbounded'
export type Options = [ChunkerOptions?]

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'require a fixed or chunked list in Drizzle `inArray()`, because D1 allows 100 bound parameters per statement',
    },
    schema: CHUNKER_SCHEMA as any,
    messages: {
      unbounded: 'D1 allows 100 bound parameters per statement, and nothing here limits this list. Loop over {{chunkers}}(...), or use a subquery.',
    },
  },
  defaultOptions: [{ chunkers: DEFAULT_CHUNKERS }],
  create(context, [options]) {
    const chunkers = options!.chunkers!
    const isBounded = createBoundCheck(context.sourceCode, chunkers)
    const names = new Set<string>()
    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'drizzle-orm')
          return
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier' && ['inArray', 'notInArray'].includes(specifier.imported.name))
            names.add(specifier.local.name)
        }
      },
      CallExpression(node) {
        const callee = unwrap(node.callee)
        const list = node.arguments[1]
        if (callee.type === 'Identifier' && names.has(callee.name) && list && !isBounded(list))
          context.report({ node: list, messageId: 'unbounded', data: { chunkers: chunkers.join(' or ') } })
      },
    }
  },
})
