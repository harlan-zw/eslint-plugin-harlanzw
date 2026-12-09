import { createPromptRuleTester } from '../_test'
import rule from './ambiguous-quantifier'

const ruleTester = createPromptRuleTester()

ruleTester.run('harlanzw/prompt-ambiguous-quantifier', rule, {
  valid: [
    'Use 2-3 examples.',
    'Return exactly 5 items.',
    'Avoid `a few` in specs.',
    '```\nReturn a few items\n```',
  ],
  invalid: [
    {
      code: 'Return a few items.',
      errors: [{
        messageId: 'ambiguous',
        data: { found: 'a few' },
      }],
    },
    {
      code: 'Include several tests.',
      errors: [{
        messageId: 'ambiguous',
        data: { found: 'several' },
      }],
    },
  ],
})
