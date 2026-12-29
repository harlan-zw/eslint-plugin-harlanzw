import { calleeName, receiver, unwrap } from '../ast-utils'
import { isFunctionValue, rejectionHandler, walkBody } from '../catch-utils'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'no-fetch-error-class'
export type MessageIds = 'fetchErrorClass'
export type Options = []

const TIMEOUT_NAMES = new Set(['AbortError', 'TimeoutError'])
const REQUEST_NAMES = new Set([...TIMEOUT_NAMES, 'FetchError', 'NetworkError'])
const REQUEST_WORDS = /fetch|network|load failed/i
const NETWORK_CHECK_NAME = /network|transport|connection|offline|unreachable|fetch(?:error|fail)/i

/** The class or the name that a test compares with: `error instanceof X`, `error.name === 'X'`, `error.constructor === X`. */
function comparedClass(node: any): string | undefined {
  if (node?.type !== 'BinaryExpression')
    return undefined
  if (node.operator === 'instanceof')
    return node.right.type === 'Identifier' ? node.right.name : undefined
  if (!['===', '==', '!==', '!='].includes(node.operator))
    return undefined
  const property = unwrap(node.left)
  if (property?.type !== 'MemberExpression' || !['name', 'constructor'].includes(property.property.name))
    return undefined
  return node.right.type === 'Literal' ? String(node.right.value) : node.right.name
}

/** Each test of an `&&`, `||` or `!` expression, with the tests that `&&` joins to it. */
function testsOf(node: any): Array<{ node: any, joined: any[] }> {
  node = unwrap(node)
  if (node.type === 'UnaryExpression' && node.operator === '!')
    return testsOf(node.argument)
  if (node.type !== 'LogicalExpression')
    return [{ node, joined: [] }]
  const [left, right] = [testsOf(node.left), testsOf(node.right)]
  if (node.operator !== '&&')
    return [...left, ...right]
  const beside = (own: typeof left, other: typeof left): typeof left => own.map(test => ({ node: test.node, joined: [...test.joined, ...other.map(item => item.node)] }))
  return [...beside(left, right), ...beside(right, left)]
}

/** A `DOMException` that a later test narrows to `DataError` is not a deadline. */
function isTimeoutTest({ node, joined }: { node: any, joined: any[] }): boolean {
  const name = comparedClass(node)
  if (name !== 'DOMException')
    return TIMEOUT_NAMES.has(name ?? '')
  const narrowed = joined.map(comparedClass).filter(other => other !== undefined && other !== 'TypeError')
  return narrowed.length === 0 || narrowed.some(other => TIMEOUT_NAMES.has(other!))
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'disallow `instanceof TypeError` as a test for a lost connection, because Cloudflare Workers throw a plain `Error`',
    },
    schema: [],
    messages: {
      fetchErrorClass: 'Cloudflare Workers reject a lost connection with a plain `Error`, so this test misses it. Treat each rejection of the request itself as a network failure, or use a fetch that returns a tagged result.',
    },
  },
  defaultOptions: [],
  create(context) {
    const keys = context.sourceCode.visitorKeys as Record<string, readonly string[]>

    /** A request, and no `new URL()` that can throw a real `TypeError` beside it. */
    function guardsRequest(work: any): boolean {
      let requests = false
      let parsesUrl = false
      walkBody(work, keys, (node) => {
        requests ||= node.type === 'CallExpression' && /fetch/i.test(calleeName(node) ?? '')
        parsesUrl ||= node.type === 'NewExpression' && node.callee.name === 'URL'
      })
      return requests && !parsesUrl
    }

    function mentionsRequest(node: any): boolean {
      let mentions = false
      walkBody(node, keys, (child) => {
        const text = child.type === 'Literal' ? child.regex?.pattern ?? child.value : child.type === 'Identifier' ? child.name : undefined
        mentions ||= typeof text === 'string' && REQUEST_WORDS.test(text)
      })
      return mentions
    }

    /** Reports whether the function or the handler around a test says that the error comes from a request. */
    function isAboutRequest(test: any): boolean {
      for (let node = test; node; node = node.parent) {
        if (node.type === 'CatchClause' && guardsRequest(node.parent.block))
          return true
        if (node.type === 'FunctionDeclaration')
          return NETWORK_CHECK_NAME.test(node.id?.name ?? '')
        if (!isFunctionValue(node))
          continue
        const { parent } = node
        if (parent.type === 'CallExpression' && rejectionHandler(parent) === node)
          return guardsRequest(receiver(parent))
        return parent.type === 'VariableDeclarator' && NETWORK_CHECK_NAME.test(parent.id.name ?? '')
      }
      return false
    }

    return {
      BinaryExpression(node) {
        if (comparedClass(node) !== 'TypeError')
          return
        let whole: any = node
        while (whole.parent.type === 'LogicalExpression' || whole.parent.type === 'UnaryExpression' || unwrap(whole.parent) !== whole.parent)
          whole = whole.parent
        const tests = testsOf(whole)
        const joined = tests.find(test => test.node === node)?.joined ?? []
        if (tests.some(isTimeoutTest) || joined.some(mentionsRequest) || isAboutRequest(whole))
          context.report({ node, messageId: 'fetchErrorClass' })
      },
      // `['TypeError', 'AbortError'].includes(error.name)`
      ArrayExpression(node) {
        const names = node.elements.map((element: any) => element?.type === 'Literal' ? element.value : undefined)
        if (names.includes('TypeError') && names.some(name => REQUEST_NAMES.has(name)))
          context.report({ node, messageId: 'fetchErrorClass' })
      },
    }
  },
})
