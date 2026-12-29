import type { LayerBoundaryOptions, LayerNode } from '../layer-graph'
import { isAbsolute, posix, sep } from 'node:path'
import { compileGlob, normalizeModulePath } from '../layer-graph'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'nuxt-layer-boundaries'
export type MessageIds = 'undeclared' | 'private' | 'ambiguous'
export type Options = [LayerBoundaryOptions]

const ROOT_ALIAS_RE = /^(?:~~|@@)\//

interface CompiledLayer extends LayerNode {
  isPublic: (subpath: string) => boolean
}

interface CompiledGraph {
  layers: CompiledLayer[]
  prefixes: { prefix: string, layer: CompiledLayer, shared: boolean }[]
}

// ESLint passes one options object to every file of a config block, so the graph compiles once.
const compiled = new WeakMap<LayerBoundaryOptions, CompiledGraph>()

function compileGraph(options: LayerBoundaryOptions): CompiledGraph {
  const cached = compiled.get(options)
  if (cached)
    return cached
  const known = new Set(options.layers.map(layer => layer.name))
  const shared = (options.public ?? []).map(compileGlob)
  const closed = (options.private ?? []).map(compileGlob)
  const layers = options.layers.map((layer): CompiledLayer => {
    const missing = layer.uses.filter(name => name !== '*' && !known.has(name))
    if (missing.length)
      throw new Error(`${RULE_NAME}: "${layer.name}" uses unknown layers: ${missing.join(', ')}.`)
    const own = layer.public?.map(compileGlob) ?? shared
    return { ...layer, isPublic: subpath => own.some(glob => glob.test(subpath)) && !closed.some(glob => glob.test(subpath)) }
  }).sort((a, b) => b.dir.length - a.dir.length)
  const prefixes = layers
    .flatMap(layer => [layer.name, ...(layer.aliases ?? [])].map(prefix => ({ prefix, layer })))
    .map((entry, _, all) => ({ ...entry, shared: all.some(other => other.prefix === entry.prefix && other.layer !== entry.layer) }))
    .sort((a, b) => b.prefix.length - a.prefix.length)
  const graph = { layers, prefixes }
  compiled.set(options, graph)
  return graph
}

function toPosix(path: string): string {
  return sep === '\\' ? path.replaceAll('\\', '/') : path
}

function within(path: string, dir: string): string | undefined {
  if (path === dir)
    return ''
  return path.startsWith(`${dir}/`) ? path.slice(dir.length + 1) : undefined
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'restrict imports between Nuxt layers to declared dependencies and public paths',
    },
    schema: [{
      type: 'object',
      additionalProperties: false,
      required: ['layers'],
      properties: {
        root: { type: 'string' },
        public: { type: 'array', items: { type: 'string' } },
        private: { type: 'array', items: { type: 'string' } },
        layers: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'dir', 'uses'],
            properties: {
              name: { type: 'string' },
              dir: { type: 'string' },
              aliases: { type: 'array', items: { type: 'string' } },
              uses: { type: 'array', items: { type: 'string' } },
              public: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    }],
    messages: {
      ambiguous: 'Two layers answer to "{{prefix}}", so this import can resolve to either. Import the layer by its package name.',
      undeclared: '{{from}} does not declare {{to}}. Pass the value in from a layer that uses both, or add the dependency if it does not point back up the graph.',
      private: '"{{subpath}}" is private to {{to}}. Import one of its public paths, or export this value from one.',
    },
  },
  defaultOptions: [{ layers: [] }],
  create(context, [options]) {
    const root = toPosix(options.root ?? context.cwd).replace(/\/$/, '')
    const graph = compileGraph(context.options[0] ?? options)
    const filename = toPosix(context.filename)
    const file = within(filename, root)
    if (!file)
      return {}

    function ownerOf(path: string): { layer: CompiledLayer, subpath: string } | undefined {
      for (const layer of graph.layers) {
        const subpath = within(path, layer.dir)
        if (subpath !== undefined)
          return { layer, subpath: normalizeModulePath(subpath) }
      }
    }

    const importer = ownerOf(file)?.layer
    if (!importer)
      return {}

    function resolveTarget(specifier: string): { layer: CompiledLayer, subpath: string, ambiguous?: string } | undefined {
      if (specifier.startsWith('.')) {
        const path = posix.join(posix.dirname(file!), specifier)
        return ownerOf(path)
      }
      if (ROOT_ALIAS_RE.test(specifier))
        return ownerOf(specifier.replace(ROOT_ALIAS_RE, ''))
      if (isAbsolute(specifier)) {
        const path = within(toPosix(specifier), root)
        return path ? ownerOf(path) : undefined
      }
      for (const { prefix, layer, shared } of graph.prefixes) {
        const subpath = within(specifier, prefix)
        if (subpath !== undefined)
          return { layer, subpath: normalizeModulePath(subpath), ambiguous: shared ? prefix : undefined }
      }
    }

    function check(source: any): void {
      if (source?.type === 'TSLiteralType')
        source = source.literal
      if (source?.type !== 'Literal' || typeof source.value !== 'string')
        return
      const specifier = source.value.replace(/\?.*$/, '')
      const target = resolveTarget(specifier)
      if (target?.ambiguous) {
        context.report({ node: source, messageId: 'ambiguous', data: { prefix: target.ambiguous } })
        return
      }
      if (!target || target.layer === importer)
        return
      const data = { from: importer!.name, to: target.layer.name, subpath: target.subpath || '.' }
      if (!importer!.uses.includes('*') && !importer!.uses.includes(target.layer.name))
        context.report({ node: source, messageId: 'undeclared', data })
      else if (!target.layer.isPublic(target.subpath))
        context.report({ node: source, messageId: 'private', data })
    }

    return {
      ImportDeclaration: node => check(node.source),
      ExportNamedDeclaration: node => check(node.source),
      ExportAllDeclaration: node => check(node.source),
      ImportExpression: node => check(node.source),
      TSImportType: (node: any) => check(node.source ?? node.argument),
    }
  },
})
