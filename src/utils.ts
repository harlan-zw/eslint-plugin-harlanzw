import type { RuleListener, RuleWithMeta, RuleWithMetaAndName } from '@typescript-eslint/utils/eslint-utils'
import type { RuleContext } from '@typescript-eslint/utils/ts-eslint'
import type { Rule } from 'eslint'

// @keep-sorted
const hasDocs = [
  'd1-bounded-in-array',
  'd1-bounded-insert-values',
  'link-ascii-only',
  'link-lowercase',
  'link-no-double-slashes',
  'link-no-underscores',
  'link-no-whitespace',
  'link-require-descriptive-text',
  'link-require-href',
  'link-trailing-slash',
  'no-catch-empty-fallback',
  'no-fetch-error-class',
  'no-test-file-reads',
  'no-unread-catch-error',
  'nuxt-layer-boundaries',
  'nuxt-no-random',
  'nuxt-no-redundant-component-imports',
  'nuxt-no-redundant-import-meta',
  'nuxt-no-side-effects-in-setup',
  'nuxt-no-unsafe-date',
  'nuxt-prefer-navigate-to-over-router-push-replace',
  'nuxt-prefer-nuxt-link-over-router-link',
  'nuxt-ui-no-restyle',
  'prefer-satisfies',
  'use-composables-must-use-reactivity',
  'vue-no-async-lifecycle-hook',
  'vue-no-dynamic-tailwind-classes',
  'vue-no-nested-reactivity',
  'vue-no-passing-refs-as-props',
  'vue-no-reactive-destructuring',
  'vue-no-reactivity-after-await',
  'vue-no-ref-access-in-templates',
  'vue-no-torefs-on-props',
  'vue-prefer-theme-tokens',
  'vue-valid-tailwind-classes',
]

const blobUrl = 'https://github.com/harlan-zw/eslint-plugin-harlanzw/blob/main/src/rules/'

export type RuleModule<
  T extends readonly unknown[],
> = Rule.RuleModule & {
  defaultOptions: T
}

/**
 * Creates reusable function to create rules with default options and docs URLs.
 *
 * @param urlCreator Creates a documentation URL for a given rule name.
 * @returns Function to create a rule with the docs URL format.
 */
function RuleCreator(urlCreator: (name: string) => string) {
  // This function will get much easier to call when this is merged https://github.com/Microsoft/TypeScript/pull/26349
  // TODO - when the above PR lands; add type checking for the context.report `data` property
  return function createNamedRule<
    TOptions extends readonly unknown[],
    TMessageIds extends string,
  >({
    name,
    meta,
    ...rule
  }: Readonly<RuleWithMetaAndName<TOptions, TMessageIds>>): RuleModule<TOptions> {
    return createRule<TOptions, TMessageIds>({
      meta: {
        ...meta,
        docs: {
          ...meta.docs,
          url: urlCreator(name),
        },
      },
      ...rule,
    })
  }
}

/**
 * Creates a well-typed TSESLint custom ESLint rule without a docs URL.
 *
 * @returns Well-typed TSESLint custom ESLint rule.
 * @remarks It is generally better to provide a docs URL function to RuleCreator.
 */
function createRule<
  TOptions extends readonly unknown[],
  TMessageIds extends string,
>({
  create,
  defaultOptions,
  meta,
}: Readonly<RuleWithMeta<TOptions, TMessageIds>>): RuleModule<TOptions> {
  return {
    create: ((
      context: Readonly<RuleContext<TMessageIds, TOptions>>,
    ): RuleListener => {
      const defaults = defaultOptions as readonly unknown[]
      const maxLen = Math.max(context.options.length, defaults?.length || 0)
      const optionsWithDefault = Array.from({ length: maxLen }, (_, index) => {
        return {
          ...defaults?.[index] || {},
          ...context.options[index] || {},
        }
      }) as unknown as TOptions
      return create(context, optionsWithDefault)
    }) as any,
    defaultOptions: defaultOptions as TOptions,
    meta: meta as any,
  }
}

export const createEslintRule = RuleCreator(
  ruleName => hasDocs.includes(ruleName)
    ? `${blobUrl}${ruleName}.md`
    : `${blobUrl}${ruleName}.test.ts`,
) as any as <TOptions extends readonly unknown[], TMessageIds extends string>({ name, meta, ...rule }: Readonly<RuleWithMetaAndName<TOptions, TMessageIds>>) => RuleModule<TOptions>
