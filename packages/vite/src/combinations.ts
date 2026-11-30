/**
 * The most combinations of answers a `cx()` holding conditions is compiled to, per group of
 * conditions setting a property in common, and a `css()` call holding choices: the native analysis
 * bounds those by the same number, `MAX_COMBINATIONS`.
 *
 * A module of its own so the plugin's entry can name it in a diagnostic without loading the fold,
 * which it imports only on the first transform.
 *
 * Each is written out whole, as one arm of a ternary, so what the call compiles to doubles with each
 * independent condition: five are thirty-two. Past this, a `cx()` whose conditions set properties
 * apart is compiled in segments, one ternary per group, which this bounds each of (`factorCx` in
 * `fold.ts`). One that does not split so stays the runtime join it was written as, which the runtime
 * `cx` merges, the later argument winning, on every render.
 *
 * Only the combinations a value can reach are counted, and written: a condition the answers before
 * it on a path decide is not asked there (`FoldCondition`), so `size === 'sm'`, `size === 'lg'` and
 * `size === 'xl'` are four combinations, not eight.
 */
export const MAX_CX_COMBINATIONS = 32
