export const DEFAULT_CHUNKERS = ['chunkD1Items', 'chunkD1FilterValues']

export interface ChunkerOptions {
  /** Functions whose result is an iterable of chunks that fit one statement. */
  chunkers?: string[]
}

export const CHUNKER_SCHEMA = [{
  type: 'object',
  additionalProperties: false,
  properties: { chunkers: { type: 'array', items: { type: 'string' }, uniqueItems: true } },
}] as const

export function unwrap(node: any): any {
  while (['TSAsExpression', 'TSTypeAssertion', 'TSNonNullExpression', 'TSSatisfiesExpression', 'ChainExpression'].includes(node?.type))
    node = node.expression
  return node
}

export function calleeName(node: any): string | undefined {
  const callee = unwrap(node?.callee)
  if (callee?.type === 'Identifier')
    return callee.name
  if (callee?.type === 'MemberExpression' && !callee.computed && callee.property?.type === 'Identifier')
    return callee.property.name
}

function isSelect(node: any): boolean {
  let current = unwrap(node)
  while (current?.type === 'CallExpression') {
    const name = calleeName(current)
    if (name === 'select' || name === 'selectDistinct')
      return true
    current = unwrap(unwrap(current.callee)?.object)
  }
  return false
}

/** Reports whether the length of a list is fixed by its syntax: a literal, a subquery, or a chunk. */
export function createBoundCheck(sourceCode: any, chunkers: readonly string[]): (node: any) => boolean {
  const isChunker = (node: any): boolean => {
    node = unwrap(node)
    return node?.type === 'CallExpression' && chunkers.includes(calleeName(node) ?? '')
  }

  function isChunkBinding(name: any): boolean {
    const parent = name?.parent
    if (parent?.type === 'VariableDeclarator') {
      const loop = parent.parent?.parent
      return loop?.type === 'ForOfStatement' && loop.left === parent.parent && isBoundedChunkList(loop.right)
    }
    if (parent?.type !== 'ArrowFunctionExpression' && parent?.type !== 'FunctionExpression')
      return false
    if (parent.params[0] !== name)
      return false
    const call = parent.parent
    if (call?.type !== 'CallExpression')
      return false
    return calleeName(call) === 'from'
      ? isBoundedChunkList(call.arguments[0])
      : isBoundedChunkList(unwrap(call.callee)?.object)
  }

  function definitionsOf(node: any): any[] {
    for (let scope = sourceCode.getScope(node); scope; scope = scope.upper) {
      const variable = scope.set?.get(node.name)
      if (variable)
        return variable.defs
    }
    return []
  }

  function constInit(node: any): any {
    const [definition, ...rest] = definitionsOf(node)
    return !rest.length && definition?.type === 'Variable' && definition.parent?.kind === 'const' && definition.node.id.type === 'Identifier'
      ? definition.node.init
      : undefined
  }

  function isBoundedChunkList(node: any): boolean {
    node = unwrap(node)
    if (node?.type === 'ArrayExpression' && node.elements.length === 1 && node.elements[0]?.type === 'SpreadElement')
      return isBoundedChunkList(node.elements[0].argument)
    if (node?.type === 'Identifier') {
      const init = constInit(node)
      return !!init && isBoundedChunkList(init)
    }
    return isChunker(node)
  }

  return function isBounded(node: any): boolean {
    node = unwrap(node)
    if (node?.type === 'ArrayExpression')
      return node.elements.every((element: any) => element?.type !== 'SpreadElement' || isBounded(element.argument))
    // `chunk.map(...)` keeps the length of the chunk.
    if (node?.type === 'CallExpression' && calleeName(node) === 'map')
      return isBounded(unwrap(node.callee).object)
    if (isSelect(node))
      return true
    if (node?.type !== 'Identifier')
      return false
    if (definitionsOf(node).some(definition => isChunkBinding(definition.name)))
      return true
    const init = constInit(node)
    return !!init && isBounded(init)
  }
}
