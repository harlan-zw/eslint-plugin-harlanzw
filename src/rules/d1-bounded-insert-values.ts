import type { ChunkerOptions } from '../d1-bounds'
import { calleeName, receiver, unwrap } from '../ast-utils'
import { CHUNKER_SCHEMA, createBindings, createBoundCheck, createListCheck, DEFAULT_CHUNKERS } from '../d1-bounds'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'd1-bounded-insert-values'
export type MessageIds = 'unbounded' | 'handCounted'
export type Options = [ChunkerOptions?]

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
      handCounted: 'This chunk size does not come from the table. Drizzle also binds the default of each column that the row leaves out, so a row can cost more parameters than its fields. Use `Object.keys(getTableColumns(table)).length` as the parameters per item.',
    },
  },
  defaultOptions: [{ chunkers: DEFAULT_CHUNKERS }],
  create(context, [options]) {
    const chunkers = options!.chunkers!
    const bindings = createBindings(context.sourceCode)
    const { resolve } = bindings
    const isBounded = createBoundCheck(context.sourceCode, bindings, { chunkers })
    const isSizedByTable = createBoundCheck(context.sourceCode, bindings, { chunkers, acceptsChunker: call => !isHandCounted(call.arguments[1]) })
    const isList = createListCheck(bindings)

    /** A number, or the fields of one row. A chunker with no plan never saw the table. */
    function isHandCounted(plan: any): boolean {
      if (!plan)
        return true
      plan = resolve(plan)
      if (plan?.type === 'CallExpression')
        plan = resolve(plan.arguments[0])
      if (plan?.type === 'ObjectExpression')
        plan = resolve(plan.properties.find((property: any) => ['parametersPerItem', 'itemsPerStatement'].includes(property.key?.name))?.value)
      if (plan?.type === 'Literal')
        return typeof plan.value === 'number'
      const keys = plan?.type === 'MemberExpression' && plan.property.name === 'length' ? unwrap(plan.object) : undefined
      if (keys?.type !== 'CallExpression' || receiver(keys)?.name !== 'Object')
        return false
      return resolve(keys.arguments[0])?.type !== 'CallExpression'
    }

    return {
      CallExpression(node) {
        if (calleeName(node) !== 'values')
          return
        const insert = receiver(node)
        if (insert?.type !== 'CallExpression' || calleeName(insert) !== 'insert')
          return
        const rows = node.arguments[0]
        if (!rows)
          return
        if (!isBounded(rows)) {
          if (isList(rows))
            context.report({ node: rows, messageId: 'unbounded', data: { chunkers: chunkers.join(' or ') } })
        }
        else if (!isSizedByTable(rows)) {
          context.report({ node: rows, messageId: 'handCounted' })
        }
      },
    }
  },
})
