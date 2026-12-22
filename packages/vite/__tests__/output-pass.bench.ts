import { esc } from '@bamboocss/shared'
import postcss from 'postcss'
import { bench, describe } from 'vitest'
import { bamboocssCssEarly } from '../src/css'
import { pruneStaticCss } from '../src/css-output-module'
import { createStaticCompilationSession, type StaticCompilationSession } from '../src/static-session'

/**
 * What the early output pass costs an output, which had no benchmark: once per output rather than
 * per module, but on the path every build ends in, and every round of a watch.
 *
 * A sheet of 3,000 atoms a third of which nothing reaches, as an environment writing it prunes it
 * and as a server environment, whose copy Vite discards, does. Compare pruning against parsing
 * the sheet alone, then naming and splitting against pruning alone.
 *
 * Each session is an application's, whose build reads the layers inside the utilities and writes them
 * back as a tree (`layer-tree.ts`): in the cases without any, all that costs is looking for them.
 */
const ATOMS = 3000
const applicationSession = () => Object.assign(createStaticCompilationSession(), { nestsLayers: true })
/**
 * Named as the compiler names an atom, `_<key>:<value>`, all of one key, as widths written under one
 * condition are: the prune reads off the key which atoms an element can carry together.
 */
const atoms = Array.from({ length: ATOMS }, (_, index) => `_wwwwww:${index.toString(36).padStart(5, '0')}`)
/** The width an atom sets, in pixels. */
const widthOf = (atom: string) => `${Number.parseInt(atom.slice(8), 36)}.5`
const SHEET =
  `@layer reset, base, tokens, utilities;` +
  `@layer utilities{${atoms.map((atom, index) => `.${esc(atom)}{width:${index}.5px}`).join('')}}` +
  `:root{--made-with-bamboo:🌱}`
const ORIGINAL = 'assets/index.css'

const session = applicationSession()
for (const atom of atoms) session.prunableClasses.add(esc(atom))
for (const atom of atoms.slice(0, 2000)) session.markClassUsed(atom)
const requiredClasses = new Set([...session.usedClasses])

/**
 * The same sheet in a production build that wrote compounds: the 2,000 used atoms reached through
 * 400 compound classes of five, each added beside its atoms' selectors before the prune. Read against
 * the control, the difference is what giving compounds their rules costs.
 */
const compounded = applicationSession()
for (const atom of atoms) compounded.prunableClasses.add(esc(atom))
for (let index = 0; index < 400; index++) {
  const name = `_cmp${String(index).padStart(4, '0')}`
  compounded.compoundAtoms.set(name, atoms.slice(index * 5, index * 5 + 5))
  compounded.usedClasses.add(name)
}
const compoundedRequired = new Set(compounded.usedClasses)

/**
 * The same, with elements carrying each of those atoms by itself too: every rule names an atom, and
 * whether each compound leaves its atoms' rules is decided by the bytes that writes.
 */
const carried = applicationSession()
for (const atom of atoms) carried.prunableClasses.add(esc(atom))
for (const [name, compoundAtoms] of compounded.compoundAtoms) carried.compoundAtoms.set(name, compoundAtoms)
for (const name of compounded.usedClasses) carried.usedClasses.add(name)
for (const atom of atoms.slice(0, 2000)) carried.markClassUsed(atom)
const carriedRequired = new Set(carried.usedClasses)

/**
 * The same sheet with every selector naming its atom twice, as `&&` writes one to raise its
 * specificity: giving a compound such a selector parses it, where one naming the atom once is spliced.
 */
const DOUBLED =
  `@layer reset, base, tokens, utilities;` +
  `@layer utilities{${atoms.map((atom, index) => `.${esc(atom)}.${esc(atom)}{width:${index}.5px}`).join('')}}` +
  `:root{--made-with-bamboo:🌱}`

/** The same with every selector naming its atom on two elements, as core writes `& + &`. */
const ADJACENT =
  `@layer reset, base, tokens, utilities;` +
  `@layer utilities{${atoms.map((atom, index) => `:is(.${esc(atom)}) + :is(.${esc(atom)}){width:${index}.5px}`).join('')}}` +
  `:root{--made-with-bamboo:🌱}`

/**
 * The same sheet with its utilities in sublayers, as every build writes them, 100 atoms to each, so
 * each compound's five share one: there the prune merges a compound's rules into one. The sheet
 * above has no sublayer, and merges nothing.
 */
const LAYERED =
  `@layer reset, base, tokens, utilities;` +
  `@layer utilities{${Array.from(
    { length: ATOMS / 100 },
    (_, layer) =>
      `@layer u${layer}{${atoms
        .slice(layer * 100, layer * 100 + 100)
        .map((atom) => `.${esc(atom)}{width:${widthOf(atom)}px}`)
        .join('')}}`,
  ).join('')}}` +
  `:root{--made-with-bamboo:🌱}`
// A merge that stopped happening would leave the case timing a prune under another name.
if (
  !/\._cmp\d{4}\{(?:[^{};]+;){4}[^{};]+\}/.test(
    pruneStaticCss(LAYERED, compounded, { requiredClasses: compoundedRequired }),
  )
) {
  throw new Error('Expected a compound of five atoms in one sublayer to have one rule.')
}

/**
 * The same with a rule of another class between each compound's third rule and its fourth, setting
 * `inline-size`, which an element in a horizontal writing mode takes as its `width`: a rule merged
 * past it would change which an element carrying both takes, so each compound's last two stay where
 * they are, and its first three merge.
 */
const RIVALLED =
  `@layer reset, base, tokens, utilities;` +
  `@layer utilities{${Array.from(
    { length: ATOMS / 100 },
    (_, layer) =>
      `@layer u${layer}{${atoms
        .slice(layer * 100, layer * 100 + 100)
        .map(
          (atom, index) =>
            `.${esc(atom)}{width:${widthOf(atom)}px}` +
            (index % 5 === 2 ? `.rival-${layer}-${index}{inline-size:${index}px}` : ''),
        )
        .join('')}}`,
  ).join('')}}` +
  `:root{--made-with-bamboo:🌱}`
if (
  !/\._cmp\d{4}\{(?:[^{};]+;){2}[^{};]+\}/.test(
    pruneStaticCss(RIVALLED, compounded, { requiredClasses: compoundedRequired }),
  )
) {
  throw new Error('Expected the first three rules of a compound to be merged before the rule between.')
}

const generate = bamboocssCssEarly({ session, pruneCss: true }).generateBundle as {
  handler: (this: unknown, outputOptions: object, bundle: object, isWrite: boolean) => Promise<void>
}
const environments = {
  client: { name: 'client', config: { consumer: 'client', build: { emitAssets: true } } },
  ssr: { name: 'ssr', config: { consumer: 'server', build: { ssr: true, emitAssets: false } } },
}
/** A fresh bundle and output each time: the pass renames the asset in place, and remembers both. */
const pass = (environment: (typeof environments)[keyof typeof environments]) =>
  generate.handler.call(
    { environment },
    {},
    {
      [ORIGINAL]: { type: 'asset', fileName: ORIGINAL, names: [], source: SHEET },
      'entry.js': {
        type: 'chunk',
        fileName: 'entry.js',
        name: 'entry',
        isEntry: true,
        imports: [],
        modules: {},
        code: `export const href = "/${ORIGINAL}"\n`,
      },
    },
    false,
  )

// The client's sheet is written under the original name first, as the copy a server discards
// takes its name from it.
await pass(environments.client)

/**
 * The same pass splitting the sheet per lazily loaded chunk, which the two cases above never reach:
 * their one chunk is an entry holding no module, so nothing is owned and the split returns at once.
 *
 * Twelve route chunks hold a module each, and each module writes 100 of the used atoms, five to a
 * class string. Where joined, 20 of each route's atoms are ones a `cx()` there joins with a class
 * passed in at runtime, which keeps them in the entry sheet: read against the case without, the
 * difference is what asking each module for them costs, plus the 240 rules that no longer move.
 *
 * Where each route is a page, it is an entry of its own importing the chunk carrying the sheet, as
 * an MPA builds them and Vike makes every page: the same atoms split, found by what every page
 * imports rather than by what none does.
 */
const ROUTES = 12
const routeAtoms = (route: number, of = atoms) => of.slice(route * 100, route * 100 + 100)
const routeOf = (moduleId: string) => Number(/route-(\d+)/.exec(moduleId)?.[1] ?? -1)

/**
 * The sheet split with its utilities in layers, as a build writes them: in `SHEET`, with no layer
 * inside the utilities, the split reads nothing of which classes compete. Each layer holds one
 * route's 100 atoms, setting eight properties in turn, `border-top` and `border-color` among them.
 * Each property's atoms are of a key of their own, as the compiler names them: no element carries two
 * of one key, so the split keeps those apart without asking what they set.
 */
const PROPERTIES = ['width', 'height', 'color', 'margin-top', 'padding-left', 'border-top', 'border-color', 'gap']
const layeredAtoms = atoms.map((atom, index) => `_${'stuvwxyz'[(index % 100) % 8]!.repeat(6)}:${atom.slice(8)}`)
const SPLIT_LAYERED =
  `@layer reset, base, tokens, utilities;` +
  `@layer utilities{${Array.from(
    { length: ATOMS / 100 },
    (_, layer) =>
      `@layer u${layer}{${routeAtoms(layer, layeredAtoms)
        .map((atom, index) => `.${esc(atom)}{${PROPERTIES[index % PROPERTIES.length]}:${widthOf(atom)}px}`)
        .join('')}}`,
  ).join('')}}` +
  `:root{--made-with-bamboo:🌱}`

/**
 * Where shared, each class string also names the first atom of the next route's string of its place,
 * as a component both import writes: seen from two chunks, that atom stays in the entry sheet while the
 * atoms beside it move, so the split asks whether the two compete in a layer, and holds both back
 * where they do, as a `border-top` beside a `border-color` does.
 *
 * Where announced, the run says that only browsers render these pages, as a client's own `vite build`
 * does: that atom is then copied into the sheets of both routes, and goes with the ones it competes with.
 */
const splitSession = ({ joined = false, shared = false, announced = false, of = atoms } = {}) => {
  const split = applicationSession()
  if (announced) {
    split.expectedEnvironments = new Set(['client'])
    split.renderedBy = 'browser'
  }
  for (const atom of of) split.prunableClasses.add(esc(atom))
  for (const atom of of.slice(0, 2000)) split.markClassUsed(atom)
  split.classNamesOf = (_environment, moduleId) => {
    const route = routeOf(moduleId)
    if (route < 0) return undefined
    const own = routeAtoms(route, of)
    const next = routeAtoms((route + 1) % ROUTES, of)
    return Array.from({ length: own.length / 5 }, (_, index) =>
      [...own.slice(index * 5, index * 5 + 5), ...(shared ? [next[index * 5]!] : [])].join(' '),
    )
  }
  if (joined) {
    split.joinedClassNamesOf = (_environment, moduleId) => {
      const route = routeOf(moduleId)
      return route < 0 ? undefined : routeAtoms(route, of).slice(0, 20)
    }
  }
  return split
}

/** A fresh bundle of the entry and its routes each time, with the hooks the split emits through. */
const splitPass = (split: StaticCompilationSession, pages = false, sheet = SHEET) => {
  const run = bamboocssCssEarly({ session: split, pruneCss: true }).generateBundle as typeof generate
  return async () => {
    const bundle: Record<string, object> = {
      [ORIGINAL]: { type: 'asset', fileName: ORIGINAL, names: [], source: sheet },
      'entry.js': {
        type: 'chunk',
        fileName: 'entry.js',
        name: 'entry',
        isEntry: !pages,
        imports: [],
        modules: { '/src/entry.tsx': {} },
        code: `export const href = "/${ORIGINAL}"\n`,
        viteMetadata: { importedCss: new Set([ORIGINAL]) },
      },
    }
    for (let route = 0; route < ROUTES; route++) {
      bundle[`route-${route}.js`] = {
        type: 'chunk',
        fileName: `route-${route}.js`,
        name: `route-${route}`,
        isEntry: pages,
        imports: pages ? ['entry.js'] : [],
        modules: { [`/src/route-${route}.tsx`]: {} },
        code: '',
        viteMetadata: { importedCss: new Set<string>() },
      }
    }
    let emitted = 0
    const context = {
      environment: environments.client,
      emitFile: ({ name, source }: { name: string; source: string }) => {
        const fileName = `assets/${name.replace(/\.css$/, '')}-${emitted++}.css`
        bundle[fileName] = { type: 'asset', fileName, names: [name], source }
        return fileName
      },
      getFileName: (referenceId: string) => referenceId,
    }
    await run.handler.call(context, {}, bundle, false)
    return bundle
  }
}

// A split that stopped happening would leave these cases timing the pass above under another name.
for (const pages of [false, true]) {
  const sampled = Object.values(await splitPass(splitSession(), pages)()).filter((output) =>
    (output as { fileName?: string }).fileName?.endsWith('.css'),
  )
  if (sampled.length !== ROUTES + 1) {
    throw new Error(`Expected the entry sheet and one per route, found ${sampled.length} sheet(s).`)
  }
}
/** Splits the layered sheet. */
const layeredPass = (options: { shared?: boolean; announced?: boolean } = {}) =>
  splitPass(splitSession({ ...options, of: layeredAtoms }), false, SPLIT_LAYERED)
// Route 1's atom 5, which route 0 names too, sets `border-top`, and atom 6 beside it `border-color`.
// Where the first stays in the entry sheet so does the second, and where it goes to both routes both do.
const held = `.${esc(routeAtoms(1, layeredAtoms)[6]!)}{`
const holding = async (options: { shared?: boolean; announced?: boolean }) =>
  Object.values((await layeredPass(options)()) as Record<string, { fileName?: string; source?: string }>)
    .filter(({ fileName, source }) => fileName?.endsWith('.css') && source?.includes(held))
    .map(({ fileName }) => /route-\d+/.exec(fileName!)?.[0] ?? 'entry')
    .join(' ')
const found = [await holding({}), await holding({ shared: true }), await holding({ shared: true, announced: true })]
if (found.join() !== 'route-1,entry,route-0 route-1') {
  throw new Error(`Expected an atom to go where the one it competes with goes, found it in ${found.join()}.`)
}

const benchOptions = { iterations: 30, warmupIterations: 10, time: 1000 }

describe('early output pass, 3,000 atoms', () => {
  bench(
    'control: parse sheet only',
    () => {
      postcss.parse(SHEET)
    },
    benchOptions,
  )

  bench(
    'prune only',
    () => {
      pruneStaticCss(SHEET, session, { requiredClasses })
    },
    benchOptions,
  )

  bench(
    'prune, the used atoms reached through 400 compounds',
    () => {
      pruneStaticCss(SHEET, compounded, { requiredClasses: compoundedRequired })
    },
    benchOptions,
  )

  bench(
    'prune, the same with every selector naming its atom twice',
    () => {
      pruneStaticCss(DOUBLED, compounded, { requiredClasses: compoundedRequired })
    },
    benchOptions,
  )

  bench(
    'prune, the same with every selector naming its atom on two elements',
    () => {
      pruneStaticCss(ADJACENT, compounded, { requiredClasses: compoundedRequired })
    },
    benchOptions,
  )

  bench(
    'prune, the same in sublayers, where they merge',
    () => {
      pruneStaticCss(LAYERED, compounded, { requiredClasses: compoundedRequired })
    },
    benchOptions,
  )

  bench(
    'prune, the same with elements carrying each atom too',
    () => {
      pruneStaticCss(LAYERED, carried, { requiredClasses: carriedRequired })
    },
    benchOptions,
  )

  bench(
    "prune, the same in sublayers with a rule between each compound's rules setting a value of theirs",
    () => {
      pruneStaticCss(RIVALLED, compounded, { requiredClasses: compoundedRequired })
    },
    benchOptions,
  )

  bench(
    'a sheet the environment writes',
    async () => {
      await pass(environments.client)
    },
    benchOptions,
  )

  bench(
    'a copy the environment discards',
    async () => {
      await pass(environments.ssr)
    },
    benchOptions,
  )

  const split = splitPass(splitSession())
  bench(
    `a sheet split across ${ROUTES} lazy chunks`,
    async () => {
      await split()
    },
    benchOptions,
  )

  const joined = splitPass(splitSession({ joined: true }))
  bench(
    `the same split, ${ROUTES * 20} atoms joined at runtime`,
    async () => {
      await joined()
    },
    benchOptions,
  )

  const pages = splitPass(splitSession(), true)
  bench(
    `the same split, each route a page entry importing the sheet's chunk`,
    async () => {
      await pages()
    },
    benchOptions,
  )

  const layered = layeredPass()
  bench(
    `the same split of a sheet in layers`,
    async () => {
      await layered()
    },
    benchOptions,
  )

  const shared = layeredPass({ shared: true })
  bench(
    `the same in layers, each class string naming an atom another route writes too`,
    async () => {
      await shared()
    },
    benchOptions,
  )

  const copies = layeredPass({ shared: true, announced: true })
  bench(
    `the same where only browsers render the pages, that atom copied to both routes`,
    async () => {
      await copies()
    },
    benchOptions,
  )
})
