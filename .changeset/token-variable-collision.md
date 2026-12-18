---
'@bamboocss/token-dictionary': patch
'@bamboocss/shared': patch
---

The build fails when two token paths declare one CSS variable with different values. A variable's readable name is the
path dash-cased, so `colors.text.neutralMain`, `colors.text.neutral-main` and `colors.text.neutral.main` all declare
`--colors-text-neutral-main`. Only one declaration survived, and every reference to the other token silently rendered
its value. The error names the variable, both paths and both values, and the condition they disagree under.

- Equal values still pass, which is how an alias kept for compatibility is written.
- A condition only one of the two declares still applies to both.
- An alias written as a `token()` reference to the other path is refused: it expands to the variable the two share, so
  where its declaration survived, the variable referred to itself and both tokens broke.
