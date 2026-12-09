import type { DocumentNode } from '../types'
import { AMBIGUOUS_QUANTIFIERS } from '../constants'
import { getCodeBlockLines, getFrontmatterEnd, isInScope, isInsideCompoundIdentifier, parseLineScopes, shouldSkipLine } from '../utils'

const REGEX_1 = /[.*+?^${}()|[\]\\]/g

// Pre-compile regexes at module level
const COMPILED = AMBIGUOUS_QUANTIFIERS.map((quantifier) => {
  const escaped = quantifier.replace(REGEX_1, '\\$&')
  return new RegExp(`\\b${escaped}\\b`, 'gi')
})

export default {
  meta: {
    type: 'suggestion' as const,
    docs: { description: 'Disallow ambiguous quantifiers that models interpret inconsistently' },
    schema: [],
    messages: {
      ambiguous: 'Ambiguous quantifier: "{{found}}". State a concrete bound when the count matters.',
    },
  },
  create(context: any) {
    return {
      document(_node: DocumentNode) {
        const sourceCode = context.sourceCode
        const lines: string[] = sourceCode.lines
        const codeBlockLines = getCodeBlockLines(lines)
        const frontmatterEnd = getFrontmatterEnd(lines)

        for (let i = 0; i < lines.length; i++) {
          if (shouldSkipLine(i, codeBlockLines, frontmatterEnd))
            continue

          const line = lines[i]
          const scopes = parseLineScopes(line)
          for (let qi = 0; qi < COMPILED.length; qi++) {
            const regex = COMPILED[qi]
            regex.lastIndex = 0
            let match: RegExpExecArray | null
            while ((match = regex.exec(line)) !== null) {
              const matchEnd = match.index + match[0].length
              if (isInsideCompoundIdentifier(line, match.index, matchEnd))
                continue
              if (isInScope(scopes, match.index, matchEnd, ['code', 'link-url']))
                continue

              context.report({
                loc: {
                  start: { line: i + 1, column: match.index + 1 },
                  end: { line: i + 1, column: matchEnd + 1 },
                },
                messageId: 'ambiguous',
                data: { found: match[0] },
              })
            }
          }
        }
      },
    }
  },
}
