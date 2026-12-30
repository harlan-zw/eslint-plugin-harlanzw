import type { TSESTree } from '@typescript-eslint/utils'

const REGEX_1 = /^(\s*)/

export function isReturned(node: TSESTree.CallExpression): boolean {
  let parent: TSESTree.Node | undefined = node.parent
  while (parent) {
    if (parent.type === 'ReturnStatement') {
      return true
    }
    if (parent.type === 'ArrowFunctionExpression') {
      return parent.body.type !== 'BlockStatement'
    }
    // Stop searching if we hit a function boundary
    if (parent.type === 'FunctionDeclaration'
      || parent.type === 'FunctionExpression') {
      break
    }
    parent = parent.parent
  }
  return false
}

export function isInFunction(node: TSESTree.Node): boolean {
  let parent: TSESTree.Node | undefined = node.parent
  while (parent) {
    if (parent.type === 'FunctionDeclaration'
      || parent.type === 'FunctionExpression'
      || parent.type === 'ArrowFunctionExpression') {
      return true
    }
    parent = parent.parent
  }
  return false
}

export function isInAsyncFunction(node: TSESTree.Node): boolean {
  let parent: TSESTree.Node | undefined = node.parent
  while (parent) {
    if (parent.type === 'FunctionDeclaration'
      || parent.type === 'FunctionExpression'
      || parent.type === 'ArrowFunctionExpression') {
      return parent.async === true
    }
    parent = parent.parent
  }
  return false
}

export function isFunctionCall(node: TSESTree.CallExpression, functionName: string): boolean {
  return node.callee.type === 'Identifier' && node.callee.name === functionName
}

export function isAtTopLevel(node: TSESTree.Node): boolean {
  let parent: TSESTree.Node | undefined = node.parent
  while (parent) {
    // Check if we're at the top level of a program (not inside a function)
    if (parent.type === 'Program') {
      return true
    }
    // If we encounter a function, we're not at top level
    if (parent.type === 'FunctionDeclaration'
      || parent.type === 'FunctionExpression'
      || parent.type === 'ArrowFunctionExpression') {
      return false
    }
    parent = parent.parent
  }
  return false
}

/**
 * Single parent walk that determines both scope properties.
 * Use instead of calling isAtTopLevel + isInFunction separately.
 */
export function getNodeScope(node: TSESTree.Node): { atTopLevel: boolean, inFunction: boolean } {
  let parent: TSESTree.Node | undefined = node.parent
  while (parent) {
    if (parent.type === 'FunctionDeclaration'
      || parent.type === 'FunctionExpression'
      || parent.type === 'ArrowFunctionExpression') {
      return { atTopLevel: false, inFunction: true }
    }
    if (parent.type === 'Program') {
      return { atTopLevel: true, inFunction: false }
    }
    parent = parent.parent
  }
  return { atTopLevel: false, inFunction: false }
}

export function isCallExpression(node: TSESTree.Node): node is TSESTree.CallExpression {
  return node.type === 'CallExpression'
}

export function isIdentifier(node: TSESTree.Node): node is TSESTree.Identifier {
  return node.type === 'Identifier'
}

export function isMemberExpression(node: TSESTree.Node): node is TSESTree.MemberExpression {
  return node.type === 'MemberExpression'
}

export function isObjectExpression(node: TSESTree.Node): node is TSESTree.ObjectExpression {
  return node.type === 'ObjectExpression'
}

export function isProperty(node: TSESTree.Node): node is TSESTree.Property {
  return node.type === 'Property'
}

/**
 * Finds the statement that contains a given node (for auto-fixing purposes).
 * Walks up the AST until it finds a statement type node.
 */
export function findContainingStatement(node: TSESTree.Node): TSESTree.Node {
  let current: TSESTree.Node = node
  while (current.parent && current.parent.type !== 'Program') {
    if (current.parent.type === 'ExpressionStatement'
      || current.parent.type === 'VariableDeclaration') {
      return current.parent
    }
    current = current.parent
  }
  return current
}

/**
 * Extracts the indentation (whitespace) at the beginning of a statement.
 */
export function getStatementIndentation(statement: TSESTree.Node, sourceCode: any): string {
  return sourceCode.text.slice(sourceCode.getIndexFromLoc(statement.loc.start)).match(REGEX_1)?.[1] || ''
}

/** Removes the TypeScript and optional chain wrappers around an expression. */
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

/** The object of a method call: `ids` in `ids.map(...)`. */
export function receiver(node: any): any {
  const callee = unwrap(node?.callee)
  return callee?.type === 'MemberExpression' ? unwrap(callee.object) : undefined
}
