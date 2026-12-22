import { esc } from '@bamboocss/shared'
import type { SplitPlan } from '../src/split-plan'
import type { SplitStaticCssResult } from '../src/split-static-css'
import { createStaticCompilationSession } from '../src/static-session'

/**
 * A plan sending the rules of each class to the chunks named, and what `planSplit` reads off the
 * modules besides: the class strings elements carry, the classes a `cx()` joins with one passed in at
 * runtime, and the compounds registered with it. Rules that have to stand together go to every chunk
 * any of them does.
 */
export const planOf = (
  owners: Iterable<readonly [className: string, chunks: string | readonly string[]]>,
  {
    together = [],
    joined = [],
    registered = [],
  }: { together?: Iterable<string>; joined?: Iterable<string>; registered?: Iterable<string> } = {},
): SplitPlan => ({
  destinations: new Map([...owners].map(([className, chunks]) => [className, [chunks].flat()])),
  combine: (lists) => [...new Set(lists.flat())].sort(),
  together,
  joined: new Set(joined),
  registered: new Set(registered),
})

/** A session holding `classNames` as classes of ours, for the ones no colon says it of. */
export const sessionHolding = (classNames: Iterable<string>) => {
  const session = createStaticCompilationSession()
  for (const className of classNames) session.prunableClasses.add(esc(className))
  return session
}

/** The classes whose rules a split moved, escape-free. */
export const movedClasses = ({ moved }: Pick<SplitStaticCssResult, 'moved'>) =>
  new Set([...moved.values()].map(({ className }) => className))

export const permutations = <T>(items: readonly T[]): T[][] =>
  items.length < 2
    ? [[...items]]
    : items.flatMap((item, at) => permutations(items.filter((_, each) => each !== at)).map((rest) => [item, ...rest]))
