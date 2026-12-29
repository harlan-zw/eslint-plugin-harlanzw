import { calleeName, receiver, unwrap } from './ast-utils'

export const DEFAULT_CHUNKERS = ['chunkD1Items', 'chunkD1FilterValues']

/** D1 allows 100 bound parameters. The rest are for the other conditions of the statement. */
export const MAX_LIST_PARAMETERS = 90

export interface ChunkerOptions {
  /** Functions whose result is an iterable of chunks that fit one statement. */
  chunkers?: string[]
}

export const CHUNKER_SCHEMA = [{
  type: 'object',
  additionalProperties: false,
  properties: { chunkers: { type: 'array', items: { type: 'string' }, uniqueItems: true } },
}] as const

const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration'])
const GROWERS = new Set(['push', 'unshift', 'splice', 'add', 'set'])
const LIST_METHODS = new Set(['map', 'filter', 'flatMap', 'slice', 'concat', 'from', 'toSorted'])
const COLLECTION_VIEWS = new Set(['keys', 'values', 'entries'])
const SAME_OR_SHORTER = new Set(['map', 'filter', 'slice', 'sort', 'toSorted', 'reverse', 'toReversed', ...COLLECTION_VIEWS])
const CONSTANT_NAME = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/
const DATABASE_NAME = /^(?:db|tx|database)$|(?:Db|DB|Database)$/

function growsAt(identifier: any): boolean {
  let node = identifier
  while (node.parent && unwrap(node.parent) !== node.parent)
    node = node.parent
  const member = node.parent
  if (member?.type !== 'MemberExpression' || member.object !== node)
    return false
  if (member.parent.type === 'AssignmentExpression' && member.parent.left === member)
    return true
  return member.parent.type === 'CallExpression' && member.parent.callee === member && GROWERS.has(member.property.name)
}

const growsLater = (variable: any): boolean => variable.references.some((reference: any) => growsAt(reference.identifier))
const isReassigned = (variable: any): boolean => variable.references.some((reference: any) => reference.isWrite() && !reference.init)

/** Walks a query chain to its first call, and reports whether `test` accepts one of the calls. */
function someCall(node: any, test: (call: any) => boolean): boolean {
  for (let current = unwrap(node); current?.type === 'CallExpression'; current = receiver(current)) {
    if (test(current))
      return true
  }
  return false
}

const isSelect = (node: any): boolean => someCall(node, call => ['select', 'selectDistinct'].includes(calleeName(call) ?? ''))

function rootName(node: any): string | undefined {
  node = unwrap(node)
  while (node?.type === 'MemberExpression')
    node = unwrap(node.object)
  return node?.type === 'Identifier' ? node.name : undefined
}

function isDatabase(node: any): boolean {
  node = unwrap(node)
  const name = node?.type === 'MemberExpression' && !node.computed ? node.property.name : node?.name
  return !!name && DATABASE_NAME.test(name)
}

/** What a function returns from its own body. Nested functions are skipped. */
function returnedValues(fn: any): any[] {
  if (fn.body.type !== 'BlockStatement')
    return [fn.body]
  const values: any[] = []
  const visit = (node: any): void => {
    if (!node?.type || FUNCTIONS.has(node.type))
      return
    if (node.type === 'ReturnStatement') {
      values.push(node.argument)
      return
    }
    for (const key of Object.keys(node)) {
      if (key !== 'parent')
        [node[key]].flat().forEach(visit)
    }
  }
  visit(fn.body)
  return values
}

export interface Bindings {
  variableOf: (node: any) => any
  /** The initializer of a `const` that no later line can grow. */
  constInit: (node: any) => any
  /** The function of this file that a call runs. */
  functionOf: (call: any) => any
  /** Follows a `const` name to its value. */
  resolve: (node: any) => any
}

export function createBindings(sourceCode: any): Bindings {
  function variableOf(node: any): any {
    for (let scope = sourceCode.getScope(node); scope; scope = scope.upper) {
      const variable = scope.set?.get(node.name)
      if (variable)
        return variable
    }
  }

  function constInit(node: any): any {
    const variable = variableOf(node)
    const [definition, ...rest] = variable?.defs ?? []
    if (rest.length || definition?.type !== 'Variable' || definition.parent?.kind !== 'const' || definition.node.id.type !== 'Identifier')
      return undefined
    return growsLater(variable) ? undefined : definition.node.init
  }

  function functionOf(call: any): any {
    const callee = unwrap(call.callee)
    const definition = callee.type === 'Identifier' ? variableOf(callee)?.defs[0] : undefined
    const fn = definition?.type === 'FunctionName' ? definition.node : definition && unwrap(constInit(callee))
    return FUNCTIONS.has(fn?.type) ? fn : undefined
  }

  function resolve(node: any): any {
    node = unwrap(node)
    const init = node?.type === 'Identifier' ? constInit(node) : undefined
    return init ? resolve(init) : node
  }

  return { variableOf, constInit, functionOf, resolve }
}

/** Reports whether the syntax shows a list: an array type, an array literal, or a method such as `map`. */
export function createListCheck({ variableOf }: Bindings): (node: any) => boolean {
  return function isList(node: any): boolean {
    node = unwrap(node)
    if (node?.type === 'ArrayExpression')
      return true
    if (node?.type === 'CallExpression')
      return LIST_METHODS.has(calleeName(node) ?? '')
    if (node?.type !== 'Identifier')
      return false
    const definition = variableOf(node)?.defs[0]
    const annotation = definition?.name?.typeAnnotation?.typeAnnotation
    if (annotation) {
      return annotation.type === 'TSArrayType'
        || annotation.type === 'TSTypeOperator'
        || ['Array', 'ReadonlyArray'].includes(annotation.typeName?.name)
    }
    return definition?.type === 'Variable' && definition.node.id === definition.name && !!definition.node.init && isList(definition.node.init)
  }
}

export interface BoundCheckOptions {
  chunkers: readonly string[]
  /** The widest hand-written slice or page that is safe. Without it, a number in the code proves nothing. */
  maxItems?: number
  /** Refuses the chunks of one chunker call. */
  acceptsChunker?: (call: any) => boolean
}

/** Reports whether the code around a list limits its length: a literal, a fixed set, a subquery, or a chunk. */
export function createBoundCheck(sourceCode: any, bindings: Bindings, { chunkers, maxItems = 0, acceptsChunker = () => true }: BoundCheckOptions): (node: any) => boolean {
  const { variableOf, constInit, functionOf, resolve } = bindings
  const isList = createListCheck(bindings)
  const active = new Set<any>()

  /** A cycle proves nothing, so a node that is already being checked is not bounded. */
  function once(key: any, check: () => boolean): boolean {
    if (active.has(key))
      return false
    active.add(key)
    const result = check()
    active.delete(key)
    return result
  }

  function numberOf(node: any): number | undefined {
    node = resolve(node)
    return node?.type === 'Literal' && typeof node.value === 'number' ? node.value : undefined
  }

  const fits = (width: number | undefined): boolean => width !== undefined && width >= 0 && width <= maxItems

  /** `slice(0, 25)`, `slice(i, i + 25)` and `splice(0, 25)` state their width. */
  function sliceFits(call: any): boolean {
    const [start, end] = call.arguments
    if (!start || !end)
      return false
    if (calleeName(call) === 'splice')
      return fits(numberOf(end))
    if (end.type === 'BinaryExpression' && end.operator === '+' && sourceCode.getText(end.left) === sourceCode.getText(start))
      return fits(numberOf(end.right))
    const [from, to] = [numberOf(start), numberOf(end)]
    return from !== undefined && to !== undefined && fits(to - from)
  }

  const isLimitedRead = (node: any): boolean => isSelect(node) && someCall(node, call => calleeName(call) === 'limit' && fits(numberOf(call.arguments[0])))

  function isChunkList(node: any): boolean {
    node = unwrap(node)
    if (node?.type === 'ArrayExpression' && node.elements.length === 1 && node.elements[0]?.type === 'SpreadElement')
      return isChunkList(node.elements[0].argument)
    if (node?.type === 'ConditionalExpression')
      return isChunkList(node.consequent) && isChunkList(node.alternate)
    if (node?.type === 'Identifier') {
      const init = constInit(node)
      return init ? once(node, () => isChunkList(init)) : isFilledWithChunks(variableOf(node))
    }
    if (node?.type !== 'CallExpression')
      return false
    if (chunkers.includes(calleeName(node) ?? ''))
      return acceptsChunker(node)
    const fn = functionOf(node)
    const values = fn && !fn.async ? returnedValues(fn) : []
    return values.length > 0 && once(fn, () => values.every(isChunkList))
  }

  /** `const chunks = []` where every later line that grows it is `chunks.push(ids.slice(i, i + 50))`. */
  function isFilledWithChunks(variable: any): boolean {
    const [definition] = variable?.defs ?? []
    const init = definition?.type === 'Variable' && definition.parent.kind === 'const' ? unwrap(definition.node.init) : undefined
    if (init?.type !== 'ArrayExpression' || init.elements.length > 0)
      return false
    const growing = variable.references.map((reference: any) => reference.identifier).filter(growsAt)
    return growing.length > 0 && growing.every((identifier: any) => {
      const call = identifier.parent.parent
      return call.type === 'CallExpression' && calleeName(call) === 'push' && call.arguments.length === 1 && isBounded(call.arguments[0])
    })
  }

  /** `chunks.map(fn)`, `Array.from(chunks, fn)` and `mapWithConcurrency(chunks, 4, fn)` pass one chunk at a time. */
  function passesChunks(call: any, callback: any): boolean {
    if (chunkers.includes(calleeName(call) ?? ''))
      return acceptsChunker(call)
    if (isChunkList(receiver(call)) || call.arguments.some((argument: any) => argument !== callback && isChunkList(argument)))
      return true
    // A helper of this file that calls its callback with a chunk.
    const fn = functionOf(call)
    const parameter = fn?.params[call.arguments.indexOf(callback)]
    if (parameter?.type !== 'Identifier')
      return false
    const uses = sourceCode.getDeclaredVariables(fn).find((variable: any) => variable.defs[0].name === parameter)?.references ?? []
    return uses.length > 0 && once(parameter, () => uses.every(({ identifier }: any) => {
      const use = identifier.parent
      return use.type === 'CallExpression' && (use.callee === identifier ? isBounded(use.arguments[0]) : passesChunks(use, identifier))
    }))
  }

  /** Proves a parameter from its callers. One unknown caller, such as an export, means no proof. */
  function everyCallerIsBounded(fn: any, index: number): boolean {
    const name = fn.type === 'FunctionDeclaration' ? fn.id : fn.parent.type === 'VariableDeclarator' && fn.parent.id
    if (name?.type !== 'Identifier')
      return false
    const declaration = fn.type === 'FunctionDeclaration' ? fn : fn.parent.parent
    if (declaration.parent?.type.startsWith('Export'))
      return false
    const calls = variableOf(name)?.references.filter((reference: any) => !reference.init) ?? []
    return calls.length > 0 && calls.every(({ identifier }: any) => {
      const call = identifier.parent
      if (call?.type !== 'CallExpression')
        return false
      if (call.callee !== identifier)
        return index === 0 && passesChunks(call, identifier)
      const passed = call.arguments.slice(0, index + 1)
      if (passed.some((argument: any) => argument.type === 'SpreadElement'))
        return false
      return passed.length <= index || passed[index].name === 'undefined' || isBounded(passed[index])
    })
  }

  function isBoundedBinding(name: any): boolean {
    let parent = name?.parent
    let list = (node: any): boolean => isChunkList(node)
    // `for (const [index, chunk] of chunks.entries())`
    if (parent?.type === 'ArrayPattern' && parent.elements[1] === name) {
      parent = parent.parent
      list = node => unwrap(node)?.type === 'CallExpression' && calleeName(unwrap(node)) === 'entries' && isChunkList(receiver(unwrap(node)))
    }
    if (parent?.type === 'VariableDeclarator') {
      const loop = parent.parent?.parent
      return loop?.type === 'ForOfStatement' && loop.left === parent.parent && list(loop.right)
    }
    if (!FUNCTIONS.has(parent?.type))
      return false
    const index = parent.params.indexOf(name)
    if (index < 0)
      return false
    const call = parent.parent
    if (call?.type === 'CallExpression' && call.callee !== parent)
      return index === (calleeName(call) === 'reduce' ? 1 : 0) && passesChunks(call, parent)
    return everyCallerIsBounded(parent, index)
  }

  function isFixedObject(node: any): boolean {
    node = resolve(node)
    return node?.type === 'ObjectExpression'
      ? node.properties.every((property: any) => property.type !== 'SpreadElement')
      : isImportedConstant(node)
  }

  /** `STOPPED_STATES` from another file, or from a Nitro auto-import. The name says that it is a fixed set. */
  function isImportedConstant(node: any): boolean {
    const name = rootName(node)
    if (!name || !CONSTANT_NAME.test(name))
      return false
    let root = unwrap(node)
    while (root.type === 'MemberExpression')
      root = unwrap(root.object)
    const definitions = variableOf(root)?.defs ?? []
    return definitions.every((definition: any) => definition.type === 'ImportBinding')
      || (unwrap(node).type === 'MemberExpression' && !!constInit(root))
  }

  function isBoundedCall(node: any): boolean {
    const name = calleeName(node)
    const owner = receiver(node)
    if (isSelect(node))
      return true
    if (owner && ['slice', 'splice'].includes(name ?? '') && sliceFits(node))
      return true
    if (owner?.name === 'Array' && name === 'from')
      return isBounded(node.arguments[0])
    if (owner?.name === 'Object' && COLLECTION_VIEWS.has(name ?? ''))
      return isFixedObject(node.arguments[0])
    if (owner && SAME_OR_SHORTER.has(name ?? ''))
      return isBounded(owner)
    // A read is a promise, so a call that takes the database and is not awaited builds a subquery.
    const buildsQuery = node.arguments.some(isDatabase)
    const fn = functionOf(node)
    if (!fn)
      return buildsQuery
    if (fn.async || fn.generator)
      return false
    const values = returnedValues(fn)
    return (values.length > 0 && once(fn, () => values.every(isBounded))) || (buildsQuery && !values.some(isList))
  }

  function isBounded(node: any): boolean {
    node = unwrap(node)
    switch (node?.type) {
      case 'ArrayExpression':
        return node.elements.every((element: any) => element?.type !== 'SpreadElement' || isBounded(element.argument))
      case 'ConditionalExpression':
        return isBounded(node.consequent) && isBounded(node.alternate)
      case 'TaggedTemplateExpression':
        return true
      case 'AwaitExpression':
        return isLimitedRead(node.argument)
      case 'NewExpression':
        return ['Set', 'Map'].includes(node.callee.name) && node.arguments.length === 1 && isBounded(node.arguments[0])
      case 'CallExpression':
        return isBoundedCall(node)
      case 'MemberExpression':
        return isImportedConstant(node)
      case 'Identifier': {
        const variable = variableOf(node)
        return isImportedConstant(node) || once(variable ?? node, () => {
          if (variable?.defs.some((definition: any) => isBoundedBinding(definition.name)))
            return !growsLater(variable) && !isReassigned(variable)
          const init = constInit(node)
          return !!init && isBounded(init)
        })
      }
      default:
        return false
    }
  }

  return isBounded
}
