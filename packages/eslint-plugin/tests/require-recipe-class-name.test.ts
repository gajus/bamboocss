import rule, { RULE_NAME } from '../src/rules/require-recipe-class-name'
import { eslintTester } from '../test-utils'
import multiline from 'multiline-ts'

// Explicit names are extraction metadata. The recommended dynamic-only mode
// allows plain static configs to omit the name.
eslintTester.run(RULE_NAME, rule, {
  invalid: [
    {
      code: multiline`
  import { cva } from './bamboo/css';

  const button = cva({ base: { padding: '4' } })`,
      errors: [{ messageId: 'requireRecipeClassName' }],
    },
    {
      code: multiline`
  import { sva } from './bamboo/css';

  const card = sva({ slots: ['root'], base: { root: { padding: '4' } } })`,
      errors: [{ messageId: 'requireRecipeClassName' }],
    },
    {
      // The name must be non-empty.
      code: multiline`
  import { cva } from './bamboo/css';

  const button = cva({ className: '', base: { padding: '4' } })`,
      errors: [{ messageId: 'requireRecipeClassName' }],
    },
    {
      // The rule requires a string literal.
      code: multiline`
  import { cva } from './bamboo/css';

  const button = cva({ className: getName(), base: { padding: '4' } })`,
      errors: [{ messageId: 'requireRecipeClassName' }],
    },
    {
      // A spread triggers the check in `dynamic-only` mode.
      code: multiline`
  import { cva } from './bamboo/css';

  const button = cva({ base: { ...shared, padding: '4' } })`,
      errors: [{ messageId: 'requireRecipeClassName' }],
      options: [{ mode: 'dynamic-only' }],
    },
    {
      code: multiline`
  import { cva } from './bamboo/css';

  const button = cva(sharedConfig)`,
      errors: [{ messageId: 'requireRecipeClassName' }],
      options: [{ mode: 'dynamic-only' }],
    },
  ],
  valid: [
    {
      code: multiline`
  import { cva } from './bamboo/css';

  const button = cva({ className: 'button', base: { padding: '4' } })`,
    },
    {
      // A cast does not hide the name.
      code: multiline`
  import { cva } from './bamboo/css';

  const button = cva({ className: 'button', base: { padding: '4' } } as const)`,
    },
    {
      // A fully static config needs no name in `dynamic-only` mode.
      code: multiline`
  import { cva } from './bamboo/css';

  const button = cva({ base: { padding: '4' }, variants: { size: { sm: { padding: '2' } } } })`,
      options: [{ mode: 'dynamic-only' }],
    },
    {
      code: multiline`
  import { css } from './bamboo/css';

  const styles = css({ ...shared, padding: '4' })`,
    },
  ],
})
