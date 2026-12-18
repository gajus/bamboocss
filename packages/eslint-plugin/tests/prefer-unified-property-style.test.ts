import rule, { RULE_NAME } from '../src/rules/prefer-unified-property-style'
import { eslintTester } from '../test-utils'
import multiline from 'multiline-ts'

eslintTester.run(RULE_NAME, rule, {
  invalid: [
    // Styles handed to a pattern beside its own `padding` are still judged as styles.
    {
      code: multiline`
  import { panel } from './bamboo/patterns';

  const styles = panel({ padding: '4', margin: '2', marginTop: '1' })`,
      errors: [{ messageId: 'unify' }],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ margin:"2", marginLeft: "5" })`,
      errors: [{ messageId: 'unify' }],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ border: "solid 1px", borderColor: "gray.800" })} />;
  }`,
      errors: [{ messageId: 'unify' }],
    },
  ],
  valid: [
    // The pattern's own `padding` beside a style's `paddingTop`: removing it would take it from the pattern.
    {
      code: multiline`
  import { panel } from './bamboo/patterns';

  const styles = panel({ padding: '4', paddingTop: '2' })`,
    },

    // Nor is a style's `margin` mixed with the pattern's `ml`, which the pattern reads by that name.
    {
      code: multiline`
  import { scrollFade } from './bamboo/patterns';

  const styles = scrollFade({ ml: '2', margin: '4' })`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ marginTop: "2", marginRight: "2", marginBottom: "2", marginLeft: "5" })`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ borderStyle: "solid", borderColor: "gray.900", borderWidth: "1px" })} />;
  }`,
    },
  ],
})
