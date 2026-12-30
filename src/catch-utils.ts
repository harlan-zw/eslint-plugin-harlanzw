import { unwrap } from './ast-utils'

const NESTED = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration', 'ClassExpression', 'ClassDeclaration'])

type VisitorKeys = Record<string, readonly string[]>

/** Visits the nodes that run with this body. Nested functions run at another time, so they are skipped. */
export function walkBody(node: any, keys: VisitorKeys, visit: (node: any) => void): void {
  visit(node)
  for (const key of keys[node.type] ?? []) {
    for (const child of [node[key]].flat()) {
      if (child?.type && !NESTED.has(child.type))
        walkBody(child, keys, visit)
    }
  }
}

/** A `try` without `await` guards synchronous work, such as a parse, where the failure itself is the answer. */
export function awaitsInTry(node: any, keys: VisitorKeys): boolean {
  let awaits = false
  walkBody(node.block, keys, (child) => {
    awaits ||= child.type === 'AwaitExpression' || (child.type === 'ForOfStatement' && child.await)
  })
  return awaits
}

/** `z.array(...).catch(...)` gives a schema its default. No promise is involved. */
function isSchema(node: any): boolean {
  node = unwrap(node)
  while (node?.type === 'CallExpression' || node?.type === 'MemberExpression')
    node = unwrap(node.type === 'CallExpression' ? node.callee : node.object)
  return node?.type === 'Identifier' && node.name === 'z'
}

/** The handler of `.catch(handler)` or `.then(use, handler)`. */
export function rejectionHandler(call: any): any {
  const callee = unwrap(call.callee)
  if (callee?.type !== 'MemberExpression' || callee.computed || isSchema(callee.object))
    return undefined
  if (callee.property.name === 'catch')
    return unwrap(call.arguments[0])
  if (callee.property.name === 'then')
    return unwrap(call.arguments[1])
}

export const isFunctionValue = (node: any): boolean => node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression'
