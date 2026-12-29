import { createEslintRule } from '../utils'

export const RULE_NAME = 'zod-no-unchecked-custom'
export type MessageIds = 'unchecked'
export type Options = []

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow `z.custom<T>()` without a check, because it accepts every value',
    },
    schema: [],
    messages: {
      unchecked: '`z.custom()` without a check accepts every value, so this parse proves nothing. Write the schema, or pass a type guard.',
    },
  },
  defaultOptions: [],
  create(context) {
    const namespaces = new Set<string>()
    const customs = new Set<string>()
    return {
      ImportDeclaration(node) {
        if (!/^zod(?:\/|$)/.test(node.source.value))
          return
        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier')
            namespaces.add(specifier.local.name)
          else if (specifier.imported.type === 'Identifier' && specifier.imported.name === 'z')
            namespaces.add(specifier.local.name)
          else if (specifier.imported.type === 'Identifier' && specifier.imported.name === 'custom')
            customs.add(specifier.local.name)
        }
      },
      CallExpression(node) {
        if (node.arguments.length)
          return
        const { callee } = node
        const isCustom = callee.type === 'Identifier'
          ? customs.has(callee.name)
          : callee.type === 'MemberExpression'
            && callee.object.type === 'Identifier'
            && namespaces.has(callee.object.name)
            && callee.property.type === 'Identifier'
            && callee.property.name === 'custom'
        if (isCustom)
          context.report({ node, messageId: 'unchecked' })
      },
    }
  },
})
