import { EVERY_PROPERTY, propertiesCompete, propertyFootprint, selectorPlace } from '@bamboocss/core'
import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { bare } from './class-name'
import { nestUtilityLayers, readUtilityLayers } from './layer-tree'
import { CLASS_TOKEN, SAME_ELEMENT, requiredClass } from './prune-static-css'
import type { SplitPlan } from './split-plan'
import type { MovedRules, StaticCompilationSession } from './static-session'

export interface SplitStaticCssResult {
  /** The entry sheet with the rules that moved taken out. */
  css: string
  /** One sheet per chunk, keyed as the plan names them. */
  chunks: Map<string, string>
  /** What moved, by unit, for a prune of the sheet from its source again to take out as well. @see unitOf */
  moved: ReadonlyMap<string, MovedRules>
}

/**
 * The rules of one class that can compete with the same others, which move together: those of one
 * layer, as specific as each other and styling the same part of an element. A class has a unit for
 * each, so one rule whose order against another class's decides something holds back no other.
 */
const unitOf = (className: string, layer: string, place: string) => `${className}\0${layer}\0${place}`

/** The class a unit's rules are for. @see unitOf */
const classOfUnit = (unit: string) => unit.slice(0, unit.indexOf('\0'))

/** Reaches an element any number of others can carry the class for: an ancestor, an earlier sibling. */
const ANYWHERE = '*'

/** What a selector asks of the page, read with the class it is for written `&`. */
interface Template {
  /** Where its declarations meet others in the cascade. @see selectorPlace */
  place: string
  /**
   * How it gets from the element carrying the class to the one it styles: `''` where they are one, the
   * combinators where they lead from no other, `>` or `+>`, and `ANYWHERE` where several could.
   */
  reach: string
  /** The tags of the element it styles, or `undefined` where it can have any. */
  tags: ReadonlySet<string> | undefined
  /** Whether it matches nothing where no element carries the class, so that its rule can go where the class does. */
  required: boolean
}

/** A class no sheet writes, standing for the one a template is read for. */
const SLOT = 'bamboo-split-slot'

/** The tags the last compound of `selector` allows, by its type selector or an `:is()` of several. */
const tagsOf = (selector: selectorParser.Selector): ReadonlySet<string> | undefined => {
  let tags: ReadonlySet<string> | undefined
  for (const node of selector.nodes) {
    if (selectorParser.isCombinator(node)) tags = undefined
    else if (selectorParser.isTag(node)) tags = new Set([node.value.toLowerCase()])
    else if (!tags && selectorParser.isPseudo(node) && /^:(?:is|where)$/i.test(node.value)) {
      const each = node.nodes.map(tagsOf)
      if (each.length && each.every((some) => some)) tags = new Set(each.flatMap((some) => [...some!]))
    }
  }
  return tags
}

/** How `slot` leads to the element its selector styles. @see Template.reach */
const reachOf = (slot: selectorParser.Node) => {
  let reach = ''
  for (let node = slot; ; ) {
    const within = node.parent!
    for (const next of within.nodes.slice(within.nodes.indexOf(node as never) + 1)) {
      if (!selectorParser.isCombinator(next)) continue
      const combinator = next.value.trim()
      if (combinator !== '>' && combinator !== '+') return ANYWHERE
      reach += combinator
    }
    const outer = within.parent!
    if (selectorParser.isRoot(outer)) return reach
    if (!selectorParser.isPseudo(outer) || !SAME_ELEMENT.has(outer.value.toLowerCase())) return ANYWHERE
    node = outer
  }
}

const templates = new Map<string, Template>()
const readTemplate = (template: string): Template => {
  let read = templates.get(template)
  if (read) return read
  const written = template.replaceAll('&', `.${SLOT}`)
  const slots: selectorParser.Node[] = []
  let tags: Template['tags']
  try {
    const root = selectorParser().astSync(written)
    root.walkClasses((node) => {
      if (node.value === SLOT) slots.push(node)
    })
    tags = tagsOf(root.first)
  } catch {
    // An authored selector the parser cannot read is taken to match anywhere, and stays where it is.
  }
  const reaches = slots.filter((slot) => requiredClass(slot)).map(reachOf)
  read = {
    place: selectorPlace(written),
    // Each place the class is named at has to hold, so the one saying the most of where it is does.
    reach: reaches.includes('') ? '' : (reaches.find((reach) => reach !== ANYWHERE) ?? ANYWHERE),
    tags,
    required: reaches.length > 0,
  }
  if (templates.size > 4096) templates.clear()
  templates.set(template, read)
  return read
}

/** A selector of a utility rule. */
interface Selector {
  selector: string
  place: string
  tags: Template['tags']
  /** The classes of ours it names, escape-free, and how each reaches the element styled; `''` for none. */
  carriers: ReadonlyArray<{ className: string; reach: string }>
  /** What it moves with, where it is for one class of ours and nothing keeps it. @see unitOf */
  unit: string | undefined
}

// Distinct from every utility sublayer, even when the configured layer names change.
const COMPONENT_LAYER = '@recipes'

const utilityKey = (name: string) => (name.includes(':') ? name.slice(0, name.indexOf(':')) : undefined)

// Within one recipe invocation, an element gets at most one class per
// position. Two different ancestors may each style the same descendant,
// so that proof applies only to the element carrying the class itself.
// See componentClass in core for the position encoded in a recipe name.
const recipePosition = (name: string, reach: string) =>
  reach === '' ? /(?:^|-)_r-([a-z0-9]+)-[a-z0-9]{11}$/.exec(name)?.[1] : undefined

/** Read compiled selectors and the layers they stand in. */
const createReader = (session: StaticCompilationSession) => {
  const prunable = new Set([...session.prunableClasses].map(bare))

  /**
   * The utility sublayer, an empty string for utilities themselves, or COMPONENT_LAYER
   * for recipe rules. Other layers stay outside the split.
   */
  const layers = new Map<postcss.Node, string | undefined>()
  const layerOf = (container: postcss.Node | undefined): string | undefined => {
    if (container?.type !== 'atrule') return undefined
    if (layers.has(container)) return layers.get(container)
    const { name, params, parent } = container as postcss.AtRule
    let layer = layerOf(parent as postcss.Node | undefined)
    if (name === 'layer' && !layer) {
      if (layer === '') layer = params
      else if (params === session.utilityLayer) layer = ''
      else if (params === session.recipeLayer) layer = COMPONENT_LAYER
    }
    layers.set(container, layer)
    return layer
  }

  /**
   * An atom's name holds a colon, which is how the runtime `cx` tells one from a class written by
   * hand. Any other class is part of the condition, as `.dark` is.
   */
  const isOurs = (className: string) => className.includes(':') || prunable.has(className)

  const readSelector = (selector: string, layer: string): Selector => {
    const own: string[] = []
    const written = selector.trim()
    const template = written.replace(CLASS_TOKEN, (token, name: string) => {
      const className = bare(name)
      if (!isOurs(className)) return token
      if (!own.includes(className)) own.push(className)
      return '&'
    })
    const { place, reach, tags, required } = readTemplate(template)
    const [className = ''] = own
    if (own.length < 2) {
      const unit = className && required ? unitOf(className, layer, place) : undefined
      return { selector, place, tags, carriers: [{ className, reach }], unit }
    }
    // Several, each at a place of its own.
    const carriers = own.map((mine) => {
      const alone = written.replace(CLASS_TOKEN, (token, name: string) => (bare(name) === mine ? '&' : token))
      return { className: mine, reach: readTemplate(alone).reach }
    })
    return { selector, place, tags, carriers, unit: undefined }
  }

  return {
    /** Each compiled rule of `root`, with its layer and its selectors. */
    walk(root: postcss.Root, visit: (rule: postcss.Rule, layer: string, selectors: Selector[]) => void) {
      root.walkRules((rule) => {
        const layer = layerOf(rule.parent as postcss.Node | undefined)
        if (layer === undefined) return
        const selectors = rule.selector.includes(',') ? rule.selectors : [rule.selector]
        visit(
          rule,
          layer,
          selectors.map((selector) => readSelector(selector, layer)),
        )
      })
    },
  }
}

type Reader = ReturnType<typeof createReader>

/** One declaration a selector makes, for a class or for none. */
interface Setting {
  /** Escape-free, or `''` for a rule naming no class of ours. */
  className: string
  /** The node of its unit in the union, or `STAYS`. */
  node: number
  /** The merge key behind it, or `undefined` where it is not known. */
  key: string | undefined
  property: string
  /** `property:value`: two that are the same decide nothing between them. */
  declaration: string
  /** The layer, place and importance it is set at. Order is between two set at one. */
  at: string
  reach: string
  tags: Template['tags']
}

/** The node standing for every rule that stays in the entry sheet, whose order there is one thing. */
const STAYS = 0

/** Nodes joined into groups. */
const createUnion = () => {
  const parents = [STAYS]
  const find = (node: number) => {
    let root = node
    while (parents[root] !== root) root = parents[root]!
    while (parents[node] !== root) {
      const next = parents[node]!
      parents[node] = root
      node = next
    }
    return root
  }
  return {
    add: () => parents.push(parents.length) - 1,
    find,
    unite(a: number, b: number) {
      parents[find(a)] = find(b)
    },
  }
}

/** The pairs of `properties` that compete, each once, other than with itself. @see propertyFootprint */
const competingPairs = (properties: readonly string[]) => {
  const pairs: Array<[string, string]> = []
  if (properties.length < 2) return pairs
  const writing = new Map<string, string[]>()
  const before: string[] = []
  const resetting: string[] = []
  for (const property of properties) {
    const { reads, writes } = propertyFootprint(property)
    // Of two properties, each reads what the other writes or neither does, so one way round will do.
    const met = new Set(writes.includes(EVERY_PROPERTY) ? before : resetting)
    for (const key of reads) for (const other of writing.get(key) ?? []) met.add(other)
    for (const other of met) pairs.push([other, property])
    before.push(property)
    if (writes.includes(EVERY_PROPERTY)) resetting.push(property)
    for (const key of writes) {
      const writers = writing.get(key)
      if (writers) writers.push(property)
      else writing.set(key, [property])
    }
  }
  return pairs
}

/** Settings through one merge key saying one thing, which decide nothing between them. */
interface Alike {
  settings: Setting[]
  /** Those of a class a `cx()` joins with one passed in at runtime. */
  open: Setting[]
}

/**
 * Join the nodes of `settings` whose order in the sheet can decide what an element is given.
 *
 * Layers rank rules of different specificity, condition and priority, and core gives two properties
 * that set one value layers of their own, so wherever such rules are written the same one wins. What
 * is left to order is two rules of one layer as specific as each other, setting one value to
 * different things: important declarations, which share a layer; conditions that style objects write
 * in both orders (`Layers.orderTiedSublayers`); and one property under one condition that reaches
 * another element, `& svg`, where two ancestors of it can each carry a class. Two sheets have no order
 * a build can count on, as caching, preload and the routes a visitor opens decide it, so such rules
 * have to stand in the same sheets.
 *
 * They only decide something where both can apply to one element:
 *
 * - Reached from one element, the one carrying both classes, they do where the compiler wrote the two
 *   on one element, or where a `cx()` joins one with a class passed in at runtime. Not two classes of
 *   one merge key, as nothing leaves both on an element: a string is merged as it is compiled, and `cx`
 *   merges what it joins.
 * - Reached any other way, each class can be on an element of its own, and they always can, but where
 *   the tags they style differ.
 */
const uniteTies = (
  /** By what they are set at, and then by property. */
  settings: ReadonlyMap<string, ReadonlyMap<string, readonly Setting[]>>,
  { together, joined }: SplitPlan,
  unite: (a: number, b: number) => void,
) => {
  /** Join settings each of which can reach an element from one that carries no other's class. */
  const uniteFar = (each: readonly Setting[]) => {
    const tags = new Set(each.flatMap((setting) => (setting.tags ? [...setting.tags] : [])))
    for (const tag of tags.size ? tags : [undefined]) {
      const meeting = tag === undefined ? each : each.filter((setting) => !setting.tags || setting.tags.has(tag))
      const first = meeting[0]
      if (!first || meeting.every(({ declaration }) => declaration === first.declaration)) continue
      for (const { node } of meeting) unite(first.node, node)
    }
  }

  /** Settings of one property by how they reach their element, then by merge key and by what they say. */
  const byReach = (each: readonly Setting[]) => {
    const reaches = new Map<string, Map<string | undefined, Map<string, Alike>>>()
    for (const setting of each) {
      const { reach, key, declaration, className } = setting
      const keys = reaches.get(reach) ?? reaches.set(reach, new Map()).get(reach)!
      const alikes = keys.get(key) ?? keys.set(key, new Map()).get(key)!
      const alike = alikes.get(declaration) ?? alikes.set(declaration, { settings: [], open: [] }).get(declaration)!
      alike.settings.push(setting)
      if (joined.has(className)) alike.open.push(setting)
    }
    return reaches
  }

  /** Whether order decides between two settings of one property, or of two that compete. */
  const decides = (a: Setting, b: Setting) =>
    a.declaration !== b.declaration && (a.key === undefined || b.key === undefined || a.key !== b.key)

  const united = new Set<readonly Setting[]>()
  /** Each of `open` can be joined with any of `passed`, which makes them all one group. */
  const uniteJoined = (open: readonly Setting[], passed: readonly Setting[]) => {
    if (!open.length || !passed.length) return
    for (const each of [open, passed]) {
      if (united.has(each)) continue
      united.add(each)
      for (const { node } of each) unite(each[0]!.node, node)
    }
    unite(open[0]!.node, passed[0]!.node)
  }
  /** By class, its settings that order decides between and others, were one element to carry both classes. */
  const contested = new Map<string, Set<Setting>>()
  const contest = ({ settings }: Alike) => {
    if (contested.get(settings[0]!.className)?.has(settings[0]!)) return
    for (const setting of settings) {
      const known = contested.get(setting.className)
      if (known) known.add(setting)
      else contested.set(setting.className, new Set([setting]))
    }
  }
  const meet = (a: Alike, b: Alike) => {
    if (!decides(a.settings[0]!, b.settings[0]!)) return
    uniteJoined(a.open, b.settings)
    uniteJoined(b.open, a.settings)
    contest(a)
    contest(b)
  }

  for (const byProperty of settings.values()) {
    const read = new Map([...byProperty].map(([property, each]) => [property, byReach(each)]))
    for (const [property, reaches] of read) {
      if (reaches.size > 1 || reaches.has(ANYWHERE)) uniteFar(byProperty.get(property)!)
      for (const [reach, keys] of reaches) {
        if (reach === ANYWHERE) continue
        // A property has thousands of values, nearly all through one key, and those never meet.
        const before: Alike[] = []
        for (const [key, alikes] of keys) {
          const own = [...alikes.values()]
          own.forEach((alike, index) => {
            for (const other of before) meet(alike, other)
            if (key === undefined) for (let next = index + 1; next < own.length; next++) meet(alike, own[next]!)
          })
          before.push(...own)
        }
      }
    }
    for (const [mine, theirs] of competingPairs([...byProperty.keys()])) {
      const [reaches, others] = [read.get(mine)!, read.get(theirs)!]
      if (new Set([...reaches.keys(), ...others.keys()]).size > 1 || reaches.has(ANYWHERE)) {
        uniteFar([...byProperty.get(mine)!, ...byProperty.get(theirs)!])
      }
      for (const [reach, keys] of reaches) {
        if (reach === ANYWHERE) continue
        for (const [key, alikes] of keys) {
          for (const [otherKey, against] of others.get(reach) ?? []) {
            if (key !== undefined && key === otherKey) continue
            for (const alike of alikes.values()) for (const other of against.values()) meet(alike, other)
          }
        }
      }
    }
  }
  if (!contested.size) return

  for (const classNames of together) {
    const meeting = new Map<string, Setting[]>()
    for (const token of classNames.split(' ')) {
      const className = bare(token)
      for (const setting of contested.get(className) ?? []) {
        const at = `${setting.at}\0${setting.reach}`
        const met = meeting.get(at) ?? meeting.set(at, []).get(at)!
        for (const other of met) {
          if (decides(setting, other) && competes(setting.property, other.property)) {
            unite(setting.node, other.node)
          }
        }
        met.push(setting)
      }
    }
  }
}

/** `propertiesCompete`, by the two names in either order. */
const competition = new Map<string, boolean>()
const competes = (a: string, b: string) => {
  if (a === b) return true
  const key = a < b ? `${a}\0${b}` : `${b}\0${a}`
  let known = competition.get(key)
  if (known === undefined) competition.set(key, (known = propertiesCompete(a, b)))
  return known
}

/**
 * The chunks each unit goes to: those the plan gives its class, and with it every unit whose order
 * against it decides something, in every sheet any of them goes to. None for one that stays.
 */
const placeUnits = (root: postcss.Root, plan: SplitPlan, reader: Reader) => {
  const union = createUnion()
  /** The node of each unit with somewhere to go. */
  const nodes = new Map<string, number>()
  const broad = new Set<string>()
  const nodeOf = (unit: string | undefined, reachesOther: boolean) => {
    if (unit === undefined) return STAYS
    const name = classOfUnit(unit)
    if (!plan.destinations.has(name) && !plan.broadDestinations?.has(name)) return STAYS
    if (reachesOther) broad.add(unit)
    let node = nodes.get(unit)
    if (node === undefined) nodes.set(unit, (node = union.add()))
    return node
  }

  const settings = new Map<string, Map<string, Setting[]>>()
  reader.walk(root, (rule, layer, selectors) => {
    const declarations = rule.nodes.filter((node): node is postcss.Declaration => node.type === 'decl')
    for (const { place, tags, carriers, unit } of selectors) {
      const node = nodeOf(unit, carriers[0]!.reach !== '')
      for (const { prop, value, important } of declarations) {
        const property = prop.toLowerCase()
        const at = `${layer}\0${place}${important ? '!' : ''}`
        const byProperty = settings.get(at) ?? settings.set(at, new Map()).get(at)!
        const each = byProperty.get(property) ?? byProperty.set(property, []).get(property)!
        const declaration = `${property}:${value}`
        for (const { className, reach } of carriers) {
          const key = layer === COMPONENT_LAYER ? recipePosition(className, reach) : utilityKey(className)
          each.push({ className, node, key, property, declaration, at, reach, tags })
        }
      }
    }
  })
  uniteTies(settings, plan, union.unite)

  const groups = new Map<number, string[]>()
  for (const [unit, node] of nodes) {
    const at = union.find(node)
    const group = groups.get(at)
    if (group) group.push(unit)
    else groups.set(at, [unit])
  }
  const stays = union.find(STAYS)
  const placed = new Map<string, MovedRules>()
  for (const [at, together] of groups) {
    if (at === stays) continue
    // Decide after tying competitors. Their union may cover more pages than any one class.
    const reachesOther = together.some((unit) => broad.has(unit))
    const lists = together.map((unit) => {
      const name = classOfUnit(unit)
      return plan.destinations.get(name) ?? (reachesOther ? plan.broadDestinations?.get(name) : undefined)
    })
    if (!lists.every((list) => list !== undefined)) continue
    const chunks = plan.combine(lists, reachesOther)
    if (chunks) for (const unit of together) placed.set(unit, { className: classOfUnit(unit), chunks, together })
  }
  return placed
}

type Ancestor = Pick<postcss.AtRule, 'name' | 'params' | 'raws'>

/** The at-rules a rule sits under, outermost first. */
const ancestryOf = (rule: postcss.Rule) => {
  const chain: Ancestor[] = []
  let parent = rule.parent as postcss.Node | undefined
  while (parent && parent.type !== 'root') {
    if (parent.type === 'atrule') chain.unshift(parent as postcss.AtRule)
    parent = parent.parent as postcss.Node | undefined
  }
  return chain
}

/**
 * The container in `root` under the same at-rule chain, created where absent, and laid out as those
 * are. A layer is one wherever its blocks are written, but a condition written again after other rules
 * is written again here, or its rules would go before those.
 */
const containerFor = (root: postcss.Root, chain: readonly Ancestor[]) => {
  let container: postcss.Container = root
  for (const { name, params, raws } of chain) {
    const isSame = (node: postcss.ChildNode): node is postcss.AtRule =>
      node.type === 'atrule' && node.name === name && node.params === params
    const last = container.nodes?.at(-1)
    let next = last && isSame(last) ? last : name === 'layer' ? container.nodes?.find(isSame) : undefined
    if (!next) {
      next = postcss.atRule({ name, params, raws: { ...raws }, nodes: [] })
      container.append(next)
    }
    container = next
  }
  return container
}

/** Take the units of `placed` out of a parsed entry sheet, into a sheet of each of their chunks. */
const takeOut = (
  root: postcss.Root,
  session: StaticCompilationSession,
  reader: Reader,
  /** The sublayers in the order the browser gives them. @see readUtilityLayers */
  sublayers: readonly string[],
  placed: ReadonlyMap<string, Pick<MovedRules, 'chunks'>>,
) => {
  /**
   * The layers the utilities sit among, in the order the browser gives them: first appearance,
   * statement or block. Read before anything moves, while every block is still in place.
   * LightningCSS leaves a statement only for a layer with no block, and the rest as block order.
   */
  const layers = new Set<string>()
  for (const node of root.nodes) {
    if (node.type !== 'atrule' || (node as postcss.AtRule).name !== 'layer') continue
    for (const name of (node as postcss.AtRule).params.split(',')) if (name.trim()) layers.add(name.trim())
  }

  let order: postcss.AtRule | undefined
  /** The first block of the utilities layer, which a rebuilt statement opens. */
  let opening: postcss.AtRule | undefined
  root.walkAtRules('layer', (atRule) => {
    const parent = atRule.parent
    if (parent?.type !== 'atrule' || (parent as postcss.AtRule).params !== session.utilityLayer) {
      if (atRule.nodes && atRule.params === session.utilityLayer) opening ??= atRule
      return
    }
    if (!atRule.nodes) order ??= atRule
  })

  const roots = new Map<string, postcss.Root>()
  const rootFor = (chunk: string) => {
    let chunkRoot = roots.get(chunk)
    if (!chunkRoot) {
      chunkRoot = postcss.root()
      roots.set(chunk, chunkRoot)
    }
    return chunkRoot
  }
  /** The units a selector was taken out for. */
  const taken = new Set<string>()
  reader.walk(root, (rule, _layer, selectors) => {
    const kept: string[] = []
    const leaving = new Map<string, string[]>()
    for (const { selector, unit } of selectors) {
      const rules = unit === undefined ? undefined : placed.get(unit)
      if (!rules) {
        kept.push(selector)
        continue
      }
      taken.add(unit!)
      for (const chunk of rules.chunks) {
        const mine = leaving.get(chunk)
        if (mine) mine.push(selector)
        else leaving.set(chunk, [selector])
      }
    }
    if (kept.length === selectors.length) return

    const chain = leaving.size ? ancestryOf(rule) : []
    for (const [chunk, own] of leaving) containerFor(rootFor(chunk), chain).append(rule.clone({ selectors: own }))
    if (kept.length) rule.selectors = kept
    else rule.remove()
  })

  // A minifier may have folded the statement into the order of the blocks. LightningCSS does,
  // and it is Vite 8's default CSS minifier: within one sheet the blocks say the same thing,
  // but across two they say nothing. The entry no longer places the sublayers that moved out,
  // so a chunk sheet parsed after it appends them last, and a lower breakpoint then beats a
  // higher one. So the statement is rebuilt from the order the blocks gave and written into
  // the entry as well as every chunk. It goes in before emptied wrappers are removed, so the
  // block it opens is not dropped for having lost its rules.
  if (taken.size && opening && sublayers.length) {
    const ordered = sublayers.join(',')
    if (order?.params.replace(/\s/g, '') !== ordered) {
      order = postcss.atRule({ name: 'layer', params: ordered })
      opening.prepend(order)
    }
  }

  // Removing the last rule from a condition or layer should remove its wrappers as well.
  let removed = true
  while (removed) {
    removed = false
    root.walkAtRules((atRule) => {
      if (atRule.nodes?.length !== 0) return
      // A minifier can replace the order statement with block order. If the last
      // component moves, keep its place before utilities when the entry loads first.
      if (atRule.parent === root && atRule.name === 'layer' && atRule.params === session.recipeLayer) {
        atRule.replaceWith(postcss.atRule({ name: 'layer', params: session.recipeLayer }))
        return
      }
      atRule.remove()
      removed = true
    })
  }

  if (session.nestsLayers) nestUtilityLayers(root, session.utilityLayer, sublayers)

  const chunks = new Map<string, string>()
  for (const [chunk, chunkRoot] of roots) {
    if (session.nestsLayers) nestUtilityLayers(chunkRoot, session.utilityLayer, sublayers)
    else if (order) {
      const utilities = chunkRoot.nodes.find(
        (node): node is postcss.AtRule =>
          node.type === 'atrule' &&
          (node as postcss.AtRule).name === 'layer' &&
          (node as postcss.AtRule).params === session.utilityLayer,
      )
      utilities?.prepend(order.clone())
    }
    // And before the utilities, the layers around them. A chunk sheet the document parses before
    // the entry — a server can render its link first, a cache can deliver it first — would
    // otherwise declare `utilities` first, below the reset, base and tokens the entry declares
    // after it, and preflight and global styles would beat every utility on the page.
    if (layers.size > 1) chunkRoot.prepend(postcss.atRule({ name: 'layer', params: [...layers].join(',') }))
    chunks.set(chunk, chunkRoot.toString())
  }

  return { css: root.toString(), chunks, taken }
}

/**
 * Move the utility rules of the classes `plan` sends to chunks into sheets of those chunks.
 *
 * Reads the finished entry sheet — pruned, sublayered, minified or not — and walks its utility rules.
 * A selector is for the one class of ours it names; any other class in it, one written by hand, is
 * part of its condition, as `.dark` is. It goes to a sheet of each of that class's chunks, under the
 * same at-rule chain: the utilities layer, its sublayer, any media or container query. A rule with
 * several selectors is split per selector, since a merged rule's members can belong to different
 * chunks. What stays: a selector of a class with no destination, one naming several of ours, and one
 * that can match where no element carries the class, as `:not()` does.
 *
 * Rules whose order against each other can decide something stand together, in every sheet any of them
 * goes to, or stay (`uniteTies`). Each of those sheets has them all in the order they were, so the last
 * to arrive decides as the one sheet did, whichever it is.
 *
 * Each chunk sheet opens with the entry's layer order and its sublayer order statement, so
 * whichever sheet the document happens to parse first establishes the same order. That is what
 * makes the split safe at all: precedence lives in the layers and sublayers, not in where a rule
 * sits. Where a minifier removed a statement, it is rebuilt from the order of the blocks — the
 * sublayers' in the entry too, since the entry no longer holds every block that placed them.
 *
 * Where the sublayers are written as a tree (`nestsLayers`), each sheet says their order as far as
 * the last one it uses, at each level, in place of that statement. @see layer-tree.ts
 */
export const splitStaticCss = (
  css: string,
  session: StaticCompilationSession,
  plan: SplitPlan,
  /**
   * The rules the sheet can still be given, by environments that compile after it is written: order
   * can decide against those too, and what a chunk's sheet holds is settled here. @see reachableRules
   */
  whole?: postcss.Root,
): SplitStaticCssResult => {
  if ((!plan.destinations.size && !plan.broadDestinations?.size) || !css.includes('--made-with-bamboo')) {
    return { css, chunks: new Map(), moved: new Map() }
  }
  const root = postcss.parse(css)
  const sublayers = readUtilityLayers(root, session.utilityLayer)
  const reader = createReader(session)
  const placed = placeUnits(whole ?? root, plan, reader)
  const { taken, ...sheets } = takeOut(root, session, reader, sublayers, placed)
  return { ...sheets, moved: new Map([...placed].filter(([unit]) => taken.has(unit))) }
}

/** An entry sheet pruned from its source again, less the rules its split moved into sheets of chunks. */
export const withoutMoved = (
  css: string,
  session: StaticCompilationSession,
  moved: SplitStaticCssResult['moved'],
): string => {
  if (!moved.size) return css
  const root = postcss.parse(css)
  const sublayers = readUtilityLayers(root, session.utilityLayer)
  const nowhere = new Map([...moved.keys()].map((unit) => [unit, { chunks: [] }]))
  return takeOut(root, session, createReader(session), sublayers, nowhere).css
}
