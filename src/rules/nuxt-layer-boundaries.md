# nuxt-layer-boundaries

Allow an import between two layers only when the importer declares the dependency and the path is public.

Glob lists in `no-restricted-imports` compare text. A relative path, an `import()`, or a second alias passes them in silence. This rule resolves each specifier to a directory first, so every spelling of one module gets one answer.

## What it checks

It reads `import`, `export from`, `import()`, and `import('x')` types. It resolves relative paths, `~~/`, `@@/`, package names, and each alias of a layer.

| Report | Meaning |
| --- | --- |
| `undeclared` | The importer does not list the other layer in `uses`. |
| `private` | The path is not in the public list, or it is in the private list. |
| `ambiguous` | Two layers have this alias, for example two directories with the name `_root`. |

Imports inside one layer and imports of other packages are ignored.

## Setup

The rule is off in every preset. Read the graph from the `package.json` files, so it cannot drift from the install graph:

```ts
import harlanzw, { readLayerGraph } from 'eslint-plugin-harlanzw'

const root = import.meta.dirname

export default [
  ...harlanzw(),
  {
    files: ['layers/**/*.{ts,vue}', 'apps/**/*.{ts,vue}'],
    rules: {
      'harlanzw/nuxt-layer-boundaries': ['error', {
        root,
        layers: readLayerGraph({ root, parents: ['layers', 'layers/pro', 'apps'] }),
        public: ['shared/**', 'server/exports/**', 'app/queries/**'],
        private: ['**/internal/**'],
      }],
    },
  },
]
```

`readLayerGraph` reads `dependencies`. Set `includeDev` to read `devDependencies` and `peerDependencies` too.

## Options

| Option | Use |
| --- | --- |
| `root` | Absolute path of the repository. The default is the ESLint working directory. |
| `layers` | The graph: `name`, `dir`, `aliases`, `uses`, and an optional `public` list for that layer. `uses: ['*']` allows every layer. |
| `public` | Paths that any layer may import, relative to the owning layer. |
| `private` | Paths that no other layer may import. This list wins over every public list. |

List what is public. A list of private paths misses each new directory.

Globs accept `*` and `**` only. Other syntax throws, because a pattern that cannot match would turn the rule off without a message. An unknown layer name in `uses` throws for the same reason.

Paths compare without the file extension and without a trailing `/index`. A glob that contains either one throws.

## Limits

The rule cannot see Nuxt auto-imports or a specifier built at run time.
