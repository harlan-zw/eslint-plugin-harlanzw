import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, posix, resolve } from 'node:path'

export interface LayerNode {
  /** Package name that other layers import, for example `@app/billing`. */
  name: string
  /** Directory relative to the repository root, for example `layers/billing`. */
  dir: string
  /** Other specifier prefixes for the same directory, for example `#layers/billing`. */
  aliases?: string[]
  /** Names of the layers this one may import. `*` allows every layer. */
  uses: string[]
  /** Globs of importable paths, relative to `dir`. Replaces the shared `public` list. */
  public?: string[]
}

export interface LayerBoundaryOptions {
  /** Absolute repository root. Defaults to the ESLint working directory. */
  root?: string
  layers: LayerNode[]
  /** Globs of paths that any layer may import, relative to the owning layer. */
  public?: string[]
  /** Globs of paths that no other layer may import. Wins over every `public` list. */
  private?: string[]
}

export interface ReadLayerGraphOptions {
  root: string
  /** Directories that hold packages, for example `['layers', 'layers/pro', 'modules']`. */
  parents: string[]
  /** Reads `peerDependencies` and `devDependencies` too. A layer often declares a sibling there to break an install cycle. */
  includeDev?: boolean
}

const EXTENSION_RE = /(?:\.d)?\.(?:[cm]?[jt]sx?|vue)$/
const INDEX_RE = /(?:^|\/)index$/
const REGEXP_SPECIAL_RE = /[.+^${}()|[\]\\]/g
const UNSUPPORTED_GLOB_RE = /[!?[\]{}()]/

/** Strips the extension and a trailing `/index`, so each spelling of one module compares equal. */
export function normalizeModulePath(path: string): string {
  return path.replace(EXTENSION_RE, '').replace(INDEX_RE, '')
}

/**
 * Supports `*` and `**` only. Anything else throws: a pattern the matcher does
 * not understand would match nothing, and the rule would pass in silence.
 */
export function compileGlob(glob: string): RegExp {
  if (UNSUPPORTED_GLOB_RE.test(glob))
    throw new Error(`Unsupported glob "${glob}". Use only * and **.`)
  if (normalizeModulePath(glob) !== glob)
    throw new Error(`Glob "${glob}" would match nothing. Write it without the extension or a trailing /index.`)
  const source = glob
    .split('/')
    .map(part => part === '**' ? '**' : part.replace(REGEXP_SPECIAL_RE, '\\$&').replaceAll('*', '[^/]*'))
    .join('/')
    .replaceAll('/**', '(?:/.*)?')
    .replaceAll('**/', '(?:.*/)?')
    .replaceAll('**', '.*')
  return new RegExp(`^${source}$`)
}

/** Builds the layer list from each `package.json`, so the lint graph cannot drift from the install graph. */
export function readLayerGraph(options: ReadLayerGraphOptions): LayerNode[] {
  const found = options.parents.flatMap((parent) => {
    const absolute = resolve(options.root, parent)
    if (!existsSync(absolute))
      throw new Error(`Layer parent "${parent}" does not exist in ${options.root}.`)
    return readdirSync(absolute, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && existsSync(resolve(absolute, entry.name, 'package.json')))
      .map((entry) => {
        const dir = posix.join(parent, entry.name)
        const manifest = JSON.parse(readFileSync(resolve(options.root, dir, 'package.json'), 'utf8'))
        if (typeof manifest.name !== 'string')
          throw new Error(`${dir}/package.json has no name.`)
        return { dir, manifest }
      })
  })
  const names = new Set(found.map(({ manifest }) => manifest.name as string))
  return found.map(({ dir, manifest }) => {
    const declared = {
      ...manifest.dependencies,
      ...(options.includeDev ? { ...manifest.peerDependencies, ...manifest.devDependencies } : {}),
    }
    const short = manifest.name.split('/').at(-1)
    return {
      name: manifest.name,
      dir,
      aliases: [...new Set([`#layers/${basename(dir)}`, `#layers/${short}`])],
      uses: Object.keys(declared).filter(name => names.has(name) && name !== manifest.name).sort(),
    }
  })
}
