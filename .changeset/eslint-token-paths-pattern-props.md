---
'@bamboocss/eslint-plugin': patch
'@bamboocss/token-dictionary': patch
---

`no-invalid-token-paths` reports more of what fails the build, in the editor:

- The retired spellings `{colors.red.300}` and `token(spacing.4, 4px)`, in the sentence the build fails with. Tests had
  pinned both as valid.
- A `token()` reference in a pattern's own prop, `grid({ gap: 'calc(token(sizes.nope) + 2px)' })`, which the rule
  skipped. The value is still not judged against the CSS property the prop shares a name with.
- A string a style reads from a `const` declared in the same file, `boxShadow: ring`, reported where the style reads it.

`no-physical-properties`, `no-margin-properties`, `prefer-composite-properties` and `prefer-unified-property-style` no
longer treat a prop a custom pattern declares as a style: `left` in a pattern that reads `left`, whose suggested rename
would stop it reaching the pattern, or its `ml` beside a `margin`. `prefer-token` no longer suggests a deprecated token:
where an alias kept for compatibility holds its successor's value, it suggests the successor, and a value only a
deprecated token holds is not reported.
