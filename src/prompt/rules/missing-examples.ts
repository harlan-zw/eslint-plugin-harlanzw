import type { DocumentNode } from '../types'
import { getCodeBlockLines, getFrontmatterEnd, shouldSkipLine } from '../utils'

const REGEX_3 = /json|object|array|\{|\[/i
const REGEX_2 = /output|respond|return/i
const REGEX_1 = /format|structure|schema/i

const examplePatterns = [
  /examples?:/i,
  /for example/i,
  /e\.g\./i,
  /such as:/i,
  /here's how/i,
  /sample\s+(?:input|output|response)/i,
]

export default {
  meta: {
    type: 'suggestion' as const,
    docs: { description: 'Warn when a format-sensitive output schema is specified without varied examples (opt-in)' },
    schema: [],
    messages: {
      missing: 'Output format specified without examples. Add varied examples only if the output shape is strictly format-sensitive; a single example can cause models to over-index on its tone and length.',
    },
  },
  create(context: any) {
    return {
      document(node: DocumentNode) {
        const sourceCode = context.sourceCode
        const lines: string[] = sourceCode.lines
        const codeBlockLines = getCodeBlockLines(lines)
        const frontmatterEnd = getFrontmatterEnd(lines)

        const filteredText = lines
          .filter((_, i) => !shouldSkipLine(i, codeBlockLines, frontmatterEnd))
          .join('\n')

        const hasExamples = examplePatterns.some(p => p.test(filteredText))
        const hasJsonOutput = REGEX_3.test(filteredText) && REGEX_2.test(filteredText)
        const hasFormatRequirement = REGEX_1.test(filteredText)

        if ((hasJsonOutput || hasFormatRequirement) && !hasExamples) {
          context.report({
            node,
            messageId: 'missing',
          })
        }
      },
    }
  },
}
