import { type TSESTree } from '@typescript-eslint/utils'
import { type RuleContext } from '@typescript-eslint/utils/ts-eslint'
import { createRule } from '../utils'
import { isKeyframesName, isValidFile } from '../utils/helpers'
import { isIdentifier } from '../utils/nodes'

export const RULE_NAME = 'require-recipe-class-name'

const RECIPE_CALLS = new Set(['cva', 'sva'])

// In dynamic-only mode, allow plain literals and recognized keyframes references.
// A spread, computed property or other expression requires an explicit recipe name.

const isStatic = (node: TSESTree.Node, context: RuleContext<any, any>): boolean => {
  switch (node.type) {
    case 'Literal':
      return true
    case 'TemplateLiteral':
      return node.expressions.every((expression) => isKeyframesName(expression, context))
    case 'Identifier':
    case 'CallExpression':
      return isKeyframesName(node, context)
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
      return isStatic(node.expression, context)
    case 'ArrayExpression':
      return node.elements.every((element) => element !== null && isStatic(element, context))
    case 'ObjectExpression':
      return node.properties.every((property) => {
        if (property.type !== 'Property' || property.computed) return false
        return isStatic(property.value as TSESTree.Node, context)
      })
    default:
      return false
  }
}

const rule = createRule({
  create(context) {
    if (!isValidFile(context)) return {}

    const mode = (context.options[0]?.mode ?? 'always') as 'always' | 'dynamic-only'

    return {
      CallExpression(node: TSESTree.CallExpression) {
        if (!isIdentifier(node.callee) || !RECIPE_CALLS.has(node.callee.name)) return

        const config = node.arguments[0]
        if (!config) return

        const unwrapped =
          config.type === 'TSAsExpression' || config.type === 'TSSatisfiesExpression'
            ? config.expression
            : (config as TSESTree.Node)

        // Already named, so its identity does not depend on what the build could read.
        if (unwrapped.type === 'ObjectExpression') {
          const named = unwrapped.properties.some(
            (property) =>
              property.type === 'Property' &&
              !property.computed &&
              ((property.key.type === 'Identifier' && property.key.name === 'className') ||
                (property.key.type === 'Literal' && property.key.value === 'className')) &&
              property.value.type === 'Literal' &&
              typeof property.value.value === 'string' &&
              property.value.value !== '',
          )
          if (named) return

          if (mode === 'dynamic-only' && isStatic(unwrapped, context)) return
        }

        context.report({ messageId: 'requireRecipeClassName', node: node.callee })
      },
    }
  },
  defaultOptions: [{ mode: 'always' }],
  meta: {
    docs: {
      description: 'Require explicit `className` metadata on recipes.',
    },
    messages: {
      requireRecipeClassName:
        "Give this recipe a name with a non-empty string literal such as `className: 'button'`. This identifies the recipe during extraction and leaves generated CSS class names unchanged.",
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          mode: {
            description:
              '`always` requires a name on every recipe. `dynamic-only` requires one only where the config is not a plain static literal.',
            enum: ['always', 'dynamic-only'],
            type: 'string',
          },
        },
        type: 'object',
      },
    ],
    type: 'problem',
  },
  name: RULE_NAME,
})

export default rule
