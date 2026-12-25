import type { ThemeRegistration } from 'shiki'

/**
 * The syntax theme for the dark site, in the site's own palette.
 *
 * What a reader looks for in a style object is the call and the value: `css`, `cva` and the rest
 * are the brand yellow, and strings -- which is what a token is -- are leaf green. Keys stay the
 * colour of text, because every line has one. Everything holding the syntax together sits back.
 *
 * Every colour is at least 4.5:1 on `bg.subtle`, comments included: the examples explain
 * themselves in their comments, and the theme this replaced drew those at 3.1:1.
 */
const color = {
  text: '#dbd9d3',
  punctuation: '#9b9990',
  comment: '#89877d',
  call: '#F6E458',
  string: '#a3cc8e',
  keyword: '#e2a377',
  constant: '#8bc3e4',
  type: '#90cacd',
}

export const bambooDark: ThemeRegistration = {
  name: 'bamboo-dark',
  type: 'dark',
  colors: {
    'editor.background': '#181815',
    'editor.foreground': color.text,
  },
  settings: [
    { settings: { foreground: color.text } },
    {
      scope: ['comment', 'punctuation.definition.comment'],
      settings: { foreground: color.comment },
    },
    {
      scope: [
        'punctuation',
        'meta.brace',
        'keyword.operator',
        'storage.type.function.arrow',
        'punctuation.definition.tag',
        'punctuation.separator',
        'punctuation.terminator',
      ],
      settings: { foreground: color.punctuation },
    },
    {
      scope: [
        'keyword',
        'storage',
        'storage.type',
        'storage.modifier',
        'keyword.operator.new',
        'keyword.operator.expression',
        'keyword.operator.logical',
        'keyword.operator.ternary',
        'keyword.control.at-rule',
        'punctuation.definition.keyword',
      ],
      settings: { foreground: color.keyword },
    },
    {
      scope: ['entity.name.function', 'support.function', 'meta.function-call entity.name.function'],
      settings: { foreground: color.call },
    },
    {
      scope: ['string', 'punctuation.definition.string', 'constant.other.symbol', 'string.unquoted'],
      settings: { foreground: color.string },
    },
    {
      scope: ['constant', 'constant.numeric', 'constant.language', 'support.constant', 'keyword.other.unit'],
      settings: { foreground: color.constant },
    },
    {
      scope: [
        'entity.name.type',
        'entity.name.class',
        'entity.name.namespace',
        'entity.other.inherited-class',
        'support.type',
        'support.class',
        'entity.name.tag',
        'entity.other.attribute-name.class',
        'entity.other.attribute-name.id',
        'entity.other.attribute-name.pseudo-class',
        'entity.other.attribute-name.pseudo-element',
      ],
      settings: { foreground: color.type },
    },
    {
      scope: [
        'variable',
        'meta.object-literal.key',
        'entity.other.attribute-name',
        'support.type.property-name',
        'support.variable',
        'variable.other.constant',
        'meta.definition.variable',
      ],
      settings: { foreground: color.text },
    },
    {
      scope: ['markup.inserted', 'punctuation.definition.inserted'],
      settings: { foreground: color.string },
    },
    {
      scope: ['markup.deleted', 'punctuation.definition.deleted'],
      settings: { foreground: '#f07f77' },
    },
    {
      scope: ['markup.heading', 'entity.name.section'],
      settings: { foreground: color.call },
    },
  ],
}
