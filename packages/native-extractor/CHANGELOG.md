# @bamboocss/native-extractor

## 2.0.3

## 2.0.2

## 2.0.1

### Patch Changes

- d76b5b2: Bamboo can discard unreachable variants and compounds for literal ternaries and boolean comparisons. Recipes
  with a base and a single dynamic choice can reuse prepared class strings across renders. Route stylesheets can now
  load mutually exclusive variants independently, even when they set the same property.

## 2.0.0

## 1.69.0

### Patch Changes

- acef3be: Production builds now write atomic utility classes directly. This removes duplicate selectors and the runtime
  class registry. HTML and JavaScript class strings can grow. Recipe `compoundVariants` continue to work.

  Remove `compoundClasses` from Vite and compiler options. Regenerate the styled system and rebuild libraries, client
  assets and server bundles together so that rendered classes match the stylesheet and `cx()` runtime. Native analysis
  no longer returns `styleBindings` or `styleExports`.

## 1.68.4

## 1.68.3

## 1.68.2

## 1.68.1

## 1.68.0

## 1.67.13

## 1.67.12

## 1.67.11

## 1.67.10

## 1.67.9

## 1.67.8

## 1.67.7

## 1.67.6

## 1.67.5

## 1.67.4

## 1.67.3

## 1.67.2

## 1.67.1

## 1.67.0

## 1.66.0

## 1.65.0

## 1.64.12

## 1.64.11

## 1.64.10

## 1.64.9

## 1.64.8

## 1.64.7

## 1.64.6

## 1.64.5

## 1.64.4

## 1.64.3

## 1.64.2

## 1.64.1

## 1.64.0

## 1.63.0

## 1.62.1

## 1.62.0

## 1.61.0

## 1.60.3

## 1.60.2

## 1.60.1

## 1.60.0

## 1.59.0

## 1.58.4

## 1.58.3

## 1.58.2

## 1.58.1

## 1.58.0

## 1.57.6

## 1.57.5

## 1.57.4

## 1.57.3

## 1.57.2

## 1.57.1

## 1.57.0

## 1.56.7

## 1.56.6

## 1.56.5

## 1.56.4

## 1.56.3

## 1.56.2

## 1.56.1

## 1.56.0

## 1.55.8

## 1.55.7

## 1.55.6

## 1.55.5

## 1.55.4

## 1.55.3

## 1.55.2

## 1.55.1

## 1.55.0
