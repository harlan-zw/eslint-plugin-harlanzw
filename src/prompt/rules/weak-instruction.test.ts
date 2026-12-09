import { createPromptRuleTester } from '../_test'
import rule from './weak-instruction'

const ruleTester = createPromptRuleTester()

ruleTester.run('harlanzw/prompt-weak-instruction', rule, {
  valid: [
    'Use TypeScript.',
    'Follow the style guide.',
    'Never use var.',
    'Avoid `try to` in prompt prose.',
    '```\ntry to do something\n```',
  ],
  invalid: [
    {
      code: 'Try to use TypeScript.',
      errors: [{
        messageId: 'weak',
        data: { found: 'Try to' },
      }],
    },
    {
      code: 'You could use classes.',
      errors: [{
        messageId: 'weak',
        data: { found: 'could' },
      }],
    },
    {
      code: 'Consider using functional style.',
      errors: [{
        messageId: 'weak',
        data: { found: 'Consider' },
      }],
    },
    {
      code: 'If possible, add tests.',
      errors: [{
        messageId: 'weak',
        data: { found: 'If possible' },
      }],
    },
  ],
})
