import type { DocumentNode } from '../types'
import { BOOSTER_WORDS } from '../constants'
import { getCodeBlockLines, getFrontmatterEnd, isInScope, isInsideCompoundIdentifier, parseLineScopes, shouldSkipLine } from '../utils'

const REGEX_1 = /[.*+?^${}()|[\]\\]/g

// Case-sensitive: only ALL-CAPS booster emphasis triggers, never normal prose.
const COMPILED = new RegExp(
  `\\b(?:${BOOSTER_WORDS.map(word => word.replace(REGEX_1, '\\$&')).join('|')})\\b`,
  'g',
)

export default {
  meta: {
    type: 'suggestion' as const,
    docs: { description: 'Disallow ALL-CAPS emphasis boosters that cause over-triggering in frontier models' },
    schema: [],
    messages: {
      booster: 'Avoid ALL-CAPS emphasis ("{{found}}"). State the instruction plainly in normal case.',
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
          COMPILED.lastIndex = 0
          let match: RegExpExecArray | null
          while ((match = COMPILED.exec(line)) !== null) {
            const matchEnd = match.index + match[0].length
            // Skip GitHub Flavored Markdown alert markers like `> [!IMPORTANT]`
            if (match.index >= 2 && line.slice(match.index - 2, match.index) === '[!')
              continue
            if (isInsideCompoundIdentifier(line, match.index, matchEnd))
              continue
            if (isInScope(scopes, match.index, matchEnd, ['code', 'link-url']))
              continue

            context.report({
              loc: {
                start: { line: i + 1, column: match.index + 1 },
                end: { line: i + 1, column: matchEnd + 1 },
              },
              messageId: 'booster',
              data: { found: match[0] },
            })
          }
        }
      },
    }
  },
}
