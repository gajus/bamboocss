import rule, { RULE_NAME } from '../src/rules/no-margin-properties'
import { eslintTester } from '../test-utils'
import multiline from 'multiline-ts'

eslintTester.run(RULE_NAME, rule, {
  invalid: [
    // A margin handed to a pattern beside the pattern's own `ml` is still a style's.
    {
      code: multiline`
  import { scrollFade } from './bamboo/patterns';

  const styles = scrollFade({ ml: '2', marginTop: '2' })`,
      errors: [{ messageId: 'noMargin' }],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ marginLeft: '4' })`,
      errors: [{ messageId: 'noMargin' }],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ margin: '3' })} />;
  }`,
      errors: [{ messageId: 'noMargin' }],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ marginX: "2" })} />;
  }`,
      errors: [{ messageId: 'noMargin' }],
    },
  ],
  valid: [
    // A prop the pattern declares is the pattern's, whatever it makes of it.
    {
      code: multiline`
  import { scrollFade } from './bamboo/patterns';

  const styles = scrollFade({ ml: '2' })`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ display: 'flex', gap: '4' })`,
    },

    {
      code: multiline`
  import { grid } from './bamboo/css';
  
  function App(){
    return <div className={grid({ gap: '3' })} />;
  }`,
    },

    {
      code: multiline`
  import { Flex } from './bamboo/jsx';
  
  function App(){
    return <Flex gap="2" />;
  }`,
    },
  ],
})
