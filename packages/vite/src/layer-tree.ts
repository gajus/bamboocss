import postcss from 'postcss'

/**
 * The layers inside the utilities, in the two forms a sheet writes them in.
 *
 * Core writes them side by side, named by their position, `u0` to `u538` in a production app's sheet,
 * behind a statement listing every one of them. An application's build leaves the first nine there and
 * writes the others as a tree inside the tenth, nine to a layer: position 92 is `u9.b.a.c`.
 *
 *   `@layer utilities{@layer u0,…,u9;@layer u9{@layer a,b;@layer b{@layer a{@layer a,b,c;@layer c{…}}}}}`
 *
 * Chrome finds a layer by name among its siblings one at a time, as it reads each rule's layer and
 * again as it orders the layers of every sheet, which it does each time one is added. And a chunk's
 * sheet has to say every layer before the ones it uses, for a document that reads it first: 2,605
 * bytes of that app's median 3,363, for the five layers such a sheet uses.
 *
 * A layer's place in the tree is read off its name, never off where it stands in a list, and each
 * level lists its layers as far as the last the sheet uses. So of any two sheets, one says the start
 * of what the other does, at each level, and a document can read either first. That holds between a
 * tree and layers side by side too, whose first ten names are the same.
 *
 * Only the last step of a pass writes the tree, and each pass reads it back side by side, the form
 * the prune and the split work on: a framework can hand a pass a sheet an earlier one wrote, and an
 * application can import a sheet another build did.
 */
const WIDTH = 9
/** The layer holding the tree, by the name core gives the first position in it. */
const TREE = `u${WIDTH}`
/**
 * The path of a position's layer in the tree: nine to a layer at the lower two levels and as many as
 * there are at the first, so three levels hold any number. That app's 530 take seven at the first.
 */
const LEAF = /^u9\.([a-z]+)\.([a-i])\.([a-i])$/

/** The position core names a layer by, or undefined for `compositions`, the mixins', and `important`. */
const positionOf = (name: string) => (/^u\d+$/.test(name) ? Number(name.slice(1)) : undefined)
const isPosition = (name: string) => positionOf(name) !== undefined

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'
/** `a` to `z`, then `aa` to `zz`, as a spreadsheet names its columns. */
const nameAt = (index: number): string =>
  (index < LETTERS.length ? '' : nameAt(Math.floor(index / LETTERS.length) - 1)) + LETTERS[index % LETTERS.length]
const indexOf = (name: string) =>
  [...name].reduce((index, letter) => (index + 1) * LETTERS.length + LETTERS.indexOf(letter), -1)
/** The names of a level of the tree as far as `last`. */
const namesTo = (last: string) => Array.from({ length: indexOf(last) + 1 }, (_, index) => nameAt(index))

/** The layers a position's is inside, and its own. */
const pathOf = (position: number) => {
  if (position < WIDTH) return [`u${position}`]
  const at = position - WIDTH
  return [TREE, ...[Math.floor(at / WIDTH ** 2), Math.floor(at / WIDTH) % WIDTH, at % WIDTH].map(nameAt)]
}

/** The position whose layer is at `path` in a tree, or undefined where none is. @see pathOf */
const positionAt = (path: string) => {
  const names = LEAF.exec(path)?.slice(1)
  return names && names.reduce((at, name) => at * WIDTH + indexOf(name), 0) + WIDTH
}

/**
 * `names`, in the order a browser gives them, with every position up to `last` in place of theirs. A
 * layer that is no position stands before them all where one follows it, as `compositions` does, and
 * after them all otherwise, as `important` does.
 */
const withPositions = (names: readonly string[], last: number) => {
  const end = names.findLastIndex(isPosition) + 1
  return [
    ...names.slice(0, end).filter((name) => !isPosition(name)),
    ...Array.from({ length: last + 1 }, (_, position) => `u${position}`),
    ...names.slice(end),
  ]
}

/** The highest position of `names`, or -1. */
const lastOf = (names: readonly string[]) => Math.max(-1, ...names.map((name) => positionOf(name) ?? -1))

const isLayer = (node: postcss.ChildNode): node is postcss.AtRule => node.type === 'atrule' && node.name === 'layer'

const namesIn = (layer: postcss.AtRule) => layer.params.split(',').map((name) => name.trim())

/** A block of the layer `name`, laid out as `like` is, so a sheet no minifier reads stays readable. */
const blockOf = (name: string, nodes: readonly postcss.ChildNode[], like?: postcss.AtRule) => {
  const { before, between, after } = like?.raws ?? {}
  const block = postcss.atRule({ name: 'layer', params: name, raws: { before, between, after } })
  block.append([...nodes])
  return block
}

/** A statement of `names`, on a line of its own where `like` is. */
const statementOf = (names: readonly string[], like?: postcss.ChildNode) =>
  postcss.atRule({ name: 'layer', params: names.join(','), raws: { before: like?.raws.before } })

/**
 * Every block of the layer `layer`.
 *
 * One a minifier folded with the layer inside it, `@layer utilities.u0{…}`, is first written as the
 * blocks it stands for, `@layer utilities{@layer u0{…}}`. The browser reads both as the same layer.
 * esbuild, Vite's CSS minifier before Vite 8, folds a layer block holding nothing but one block of a
 * layer, which a sheet of one layer is once LightningCSS has dropped the statement ordering its
 * layers.
 */
const blocksOf = (container: postcss.Container, layer: string, blocks: postcss.AtRule[] = []) => {
  for (const node of container.nodes ?? []) {
    // Enters at-rules only: bamboo writes no layer block inside a rule, and a sheet is mostly rules.
    if (node.type !== 'atrule' || !node.nodes) continue
    if (isLayer(node) && node.params.startsWith(`${layer}.`)) {
      const inner = blockOf(node.params.slice(layer.length + 1), node.nodes)
      node.params = layer
      node.append(inner)
    }
    if (isLayer(node) && node.params === layer) blocks.push(node)
    else blocksOf(node, layer, blocks)
  }
  return blocks
}

/** The blocks holding the rules of a tree, each with its position, or undefined where `node` is no tree. */
const leavesOf = (node: postcss.ChildNode, above = ''): Array<[position: number, leaf: postcss.AtRule]> | undefined => {
  if (!isLayer(node) || !node.nodes) return undefined
  const path = above + node.params
  const position = positionAt(path)
  if (position !== undefined) return [[position, node]]
  const leaves: Array<[number, postcss.AtRule]> = []
  for (const child of node.nodes) {
    if (isLayer(child) && !child.nodes) continue
    const inner = leavesOf(child, `${path}.`)
    if (!inner) return undefined
    leaves.push(...inner)
  }
  return leaves.length ? leaves : undefined
}

/** Writes the tree in `utilities` side by side, as core does, where it holds one. */
const flatten = (utilities: postcss.AtRule) => {
  const names = new Set<string>()
  const positions: string[] = []
  const nodes: postcss.ChildNode[] = []
  for (const node of utilities.nodes!) {
    if (isLayer(node)) for (const name of namesIn(node)) names.add(name.split('.')[0]!)
    const leaves = leavesOf(node)
    for (const [position, leaf] of leaves ?? []) {
      leaf.params = `u${position}`
      positions.push(leaf.params)
      nodes.push(leaf)
    }
    if (!leaves && (!isLayer(node) || node.nodes)) nodes.push(node)
  }
  if (!positions.length) return
  // They stand where the tree does, which a statement can put before a layer whose block it follows.
  const flat = [...names].flatMap((name) => (name === TREE ? [name, ...positions] : name))
  utilities.removeAll()
  utilities.append([statementOf(withPositions(flat, lastOf(flat)), nodes[0]), ...nodes])
}

/**
 * Writes the layers inside `layer`, however the sheet has them, side by side as core does, and
 * returns their names in the order a browser gives them: first appearance, statement or block.
 */
export const readUtilityLayers = (root: postcss.Root, layer: string): string[] => {
  const names = new Set<string>()
  for (const utilities of blocksOf(root, layer)) {
    flatten(utilities)
    for (const node of utilities.nodes!) if (isLayer(node)) for (const name of namesIn(node)) names.add(name)
  }
  return [...names]
}

/**
 * `blocks`, in the order of `names`, behind a statement of the names as far as the last of theirs,
 * where one before it has no block to place it.
 */
const inOrder = (names: readonly string[], blocks: readonly postcss.AtRule[]) => {
  const own = new Set(blocks.map((block) => block.params))
  const listed = names.slice(0, names.findLastIndex((name) => own.has(name)) + 1)
  return listed.length > own.size ? [statementOf(listed, blocks[0]), ...blocks] : blocks
}

/** The blocks of one level of the tree over `leaves`, which come in order, each with its path. */
const treeOf = (leaves: ReadonlyArray<[path: string[], leaf: postcss.AtRule]>, depth = 0): postcss.AtRule[] =>
  [...Map.groupBy(leaves, ([path]) => path[depth]!)].map(([name, held]) => {
    const [path, leaf] = held[0]!
    if (path.length > depth + 1) {
      const inner = treeOf(held, depth + 1)
      return blockOf(name, inOrder(namesTo(inner.at(-1)!.params), inner), inner[0])
    }
    leaf.params = name
    return leaf
  })

/**
 * Writes the layers inside `layer`, which stand side by side, as a tree.
 *
 * `names` are theirs in order, as `readUtilityLayers` read them off the sheet before a rule was taken
 * out of it: the sheets a build writes have to agree on what stands before the first position, where
 * one of them can have lost the only rules in it.
 */
export const nestUtilityLayers = (root: postcss.Root, layer: string, names: readonly string[]) => {
  const tops = withPositions(names, Math.min(lastOf(names), WIDTH))
  for (const utilities of blocksOf(root, layer)) {
    const leaves = new Map<number, postcss.AtRule>()
    const beside: postcss.AtRule[] = []
    const rest: postcss.ChildNode[] = []
    for (const node of utilities.nodes!) {
      if (!isLayer(node)) {
        rest.push(node)
        continue
      }
      // A statement is written anew, where one is needed.
      if (!node.nodes) continue
      const position = positionOf(node.params)
      const twin = position === undefined ? undefined : leaves.get(position)
      if (twin) twin.append(node.nodes)
      else if (position === undefined) beside.push(node)
      else leaves.set(position, node)
    }
    const tree = treeOf([...leaves].sort(([a], [b]) => a - b).map(([position, leaf]) => [pathOf(position), leaf]))
    const blocks = [...beside, ...tree].sort((a, b) => tops.indexOf(a.params) - tops.indexOf(b.params))

    utilities.removeAll()
    // With nothing left in it, it still stands where it did among the layers around it, which a
    // chunk's sheet holding its rules cannot say to a document that reads this one first.
    if (blocks.length || rest.length) utilities.append([...inOrder(tops, blocks), ...rest])
    else utilities.replaceWith(statementOf([layer], utilities))
  }
}
