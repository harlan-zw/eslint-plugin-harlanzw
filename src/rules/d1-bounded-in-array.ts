import type { ChunkerOptions } from '../d1-bounds'
import { calleeName, receiver, unwrap } from '../ast-utils'
import { CHUNKER_SCHEMA, createBindings, createBoundCheck, createListCheck, DEFAULT_CHUNKERS, MAX_LIST_PARAMETERS } from '../d1-bounds'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'd1-bounded-in-array'
export type MessageIds = 'unbounded'
export type Options = [ChunkerOptions?]

/** `?`, `?1`, or one row of placeholders such as `(?,?)`, without spaces. A template hole becomes a digit. */
const PLACEHOLDERS = /^\(?\?\d*(?:,\?\d*)*\)?,?$/

/** The text of a string or a template, with `0` for each hole. */
function textOf(node: any): string | undefined {
  node = unwrap(node)
  if (node?.type === 'Literal' && typeof node.value === 'string')
    return node.value
  if (node?.type === 'TemplateLiteral')
    return node.quasis.map((quasi: any) => quasi.value.raw).join('0')
}

const isPlaceholder = (node: any): boolean => PLACEHOLDERS.test(textOf(node)?.replace(/\s+/g, '') ?? '')

/** `id IN (` or `id IN`. */
function endsWithIn(text: string): boolean {
  text = text.trimEnd()
  return /\bin$/i.test(text.endsWith('(') ? text.slice(0, -1).trimEnd() : text)
}

/** `VALUES (${columns.map(() => '?').join()})` has one placeholder per column of one row. */
function isOneRow(call: any): boolean {
  let node = call
  while (unwrap(node.parent) !== node.parent || node.parent.type === 'MemberExpression' || (node.parent.type === 'CallExpression' && node.parent.callee === node))
    node = node.parent
  const index = node.parent.type === 'TemplateLiteral' ? node.parent.expressions.indexOf(node) : -1
  return index >= 0 && /\bvalues\($/i.test(node.parent.quasis[index].value.raw.replace(/\s+(?=\(?$)/, '').trimEnd())
}

/** The value of `() => value` or of a function whose body is one `return`. */
function onlyResult(fn: any): any {
  if (!['ArrowFunctionExpression', 'FunctionExpression'].includes(fn?.type))
    return undefined
  if (fn.body.type !== 'BlockStatement')
    return unwrap(fn.body)
  const [statement] = fn.body.body
  return fn.body.body.length === 1 && statement.type === 'ReturnStatement' ? unwrap(statement.argument) : undefined
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'require a fixed or chunked list in Drizzle `inArray()` and in raw SQL lists, because D1 allows 100 bound parameters per statement',
    },
    schema: CHUNKER_SCHEMA as any,
    messages: {
      unbounded: 'D1 allows 100 bound parameters per statement, and nothing here limits this list. Filter with `inD1List(column, values)` from `@harlan-zw/nuxt-cloudflare/drizzle`, loop over {{chunkers}}(...), or use a subquery.',
    },
  },
  defaultOptions: [{ chunkers: DEFAULT_CHUNKERS }],
  create(context, [options]) {
    const chunkers = options!.chunkers!
    const bindings = createBindings(context.sourceCode)
    const isBounded = createBoundCheck(context.sourceCode, bindings, { chunkers, maxItems: MAX_LIST_PARAMETERS })
    const isList = createListCheck(bindings)
    const operators = new Set<string>()
    const sqlTags = new Set<string>()
    const reported = new Set<any>()

    function check(list: any): void {
      if (!list || reported.has(list) || isBounded(list))
        return
      reported.add(list)
      context.report({ node: list, messageId: 'unbounded', data: { chunkers: chunkers.join(' or ') } })
    }

    const isSqlTag = (node: any): boolean => node?.type === 'Identifier' && sqlTags.has(node.name)
    const isSqlTemplate = (node: any): boolean => node?.type === 'TaggedTemplateExpression' && isSqlTag(unwrap(node.tag))
    const isSqlJoin = (node: any): boolean => node?.type === 'CallExpression' && calleeName(node) === 'join' && isSqlTag(receiver(node))

    /** `sql.join(values.map(value => sql`${value}`), sql`, `)`: a list of bound values and nothing else. */
    function isValueJoin(node: any): boolean {
      if (!isSqlJoin(node))
        return false
      const [items, separator] = node.arguments.map((argument: any) => bindings.resolve(argument))
      const text = isSqlTemplate(separator) ? textOf(separator.quasi) : textOf(separator?.arguments?.[0])
      const item = items?.type === 'CallExpression' && calleeName(items) === 'map' ? onlyResult(items.arguments[0]) : undefined
      return text?.trim() === ','
        && isSqlTemplate(item)
        && item.quasi.expressions.length === 1
        && item.quasi.quasis.every((quasi: any) => quasi.value.raw.trim() === '')
    }

    /** A helper that returns a value list. Its caller puts it into the statement. */
    function checkReturned(node: any): void {
      node = unwrap(node)
      if (isSqlTemplate(node) && node.quasi.expressions.length === 1 && node.quasi.quasis.map((quasi: any) => quasi.value.raw.trim()).join('') === '()')
        node = unwrap(node.quasi.expressions[0])
      if (isValueJoin(node))
        check(node.arguments[0])
    }

    /** Checks the number that `Array(n)` or `repeat(n)` takes. `ids.length` stands for `ids`. */
    function checkCount(node: any): void {
      node = unwrap(node)
      while (node?.type === 'BinaryExpression')
        node = unwrap(node.left)
      if (node?.type === 'MemberExpression' && node.property.name === 'length')
        check(node.object)
    }

    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'drizzle-orm')
          return
        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier' || specifier.imported.type !== 'Identifier')
            continue
          if (['inArray', 'notInArray'].includes(specifier.imported.name))
            operators.add(specifier.local.name)
          if (specifier.imported.name === 'sql')
            sqlTags.add(specifier.local.name)
        }
      },
      CallExpression(node) {
        const callee = unwrap(node.callee)
        const name = calleeName(node)
        const [first, second] = node.arguments as any[]
        if (callee.type === 'Identifier' && operators.has(callee.name)) {
          check(second)
          return
        }
        const owner = receiver(node)
        if (name === 'map' && isPlaceholder(onlyResult(first))) {
          if (!isOneRow(node))
            check(owner)
        }
        else if (name === 'from' && owner?.name === 'Array' && isPlaceholder(onlyResult(second))) {
          const length = first.type === 'ObjectExpression' && first.properties.find((property: any) => property.key?.name === 'length')
          if (length)
            checkCount(length.value)
          else
            check(first)
        }
        else if (name === 'fill' && isPlaceholder(first) && ['CallExpression', 'NewExpression'].includes(owner?.type) && calleeName(owner) === 'Array') {
          checkCount(owner.arguments[0])
        }
        else if (name === 'repeat' && isPlaceholder(owner)) {
          checkCount(first)
        }
      },
      TaggedTemplateExpression(node) {
        if (!isSqlTemplate(node))
          return
        node.quasi.expressions.forEach((expression, index) => {
          if (!endsWithIn(node.quasi.quasis[index]!.value.raw))
            return
          const list = bindings.resolve(expression)
          if (isSqlJoin(list))
            check(list.arguments[0])
          else if (isList(expression))
            check(unwrap(expression))
        })
      },
      'ReturnStatement': node => checkReturned(node.argument),
      // A callback builds one item of a longer statement, so only a named helper counts.
      'VariableDeclarator > ArrowFunctionExpression': (node: any) => checkReturned(node.body),
    }
  },
})
