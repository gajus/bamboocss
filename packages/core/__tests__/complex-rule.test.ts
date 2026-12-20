import type { SystemStyleObject } from '@bamboocss/types'
import { describe, expect, test } from 'vitest'
import { createRuleProcessor } from './fixture'

const css = (styles: SystemStyleObject) => {
  return createRuleProcessor().css(styles).toCss()
}
describe('complex-rule', () => {
  test('should process complex rule', () => {
    expect(
      css({
        color: {
          _dark: { base: 'green500', sm: { md: 'red200' } },
        },
      }),
    ).toMatchInlineSnapshot(`
      "@layer utilities {
        @layer u0, u1;

        @layer u0 {

          [data-theme=dark] ._gtEApe\\:dark\\:c_green500,.dark ._gtEApe\\:dark\\:c_green500,._gtEApe\\:dark\\:c_green500.dark,._gtEApe\\:dark\\:c_green500[data-theme=dark] {
            color: green500;
      }
        }

        @layer u1 {
          @media (width >= 40rem) {
            @media (width >= 48rem) {
              [data-theme=dark] ._CqxFrQ\\:dark\\:sm\\:md\\:c_red200,.dark ._CqxFrQ\\:dark\\:sm\\:md\\:c_red200,._CqxFrQ\\:dark\\:sm\\:md\\:c_red200.dark,._CqxFrQ\\:dark\\:sm\\:md\\:c_red200[data-theme=dark] {
                color: red200;
      }
      }
      }
        }
      }"
    `)
  })
})
