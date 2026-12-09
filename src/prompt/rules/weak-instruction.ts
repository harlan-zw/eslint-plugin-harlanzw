import type { DocumentNode } from '../types'
import { STRENGTH_PATTERNS } from '../constants'
import { getCodeBlockLines, getFrontmatterEnd, isInScope, isInsideCompoundIdentifier, parseLineScopes, shouldSkipLine } from '../utils'

const REGEX_1 = /[.*+?^${}()|[\]\\]/g

// Pre-compile regexes at module level
const COMPILED = STRENGTH_PATTERNS.weak.map((pattern) => {
  const escaped = pattern.replace(REGEX_1, '\\$&')
  return new RegExp(`\\b${escaped}\\b`, 'gi')
})

export default {
  meta: {
    type: 'suggestion' as const,
    docs: { description: 'Disallow hedging language in prompt instructions; prefer direct imperative phrasing' },
    schema: [],
    messages: {
      weak: 'Weak instruction: "{{found}}". Use direct imperative phrasing instead of hedging.',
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
          for (let wi = 0; wi < COMPILED.length; wi++) {
            const regex = COMPILED[wi]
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
                messageId: 'weak',
                data: { found: match[0] },
              })
            }
          }
        }
      },
    }
  },
}
