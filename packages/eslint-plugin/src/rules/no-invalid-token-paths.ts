import { createRule } from '../utils'
import {
  getInvalidTokens,
  getRetiredReferenceMessage,
  getStyleProperty,
  getUnresolvedValueMessage,
  getTaggedTemplateCaller,
  getUnresolvedTokenCalls,
  isBambooAttribute,
  isBambooProp as isBambooProperty,
  isInBambooStyle,
  isPatternProperty,
  isRecipeVariant,
  isStyledTaggedTemplate,
  isVariantOrPatternProperty,
  resolveConstantString,
} from '../utils/helpers'
import { isIdentifier, isJSXExpressionContainer, isJSXIdentifier, isLiteral, isTemplateLiteral } from '../utils/nodes'
import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils'
import { isNodeOfTypes } from '@typescript-eslint/utils/ast-utils'
import type { SourceCode } from '@typescript-eslint/utils/ts-eslint'

export const RULE_NAME = 'no-invalid-token-paths'

/** The call starting where the build says one does, so the report covers the call whole. */
const callAt = (sourceCode: Readonly<SourceCode>, loc: { column: number; line: number }) => {
  let index: number
  try {
    index = sourceCode.getIndexFromLoc(loc)
  } catch {
    return undefined
  }
  let node: TSESTree.Node | null | undefined = sourceCode.getNodeByRangeIndex(index)
  while (node && !(node.type === AST_NODE_TYPES.CallExpression && node.range[0] === index)) node = node.parent
  return node ?? undefined
}

const rule = createRule({
  create(context) {
    // Cache for invalid tokens to avoid redundant computations
    const invalidTokensCache = new Map<string, string[] | undefined>()

    const sendReport = (node: TSESTree.Node, value: string | undefined) => {
      if (!value) {
        return
      }

      let tokens: string[] | undefined = invalidTokensCache.get(value)

      if (!tokens) {
        tokens = getInvalidTokens(value, context)
        invalidTokensCache.set(value, tokens)
      }

      if (!tokens || tokens.length === 0) {
        return
      }

      for (const token of tokens) {
        context.report({
          data: { token },
          messageId: 'noInvalidTokenPaths',
          node,
        })
      }
    }

    /**
     * With the property in hand, ask the resolver the whole question.
     *
     * `getInvalidTokens` can only answer "is this dotted path a token", because that is all a
     * value tells you on its own. The property is what makes `color: 'mutedd'` decidable at all,
     * and what separates `top: 'navH'` from `animationName: 'fadeIn'` — one is a typo and the
     * other is a `<custom-ident>` the grammar asks for.
     */
    const reportUnresolved = (node: TSESTree.Node, property: string, value: string | undefined) => {
      if (!value) return
      const message = getUnresolvedValueMessage(property, value, context)
      if (message) context.report({ data: { message }, messageId: 'unresolvedValue', node })
    }

    const checkValue = (node: TSESTree.Node, value: string | undefined, property?: string) => {
      if (!value) return

      // A retired spelling first, and alone: the build fails on it before reading anything else in
      // the value, in this sentence.
      const retired = getRetiredReferenceMessage(value, context)
      if (retired) {
        context.report({ data: { message: retired }, messageId: 'retiredReference', node })
        return
      }

      // Both, because they answer different questions. `sendReport` reads `token(…)` references
      // out of a composite value — `token(sizes.4000) 20px` — where the value as a whole is
      // ordinary CSS. `reportUnresolved` judges the value as a whole against the property, which
      // is the only way `color: 'mutedd'` is decidable. Neither subsumes the other.
      sendReport(node, value)
      if (property) reportUnresolved(node, property, value)
    }

    const handleValue = (node: TSESTree.Node | undefined, property?: string) => {
      if (!node) {
        return
      }

      if (isLiteral(node)) {
        checkValue(node, node.value?.toString(), property)
      } else if (isTemplateLiteral(node) && node.expressions.length === 0) {
        checkValue(node.quasis[0], node.quasis[0].value.raw, property)
      } else if (isIdentifier(node)) {
        // `boxShadow: ring`, with `const ring = '…'`: the string the build reads there, reported
        // where the style reads it, since the same `const` read by anything else is no style.
        checkValue(node, resolveConstantString(node, context), property)
      }
    }

    return {
      /**
       * `token('colors.nope')` — the call form, read off the build's own extraction rather than the
       * tree, so a path it resolves through a constant or a ternary is judged as the build judges
       * it, and the retired fallback after a path is not taken for one. Each returns `undefined`,
       * dropping the property it was written into.
       */
      'Program:exit'() {
        for (const { column, line, message } of getUnresolvedTokenCalls(context)) {
          const loc = { column: column - 1, line }
          const node = callAt(context.sourceCode, loc)
          if (node) context.report({ data: { message }, messageId: 'unresolvedTokenCall', node })
          else context.report({ data: { message }, loc, messageId: 'unresolvedTokenCall' })
        }
      },

      JSXAttribute(node: TSESTree.JSXAttribute) {
        if (!node.value || !isBambooProperty(node, context)) {
          return
        }

        const property = isJSXIdentifier(node.name) ? node.name.name : undefined

        if (isLiteral(node.value)) {
          handleValue(node.value, property)
        } else if (isJSXExpressionContainer(node.value)) {
          handleValue(node.value.expression, property)
        }
      },

      Property(node: TSESTree.Property) {
        // The tree first: this runs for every key in every file, and most are nothing of bamboo's. A
        // name is read for the string a `const` holds (`handleValue`), and any other is no value to
        // judge, decided from the file's scopes before anything costs a worker call.
        if (
          !isNodeOfTypes([AST_NODE_TYPES.Literal, AST_NODE_TYPES.TemplateLiteral, AST_NODE_TYPES.Identifier])(
            node.value,
          ) ||
          !isInBambooStyle(node, context) ||
          (isIdentifier(node.value) && resolveConstantString(node.value, context) === undefined)
        ) {
          return
        }

        // A quoted key — `'--accent'` — is a property like any other, and a value under `base` or
        // a condition is judged against the property that holds it.
        const property = getStyleProperty(node, context)
        if (!property || !isBambooAttribute(property.node, context) || isRecipeVariant(property.node, context)) {
          return
        }

        // Not a variant being selected, nor a pattern's own prop, whose value is no style's: `color:
        // 'shark'` in `link({ color: 'shark' })` names a variant, and `direction: 'column'` in `flex()`
        // is the pattern's, which it writes as `flexDirection`, not CSS `direction`. A pattern's prop
        // still reaches the stylesheet through its transform, with every reference in it expanded as
        // any value's is, so `grid({ gap: 'calc(token(sizes.nope) + 2px)' })` fails the build the same
        // way: that much of it is judged, and not against the style the prop shares a name with.
        if (isVariantOrPatternProperty(property.node, context)) {
          if (isPatternProperty(property.node, context)) handleValue(node.value)
          return
        }

        handleValue(node.value, property.name)
      },

      TaggedTemplateExpression(node: TSESTree.TaggedTemplateExpression) {
        const caller = getTaggedTemplateCaller(node)
        if (!caller) {
          return
        }

        // Check if this is a styled template literal
        if (!isStyledTaggedTemplate(node, context)) {
          return
        }

        const quasis = node.quasi.quasis
        for (const quasi of quasis) {
          const styles = quasi.value.raw
          if (!styles) {
            continue
          }

          let tokens: string[] | undefined = invalidTokensCache.get(styles)
          if (!tokens) {
            tokens = getInvalidTokens(styles, context)
            invalidTokensCache.set(styles, tokens)
          }

          if (!tokens || tokens.length === 0) {
            continue
          }

          for (const token of tokens) {
            let index = styles.indexOf(token)

            while (index !== -1) {
              const start = quasi.range[0] + index + 1 // +1 for the backtick
              const end = start + token.length

              context.report({
                data: { token },
                loc: {
                  end: context.sourceCode.getLocFromIndex(end),
                  start: context.sourceCode.getLocFromIndex(start),
                },
                messageId: 'noInvalidTokenPaths',
              })

              // Check for other occurences of the invalid token
              index = styles.indexOf(token, index + token.length)
            }
          }
        }
      },
    }
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: 'Disallow token paths that name no token, in a `token()` reference or a `token()` call.',
    },
    messages: {
      noInvalidTokenPaths: '`{{token}}` is an invalid token path.',
      // The sentence the build fails with, passed through like `unresolvedValue`.
      retiredReference: '{{message}}',
      // The sentence the build fails with, passed through like `unresolvedValue`.
      unresolvedTokenCall: '{{message}}',
      // The build's own sentence, passed through rather than restated, so the editor and the
      // build cannot describe one mistake differently.
      unresolvedValue: '{{message}}',
    },
    schema: [],
    type: 'problem',
  },
  name: RULE_NAME,
})

export default rule
