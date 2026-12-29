import type { LayerBoundaryOptions } from '../layer-graph'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { afterAll, describe, expect, it } from 'vitest'
import { compileGlob, readLayerGraph } from '../layer-graph'
import { run, runVue } from './_test'
import rule, { RULE_NAME } from './nuxt-layer-boundaries'

const graph: LayerBoundaryOptions = {
  root: process.cwd(),
  public: ['shared/**', 'server/exports', 'server/exports/**', 'app/queries/**'],
  private: ['**/internal/**'],
  layers: [
    { name: '@app/core', dir: 'layers/core', uses: [], public: ['**'] },
    { name: '@app/billing', dir: 'layers/pro/billing', aliases: ['#layers/billing'], uses: ['@app/core'] },
    { name: '@app/reports', dir: 'layers/pro/reports', uses: ['@app/core', '@app/billing'] },
    { name: '@app/web', dir: 'apps/web', uses: ['*'] },
    { name: '@app/pro-root', dir: 'layers/pro/_root', aliases: ['#layers/_root'], uses: [] },
    { name: '@app/site-root', dir: 'layers/site/_root', aliases: ['#layers/_root'], uses: [] },
  ],
}
const from = (filename: string, code: string) => ({ filename: join(process.cwd(), filename), code, options: [graph] as any })
const reports = (code: string) => from('layers/pro/reports/server/api/list.get.ts', code)

run({
  name: RULE_NAME,
  rule,
  valid: [
    reports(`import { x } from '@app/billing/server/exports'`),
    reports(`import { x } from '@app/billing/server/exports/index.ts'`),
    reports(`import { x } from '@app/billing/shared/contracts/plan'`),
    reports(`import type { X } from '#layers/billing/shared/types'`),
    reports(`import { x } from '~~/layers/pro/billing/app/queries/plans'`),
    reports(`import { x } from '../../../billing/server/exports'`),
    // Inside one layer, any path is allowed.
    reports(`import { x } from '../internal/build'`),
    reports(`import { x } from '@app/reports/server/internal/build'`),
    // A foundation layer can open everything except its private paths.
    reports(`import { x } from '@app/core/server/utils/log'`),
    // Not a layer.
    reports(`import { x } from 'zod'`),
    reports(`import { x } from '@app/billing-extra/server/internal/x'`),
    from('apps/web/server/api/x.ts', `import { x } from '@app/billing/server/exports'`),
    from('scripts/build.ts', `import { x } from '../layers/pro/billing/server/internal/x'`),
  ],
  invalid: [
    { ...reports(`import { x } from '@app/billing/server/utils/tokens'`), errors: [{ messageId: 'private' }] },
    { ...reports(`import type { X } from '#layers/billing/server/events/paid'`), errors: [{ messageId: 'private' }] },
    { ...reports(`import { x } from '~~/layers/pro/billing/server/internal/x'`), errors: [{ messageId: 'private' }] },
    { ...reports(`import { x } from '@app/core/server/internal/x'`), errors: [{ messageId: 'private' }] },
    { ...reports(`import { x } from '../../../billing/server/internal/x'`), errors: [{ messageId: 'private' }] },
    { ...reports(`const x = await import('@app/billing/server/internal/x')`), errors: [{ messageId: 'private' }] },
    { ...reports(`type X = import('@app/billing/server/internal/x').X`), errors: [{ messageId: 'private' }] },
    { ...reports(`type X = typeof import('@app/billing/server/internal/x')`), errors: [{ messageId: 'private' }] },
    { ...reports(`export { x } from '@app/billing/server/internal/x'`), errors: [{ messageId: 'private' }] },
    { ...reports(`export * from '@app/billing'`), errors: [{ messageId: 'private' }] },
    { ...reports(`import { x } from '#layers/_root/shared/x'`), errors: [{ messageId: 'ambiguous' }] },
    { ...from('layers/core/server/x.ts', `import { x } from '@app/billing/shared/plan'`), errors: [{ messageId: 'undeclared' }] },
    { ...from('layers/pro/billing/server/x.ts', `import { x } from '../../reports/shared/plan'`), errors: [{ messageId: 'undeclared' }] },
    { ...from('apps/web/server/x.ts', `import { x } from '@app/billing/server/internal/x'`), errors: [{ messageId: 'private' }] },
  ],
})

runVue({
  name: `${RULE_NAME} in Vue files`,
  rule,
  invalid: [{
    ...from('layers/pro/reports/app/pages/index.vue', `<script setup lang="ts">\nimport Plan from '@app/billing/app/components/Plan.vue'\n</script>\n<template><Plan /></template>`),
    errors: [{ messageId: 'private' }],
  }],
})

describe('layer graph options', () => {
  const root = mkdtempSync(join(tmpdir(), 'layer-graph-'))
  afterAll(() => rmSync(root, { recursive: true }))

  it('refuses glob syntax that it cannot match', () => {
    expect(() => compileGlob('shared/!(contracts)/**')).toThrow('Unsupported glob')
    // Paths compare without these, so either pattern would match nothing.
    expect(() => compileGlob('server/secret.ts')).toThrow('without the extension')
    expect(() => compileGlob('server/exports/index')).toThrow('without the extension')
  })

  it('refuses a dependency on a layer that does not exist', () => {
    const options = { layers: [{ name: '@app/a', dir: 'layers/a', uses: ['@app/gone'] }] }
    expect(() => rule.create({ options: [options], cwd: '/repo', filename: '/repo/layers/a/x.ts' } as any)).toThrow('@app/gone')
  })

  it('reads the graph from package.json files', () => {
    const add = (dir: string, manifest: object) => {
      mkdirSync(join(root, dir), { recursive: true })
      writeFileSync(join(root, dir, 'package.json'), JSON.stringify(manifest))
    }
    add('layers/core', { name: '@app/core' })
    add('layers/pro/billing', { name: '@app/pro-billing', dependencies: { '@app/core': 'workspace:*', 'zod': '1' }, peerDependencies: { '@app/pro-audit': 'workspace:*' } })
    add('layers/pro/audit', { name: '@app/pro-audit' })

    const read = (includeDev: boolean) => readLayerGraph({ root, parents: ['layers', 'layers/pro'], includeDev })
      .find(layer => layer.name === '@app/pro-billing')
    expect(read(false)).toEqual({
      name: '@app/pro-billing',
      dir: 'layers/pro/billing',
      aliases: ['#layers/billing', '#layers/pro-billing'],
      uses: ['@app/core'],
    })
    expect(read(true)?.uses).toEqual(['@app/core', '@app/pro-audit'])
    expect(() => readLayerGraph({ root, parents: ['packages'] })).toThrow('does not exist')
  })
})
