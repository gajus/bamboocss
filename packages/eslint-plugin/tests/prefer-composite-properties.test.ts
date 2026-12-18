import rule, { RULE_NAME } from '../src/rules/prefer-composite-properties'
import { eslintTester } from '../test-utils'
import multiline from 'multiline-ts'

eslintTester.run(RULE_NAME, rule, {
  invalid: [
    // A style handed to a pattern beside the pattern's own `borderColor` is still judged as one.
    {
      code: multiline`
  import { scrollFade } from './bamboo/patterns';

  const styles = scrollFade({ borderColor: 'red.300', borderWidth: '1px' })`,
      errors: [{ messageId: 'composite' }],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ rowGap: '4', columnGap: '4' })`,
      errors: [{ messageId: 'composite' }, { messageId: 'composite' }],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ bgColor: 'red.100' })} />;
  }`,
      errors: [{ messageId: 'composite' }],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ _hover: {  borderTopStyle: 'solid', borderTopWidth: '1px', borderTopColor: 'blue' } })} />;
  }`,
      errors: [{ messageId: 'composite' }, { messageId: 'composite' }, { messageId: 'composite' }],
    },
  ],
  valid: [
    // A prop the pattern declares, read by that name: folded into `border`, it would not reach it.
    {
      code: multiline`
  import { scrollFade } from './bamboo/patterns';

  const styles = scrollFade({ borderColor: 'red.300' })`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ gap: '4' })`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ background: 'red.100' })} />;
  }`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ _hover: {  borderTop: 'solid 1px blue' } })} />;
  }`,
    },
  ],
})
