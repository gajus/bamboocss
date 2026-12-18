import rule, { RULE_NAME } from '../src/rules/no-physical-properties'
import { eslintTester } from '../test-utils'
import multiline from 'multiline-ts'

eslintTester.run(RULE_NAME, rule, {
  invalid: [
    // A style handed to a pattern beside the pattern's own `left` is still judged as one.
    {
      code: multiline`
  import { scrollFade } from './bamboo/patterns';

  const styles = scrollFade({ left: '4', marginLeft: '2' })`,
      errors: [
        {
          messageId: 'physical',
          suggestions: [
            {
              messageId: 'replace',
              output: multiline`
  import { scrollFade } from './bamboo/patterns';

  const styles = scrollFade({ left: '4', marginInlineStart: '2' })`,
            },
          ],
        },
      ],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ left: '0' })`,
      errors: [
        {
          messageId: 'physical',
          suggestions: [
            {
              messageId: 'replace',
              output: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ insetInlineStart: '0' })`,
            },
          ],
        },
      ],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ marginLeft: '4' })} />;
  }`,
      errors: [
        {
          messageId: 'physical',
          suggestions: [
            {
              messageId: 'replace',
              output: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ marginInlineStart: '4' })} />;
  }`,
            },
          ],
        },
      ],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ _hover: {  borderBottom: 'solid 1px' } })} />;
  }`,
      errors: [
        {
          messageId: 'physical',
          suggestions: [
            {
              messageId: 'replace',
              output: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ _hover: {  borderBlockEnd: 'solid 1px' } })} />;
  }`,
            },
          ],
        },
      ],
    },

    // textAlign with physical values - regular object literal
    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ textAlign: 'left' })`,
      errors: [
        {
          messageId: 'physicalValue',
          suggestions: [
            {
              messageId: 'replace',
              output: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ textAlign: "start" })`,
            },
          ],
        },
      ],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ textAlign: 'right' })} />;
  }`,
      errors: [
        {
          messageId: 'physicalValue',
          suggestions: [
            {
              messageId: 'replace',
              output: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ textAlign: "end" })} />;
  }`,
            },
          ],
        },
      ],
    },

    // textAlign with physical values - JSX expression container
    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ textAlign: "left" })} />;
  }`,
      errors: [
        {
          messageId: 'physicalValue',
          suggestions: [
            {
              messageId: 'replace',
              output: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ textAlign: "start" })} />;
  }`,
            },
          ],
        },
      ],
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ textAlign: "right" })} />;
  }`,
      errors: [
        {
          messageId: 'physicalValue',
          suggestions: [
            {
              messageId: 'replace',
              output: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ textAlign: "end" })} />;
  }`,
            },
          ],
        },
      ],
    },
  ],
  valid: [
    // Props the pattern declares, read by those names: renamed, they would no longer reach it.
    {
      code: multiline`
  import { scrollFade } from './bamboo/patterns';

  const styles = scrollFade({ left: '4', ml: '2' })`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ insetInlineStart: '0' })`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ marginInlineStart: '4' })} />;
  }`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ _hover: {  borderBlockEnd: 'solid 1px' } })} />;
  }`,
    },

    // textAlign with non-physical values - regular object literal
    {
      code: multiline`
  import { css } from './bamboo/css';
  
  const styles = css({ textAlign: 'start' })`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ textAlign: 'end' })} />;
  }`,
    },

    // textAlign with non-physical values - JSX expression container
    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ textAlign: "start" })} />;
  }`,
    },

    {
      code: multiline`
  import { css } from './bamboo/css';
  
  function App(){
    return <div className={css({ textAlign: "end" })} />;
  }`,
    },
  ],
})
