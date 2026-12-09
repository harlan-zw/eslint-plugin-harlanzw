import { createPromptRuleTester } from '../_test'
import rule from './no-boosters'

const ruleTester = createPromptRuleTester()

ruleTester.run('harlanzw/prompt-no-boosters', rule, {
  valid: [
    'Use TypeScript for new files.',
    'You must run tests before pushing.',
    'Never push directly to main.',
    'Always validate input at the boundary.',
    'Important: check the lockfile.',
    'This step is critical for safety.',
    '> [!IMPORTANT]\n> Keep the primary checkout clean.',
    'Log failures at `CRITICAL` level.',
    'Check `MUST_EXIST` and CRITICAL_ERROR constants.',
    'See [docs](https://example.com/CRITICAL/guide).',
    '---\nname: test\ndescription: MUST ignore frontmatter\n---\nRun tests.',
    '```\nCRITICAL: MUST NEVER happen in code blocks\n```',
  ],
  invalid: [
    {
      code: 'You MUST run tests before pushing.',
      errors: [{ messageId: 'booster', data: { found: 'MUST' } }],
    },
    {
      code: 'CRITICAL: Validate all inputs.',
      errors: [{ messageId: 'booster', data: { found: 'CRITICAL' } }],
    },
    {
      code: '**IMPORTANT:** Check types before merging.',
      errors: [{ messageId: 'booster', data: { found: 'IMPORTANT' } }],
    },
    {
      code: 'NEVER push directly to main.',
      errors: [{ messageId: 'booster', data: { found: 'NEVER' } }],
    },
    {
      code: 'ALWAYS format generated files.',
      errors: [{ messageId: 'booster', data: { found: 'ALWAYS' } }],
    },
    {
      code: 'UNDER NO CIRCUMSTANCES skip CI.',
      errors: [{ messageId: 'booster', data: { found: 'UNDER NO CIRCUMSTANCES' } }],
    },
    {
      code: 'This step is MANDATORY and STRICTLY enforced.',
      errors: [
        { messageId: 'booster', data: { found: 'MANDATORY' } },
        { messageId: 'booster', data: { found: 'STRICTLY' } },
      ],
    },
    {
      code: '> [!IMPORTANT] You MUST keep the worktree clean.',
      errors: [{ messageId: 'booster', data: { found: 'MUST' } }],
    },
  ],
})
