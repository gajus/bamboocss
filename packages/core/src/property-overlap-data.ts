/**
 * The longhands each shorthand sets, the names that stand for another property and the logical
 * property groups, as Chromium's `css_properties.json5` lists them, with mdn-data's `computed` for the
 * shorthands Chromium does not have (`caret`, `mask-border`) and the spec's for three it treats as
 * longhands (`vertical-align`, `white-space`'s `white-space-trim`, `line-clamp`). A shorthand's list
 * holds what it resets as well as what it sets: `font` sets `font-kerning` back to its initial value,
 * and a rule writing `font` competes with one writing `font-kerning` wherever both apply.
 *
 * Data only. @see property-overlap.ts, which reads it.
 */

/** Each shorthand, and the longhands it sets, through any shorthand it sets. */
export const SHORTHANDS: Record<string, string> = {
  '-moz-outline-radius':
    '-moz-outline-radius-topleft -moz-outline-radius-topright -moz-outline-radius-bottomright ' +
    '-moz-outline-radius-bottomleft',
  '-webkit-column-break-after': 'break-after',
  '-webkit-column-break-before': 'break-before',
  '-webkit-column-break-inside': 'break-inside',
  '-webkit-mask-box-image':
    '-webkit-mask-box-image-source -webkit-mask-box-image-slice -webkit-mask-box-image-width ' +
    '-webkit-mask-box-image-outset -webkit-mask-box-image-repeat',
  '-webkit-text-stroke': '-webkit-text-stroke-width -webkit-text-stroke-color',
  animation:
    'animation-duration animation-timing-function animation-delay animation-iteration-count animation-direction ' +
    'animation-fill-mode animation-play-state animation-name animation-timeline animation-range-start ' +
    'animation-range-end',
  'animation-range': 'animation-range-start animation-range-end',
  background:
    'background-image background-position-x background-position-y background-size background-repeat ' +
    'background-attachment background-origin background-clip background-color',
  'background-position': 'background-position-x background-position-y',
  border:
    'border-top-color border-top-style border-top-width border-right-color border-right-style border-right-width ' +
    'border-bottom-color border-bottom-style border-bottom-width border-left-color border-left-style ' +
    'border-left-width border-image-source border-image-slice border-image-width border-image-outset ' +
    'border-image-repeat',
  'border-block':
    'border-block-start-color border-block-start-style border-block-start-width border-block-end-color ' +
    'border-block-end-style border-block-end-width',
  'border-block-color': 'border-block-start-color border-block-end-color',
  'border-block-end': 'border-block-end-width border-block-end-style border-block-end-color',
  'border-block-end-radius': 'border-end-start-radius border-end-end-radius',
  'border-block-start': 'border-block-start-width border-block-start-style border-block-start-color',
  'border-block-start-radius': 'border-start-start-radius border-start-end-radius',
  'border-block-style': 'border-block-start-style border-block-end-style',
  'border-block-width': 'border-block-start-width border-block-end-width',
  'border-bottom': 'border-bottom-width border-bottom-style border-bottom-color',
  'border-bottom-radius': 'border-bottom-left-radius border-bottom-right-radius',
  'border-color': 'border-top-color border-right-color border-bottom-color border-left-color',
  'border-image': 'border-image-source border-image-slice border-image-width border-image-outset border-image-repeat',
  'border-inline':
    'border-inline-start-color border-inline-start-style border-inline-start-width border-inline-end-color ' +
    'border-inline-end-style border-inline-end-width',
  'border-inline-color': 'border-inline-start-color border-inline-end-color',
  'border-inline-end': 'border-inline-end-width border-inline-end-style border-inline-end-color',
  'border-inline-end-radius': 'border-start-end-radius border-end-end-radius',
  'border-inline-start': 'border-inline-start-width border-inline-start-style border-inline-start-color',
  'border-inline-start-radius': 'border-start-start-radius border-end-start-radius',
  'border-inline-style': 'border-inline-start-style border-inline-end-style',
  'border-inline-width': 'border-inline-start-width border-inline-end-width',
  'border-left': 'border-left-width border-left-style border-left-color',
  'border-left-radius': 'border-top-left-radius border-bottom-left-radius',
  'border-radius':
    'border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius',
  'border-right': 'border-right-width border-right-style border-right-color',
  'border-right-radius': 'border-top-right-radius border-bottom-right-radius',
  'border-spacing': '-webkit-border-horizontal-spacing -webkit-border-vertical-spacing',
  'border-style': 'border-top-style border-right-style border-bottom-style border-left-style',
  'border-top': 'border-top-width border-top-style border-top-color',
  'border-top-radius': 'border-top-left-radius border-top-right-radius',
  'border-width': 'border-top-width border-right-width border-bottom-width border-left-width',
  caret: 'caret-color caret-animation caret-shape',
  'column-rule': 'column-rule-width column-rule-style column-rule-color',
  'column-rule-inset':
    'column-rule-inset-cap-start column-rule-inset-cap-end column-rule-inset-junction-start ' +
    'column-rule-inset-junction-end',
  'column-rule-inset-cap': 'column-rule-inset-cap-start column-rule-inset-cap-end',
  'column-rule-inset-end': 'column-rule-inset-cap-end column-rule-inset-junction-end',
  'column-rule-inset-junction': 'column-rule-inset-junction-start column-rule-inset-junction-end',
  'column-rule-inset-start': 'column-rule-inset-cap-start column-rule-inset-junction-start',
  columns: 'column-width column-count column-height column-wrap',
  'contain-intrinsic-size': 'contain-intrinsic-width contain-intrinsic-height',
  container: 'container-name container-type',
  corner:
    'border-top-left-radius corner-top-left-shape border-top-right-radius corner-top-right-shape ' +
    'border-bottom-right-radius corner-bottom-right-shape border-bottom-left-radius corner-bottom-left-shape',
  'corner-block-end': 'border-end-start-radius corner-end-start-shape border-end-end-radius corner-end-end-shape',
  'corner-block-end-shape': 'corner-end-start-shape corner-end-end-shape',
  'corner-block-start':
    'border-start-start-radius corner-start-start-shape border-start-end-radius corner-start-end-shape',
  'corner-block-start-shape': 'corner-start-start-shape corner-start-end-shape',
  'corner-bottom':
    'border-bottom-left-radius corner-bottom-left-shape border-bottom-right-radius corner-bottom-right-shape',
  'corner-bottom-left': 'border-bottom-left-radius corner-bottom-left-shape',
  'corner-bottom-right': 'border-bottom-right-radius corner-bottom-right-shape',
  'corner-bottom-shape': 'corner-bottom-left-shape corner-bottom-right-shape',
  'corner-end-end': 'border-end-end-radius corner-end-end-shape',
  'corner-end-start': 'border-end-start-radius corner-end-start-shape',
  'corner-inline-end': 'border-start-end-radius corner-start-end-shape border-end-end-radius corner-end-end-shape',
  'corner-inline-end-shape': 'corner-start-end-shape corner-end-end-shape',
  'corner-inline-start':
    'border-start-start-radius corner-start-start-shape border-end-start-radius corner-end-start-shape',
  'corner-inline-start-shape': 'corner-start-start-shape corner-end-start-shape',
  'corner-left': 'border-top-left-radius corner-top-left-shape border-bottom-left-radius corner-bottom-left-shape',
  'corner-left-shape': 'corner-top-left-shape corner-bottom-left-shape',
  'corner-right': 'border-top-right-radius corner-top-right-shape border-bottom-right-radius corner-bottom-right-shape',
  'corner-right-shape': 'corner-top-right-shape corner-bottom-right-shape',
  'corner-shape': 'corner-top-left-shape corner-top-right-shape corner-bottom-right-shape corner-bottom-left-shape',
  'corner-start-end': 'border-start-end-radius corner-start-end-shape',
  'corner-start-start': 'border-start-start-radius corner-start-start-shape',
  'corner-top': 'border-top-left-radius corner-top-left-shape border-top-right-radius corner-top-right-shape',
  'corner-top-left': 'border-top-left-radius corner-top-left-shape',
  'corner-top-right': 'border-top-right-radius corner-top-right-shape',
  'corner-top-shape': 'corner-top-left-shape corner-top-right-shape',
  flex: 'flex-grow flex-shrink flex-basis',
  'flex-flow': 'flex-direction flex-wrap',
  font:
    'font-style font-variant-ligatures font-variant-caps font-variant-numeric font-variant-east-asian ' +
    'font-variant-alternates font-variant-position font-variant-emoji font-weight font-stretch font-size line-height ' +
    'font-family font-optical-sizing font-size-adjust font-kerning font-feature-settings font-variation-settings ' +
    'font-language-override',
  'font-synthesis': 'font-synthesis-weight font-synthesis-style font-synthesis-small-caps',
  'font-variant':
    'font-variant-ligatures font-variant-caps font-variant-alternates font-variant-numeric font-variant-east-asian ' +
    'font-variant-position font-variant-emoji',
  gap: 'row-gap column-gap',
  grid: 'grid-template-rows grid-template-columns grid-template-areas grid-auto-flow grid-auto-rows grid-auto-columns',
  'grid-area': 'grid-row-start grid-column-start grid-row-end grid-column-end',
  'grid-column': 'grid-column-start grid-column-end',
  'grid-lanes': 'grid-template-areas grid-template-columns grid-template-rows grid-lanes-direction',
  'grid-row': 'grid-row-start grid-row-end',
  'grid-template': 'grid-template-rows grid-template-columns grid-template-areas',
  inset: 'top right bottom left',
  'inset-block': 'inset-block-start inset-block-end',
  'inset-inline': 'inset-inline-start inset-inline-end',
  'interest-delay': 'interest-delay-start interest-delay-end',
  'line-clamp': 'max-lines block-ellipsis continue',
  'list-style': 'list-style-position list-style-image list-style-type',
  margin: 'margin-top margin-right margin-bottom margin-left',
  'margin-block': 'margin-block-start margin-block-end',
  'margin-inline': 'margin-inline-start margin-inline-end',
  marker: 'marker-start marker-mid marker-end',
  mask:
    'mask-image -webkit-mask-position-x -webkit-mask-position-y mask-size mask-repeat mask-origin mask-clip ' +
    'mask-composite mask-mode',
  'mask-border':
    'mask-border-mode mask-border-outset mask-border-repeat mask-border-slice mask-border-source mask-border-width',
  'mask-position': '-webkit-mask-position-x -webkit-mask-position-y',
  offset: 'offset-position offset-path offset-distance offset-rotate offset-anchor',
  outline: 'outline-width outline-style outline-color',
  overflow: 'overflow-x overflow-y',
  'overscroll-behavior': 'overscroll-behavior-x overscroll-behavior-y',
  padding: 'padding-top padding-right padding-bottom padding-left',
  'padding-block': 'padding-block-start padding-block-end',
  'padding-inline': 'padding-inline-start padding-inline-end',
  'page-break-after': 'break-after',
  'page-break-before': 'break-before',
  'page-break-inside': 'break-inside',
  'place-content': 'align-content justify-content',
  'place-items': 'align-items justify-items',
  'place-self': 'align-self justify-self',
  'position-try': 'position-try-order position-try-fallbacks',
  'row-rule': 'row-rule-width row-rule-style row-rule-color',
  'row-rule-inset':
    'row-rule-inset-cap-start row-rule-inset-cap-end row-rule-inset-junction-start row-rule-inset-junction-end',
  'row-rule-inset-cap': 'row-rule-inset-cap-start row-rule-inset-cap-end',
  'row-rule-inset-end': 'row-rule-inset-cap-end row-rule-inset-junction-end',
  'row-rule-inset-junction': 'row-rule-inset-junction-start row-rule-inset-junction-end',
  'row-rule-inset-start': 'row-rule-inset-cap-start row-rule-inset-junction-start',
  rule: 'column-rule-width column-rule-style column-rule-color row-rule-width row-rule-style row-rule-color',
  'rule-break': 'row-rule-break column-rule-break',
  'rule-color': 'column-rule-color row-rule-color',
  'rule-inset':
    'row-rule-inset-cap-start row-rule-inset-cap-end row-rule-inset-junction-start row-rule-inset-junction-end ' +
    'column-rule-inset-cap-start column-rule-inset-cap-end column-rule-inset-junction-start ' +
    'column-rule-inset-junction-end',
  'rule-inset-cap':
    'row-rule-inset-cap-start row-rule-inset-cap-end column-rule-inset-cap-start column-rule-inset-cap-end',
  'rule-inset-end':
    'column-rule-inset-cap-end column-rule-inset-junction-end row-rule-inset-cap-end row-rule-inset-junction-end',
  'rule-inset-junction':
    'row-rule-inset-junction-start row-rule-inset-junction-end column-rule-inset-junction-start ' +
    'column-rule-inset-junction-end',
  'rule-inset-start':
    'column-rule-inset-cap-start column-rule-inset-junction-start row-rule-inset-cap-start ' +
    'row-rule-inset-junction-start',
  'rule-style': 'column-rule-style row-rule-style',
  'rule-visibility-items': 'column-rule-visibility-items row-rule-visibility-items',
  'rule-width': 'column-rule-width row-rule-width',
  'scroll-margin': 'scroll-margin-top scroll-margin-right scroll-margin-bottom scroll-margin-left',
  'scroll-margin-block': 'scroll-margin-block-start scroll-margin-block-end',
  'scroll-margin-inline': 'scroll-margin-inline-start scroll-margin-inline-end',
  'scroll-padding': 'scroll-padding-top scroll-padding-right scroll-padding-bottom scroll-padding-left',
  'scroll-padding-block': 'scroll-padding-block-start scroll-padding-block-end',
  'scroll-padding-inline': 'scroll-padding-inline-start scroll-padding-inline-end',
  'scroll-timeline': 'scroll-timeline-name scroll-timeline-axis',
  'text-box': 'text-box-trim text-box-edge',
  'text-decoration': 'text-decoration-line text-decoration-thickness text-decoration-style text-decoration-color',
  'text-emphasis': 'text-emphasis-style text-emphasis-color',
  'text-spacing': 'text-autospace text-spacing-trim',
  'text-wrap': 'text-wrap-mode text-wrap-style',
  'timeline-trigger':
    'timeline-trigger-name timeline-trigger-source timeline-trigger-activation-range-start ' +
    'timeline-trigger-activation-range-end timeline-trigger-active-range-start timeline-trigger-active-range-end',
  'timeline-trigger-activation-range': 'timeline-trigger-activation-range-start timeline-trigger-activation-range-end',
  'timeline-trigger-active-range': 'timeline-trigger-active-range-start timeline-trigger-active-range-end',
  'timeline-trigger-exit-range': 'timeline-trigger-exit-range-start timeline-trigger-exit-range-end',
  'timeline-trigger-range': 'timeline-trigger-range-start timeline-trigger-range-end',
  transition: 'transition-property transition-duration transition-timing-function transition-delay transition-behavior',
  'vertical-align': 'baseline-source alignment-baseline baseline-shift',
  'view-timeline': 'view-timeline-name view-timeline-axis view-timeline-inset',
  'white-space': 'white-space-collapse text-wrap-mode white-space-trim',
}

/** A name that stands for another property, and the property. */
export const ALIASES: Record<string, string> = {
  '-epub-caption-side': 'caption-side',
  '-epub-text-combine': '-webkit-text-combine',
  '-epub-text-emphasis': 'text-emphasis',
  '-epub-text-emphasis-color': 'text-emphasis-color',
  '-epub-text-emphasis-style': 'text-emphasis-style',
  '-epub-text-orientation': '-webkit-text-orientation',
  '-epub-text-transform': 'text-transform',
  '-epub-word-break': 'word-break',
  '-epub-writing-mode': '-webkit-writing-mode',
  '-webkit-align-content': 'align-content',
  '-webkit-align-items': 'align-items',
  '-webkit-align-self': 'align-self',
  '-webkit-animation': 'animation',
  '-webkit-animation-delay': 'animation-delay',
  '-webkit-animation-direction': 'animation-direction',
  '-webkit-animation-duration': 'animation-duration',
  '-webkit-animation-fill-mode': 'animation-fill-mode',
  '-webkit-animation-iteration-count': 'animation-iteration-count',
  '-webkit-animation-name': 'animation-name',
  '-webkit-animation-play-state': 'animation-play-state',
  '-webkit-animation-timing-function': 'animation-timing-function',
  '-webkit-app-region': 'app-region',
  '-webkit-appearance': 'appearance',
  '-webkit-backface-visibility': 'backface-visibility',
  '-webkit-background-clip': 'background-clip',
  '-webkit-background-origin': 'background-origin',
  '-webkit-background-size': 'background-size',
  '-webkit-border-after': 'border-block-end',
  '-webkit-border-after-color': 'border-block-end-color',
  '-webkit-border-after-style': 'border-block-end-style',
  '-webkit-border-after-width': 'border-block-end-width',
  '-webkit-border-before': 'border-block-start',
  '-webkit-border-before-color': 'border-block-start-color',
  '-webkit-border-before-style': 'border-block-start-style',
  '-webkit-border-before-width': 'border-block-start-width',
  '-webkit-border-bottom-left-radius': 'border-bottom-left-radius',
  '-webkit-border-bottom-right-radius': 'border-bottom-right-radius',
  '-webkit-border-end': 'border-inline-end',
  '-webkit-border-end-color': 'border-inline-end-color',
  '-webkit-border-end-style': 'border-inline-end-style',
  '-webkit-border-end-width': 'border-inline-end-width',
  '-webkit-border-radius': 'border-radius',
  '-webkit-border-start': 'border-inline-start',
  '-webkit-border-start-color': 'border-inline-start-color',
  '-webkit-border-start-style': 'border-inline-start-style',
  '-webkit-border-start-width': 'border-inline-start-width',
  '-webkit-border-top-left-radius': 'border-top-left-radius',
  '-webkit-border-top-right-radius': 'border-top-right-radius',
  '-webkit-box-shadow': 'box-shadow',
  '-webkit-box-sizing': 'box-sizing',
  '-webkit-clip-path': 'clip-path',
  '-webkit-column-count': 'column-count',
  '-webkit-column-gap': 'column-gap',
  '-webkit-column-rule': 'column-rule',
  '-webkit-column-rule-color': 'column-rule-color',
  '-webkit-column-rule-style': 'column-rule-style',
  '-webkit-column-rule-width': 'column-rule-width',
  '-webkit-column-span': 'column-span',
  '-webkit-column-width': 'column-width',
  '-webkit-columns': 'columns',
  '-webkit-filter': 'filter',
  '-webkit-flex': 'flex',
  '-webkit-flex-basis': 'flex-basis',
  '-webkit-flex-direction': 'flex-direction',
  '-webkit-flex-flow': 'flex-flow',
  '-webkit-flex-grow': 'flex-grow',
  '-webkit-flex-shrink': 'flex-shrink',
  '-webkit-flex-wrap': 'flex-wrap',
  '-webkit-font-feature-settings': 'font-feature-settings',
  '-webkit-hyphenate-character': 'hyphenate-character',
  '-webkit-justify-content': 'justify-content',
  '-webkit-logical-height': 'block-size',
  '-webkit-logical-width': 'inline-size',
  '-webkit-margin-after': 'margin-block-end',
  '-webkit-margin-before': 'margin-block-start',
  '-webkit-margin-end': 'margin-inline-end',
  '-webkit-margin-start': 'margin-inline-start',
  '-webkit-mask': 'mask',
  '-webkit-mask-clip': 'mask-clip',
  '-webkit-mask-composite': 'mask-composite',
  '-webkit-mask-image': 'mask-image',
  '-webkit-mask-origin': 'mask-origin',
  '-webkit-mask-position': 'mask-position',
  '-webkit-mask-repeat': 'mask-repeat',
  '-webkit-mask-size': 'mask-size',
  '-webkit-max-logical-height': 'max-block-size',
  '-webkit-max-logical-width': 'max-inline-size',
  '-webkit-min-logical-height': 'min-block-size',
  '-webkit-min-logical-width': 'min-inline-size',
  '-webkit-opacity': 'opacity',
  '-webkit-order': 'order',
  '-webkit-padding-after': 'padding-block-end',
  '-webkit-padding-before': 'padding-block-start',
  '-webkit-padding-end': 'padding-inline-end',
  '-webkit-padding-start': 'padding-inline-start',
  '-webkit-perspective': 'perspective',
  '-webkit-perspective-origin': 'perspective-origin',
  '-webkit-print-color-adjust': 'print-color-adjust',
  '-webkit-shape-image-threshold': 'shape-image-threshold',
  '-webkit-shape-margin': 'shape-margin',
  '-webkit-shape-outside': 'shape-outside',
  '-webkit-text-emphasis': 'text-emphasis',
  '-webkit-text-emphasis-color': 'text-emphasis-color',
  '-webkit-text-emphasis-position': 'text-emphasis-position',
  '-webkit-text-emphasis-style': 'text-emphasis-style',
  '-webkit-text-size-adjust': 'text-size-adjust',
  '-webkit-transform': 'transform',
  '-webkit-transform-origin': 'transform-origin',
  '-webkit-transform-style': 'transform-style',
  '-webkit-transition': 'transition',
  '-webkit-transition-delay': 'transition-delay',
  '-webkit-transition-duration': 'transition-duration',
  '-webkit-transition-property': 'transition-property',
  '-webkit-transition-timing-function': 'transition-timing-function',
  '-webkit-user-select': 'user-select',
  'block-overflow': 'block-ellipsis',
  'font-width': 'font-stretch',
  'grid-column-gap': 'column-gap',
  'grid-gap': 'gap',
  'grid-row-gap': 'row-gap',
  'word-wrap': 'overflow-wrap',
}

/**
 * Each logical property group: its physical longhands, and its logical ones, which resolve to one of
 * them by the element's writing mode and direction.
 */
export const LOGICAL_GROUPS: Record<string, { physical: string; logical: string }> = {
  'border-color': {
    physical: 'border-bottom-color border-left-color border-right-color border-top-color',
    logical: 'border-inline-start-color border-inline-end-color border-block-start-color border-block-end-color',
  },
  'border-radius': {
    physical: 'border-bottom-left-radius border-bottom-right-radius border-top-left-radius border-top-right-radius',
    logical: 'border-start-start-radius border-start-end-radius border-end-start-radius border-end-end-radius',
  },
  'border-style': {
    physical: 'border-bottom-style border-left-style border-right-style border-top-style',
    logical: 'border-inline-start-style border-inline-end-style border-block-start-style border-block-end-style',
  },
  'border-width': {
    physical: 'border-bottom-width border-left-width border-right-width border-top-width',
    logical: 'border-inline-start-width border-inline-end-width border-block-start-width border-block-end-width',
  },
  inset: {
    physical: 'bottom left right top',
    logical: 'inset-inline-start inset-inline-end inset-block-start inset-block-end',
  },
  'corner-shape': {
    physical: 'corner-bottom-left-shape corner-bottom-right-shape corner-top-left-shape corner-top-right-shape',
    logical: 'corner-start-start-shape corner-start-end-shape corner-end-start-shape corner-end-end-shape',
  },
  size: { physical: 'height width', logical: 'inline-size block-size' },
  margin: {
    physical: 'margin-bottom margin-left margin-right margin-top',
    logical: 'margin-inline-start margin-inline-end margin-block-start margin-block-end',
  },
  'max-size': { physical: 'max-height max-width', logical: 'max-inline-size max-block-size' },
  'min-size': { physical: 'min-height min-width', logical: 'min-inline-size min-block-size' },
  overflow: { physical: 'overflow-x overflow-y', logical: 'overflow-inline overflow-block' },
  'overscroll-behavior': {
    physical: 'overscroll-behavior-x overscroll-behavior-y',
    logical: 'overscroll-behavior-inline overscroll-behavior-block',
  },
  padding: {
    physical: 'padding-bottom padding-left padding-right padding-top',
    logical: 'padding-inline-start padding-inline-end padding-block-start padding-block-end',
  },
  'scroll-margin': {
    physical: 'scroll-margin-bottom scroll-margin-left scroll-margin-right scroll-margin-top',
    logical: 'scroll-margin-block-end scroll-margin-block-start scroll-margin-inline-end scroll-margin-inline-start',
  },
  'scroll-padding': {
    physical: 'scroll-padding-bottom scroll-padding-left scroll-padding-right scroll-padding-top',
    logical:
      'scroll-padding-block-end scroll-padding-block-start scroll-padding-inline-end scroll-padding-inline-start',
  },
  'contain-intrinsic-size': {
    physical: 'contain-intrinsic-width contain-intrinsic-height',
    logical: 'contain-intrinsic-inline-size contain-intrinsic-block-size',
  },
}

/** Every other property a browser knows, each a longhand. */
export const LONGHANDS =
  '-moz-appearance -moz-binding -moz-border-bottom-colors -moz-border-left-colors -moz-border-right-colors ' +
  '-moz-border-top-colors -moz-context-properties -moz-float-edge -moz-force-broken-image-icon -moz-orient ' +
  '-moz-stack-sizing -moz-text-blink -moz-user-focus -moz-user-input -moz-user-modify -moz-window-dragging ' +
  '-moz-window-shadow -webkit-border-image -webkit-box-align -webkit-box-decoration-break -webkit-box-direction ' +
  '-webkit-box-flex -webkit-box-ordinal-group -webkit-box-orient -webkit-box-pack -webkit-box-reflect ' +
  '-webkit-font-smoothing -webkit-line-break -webkit-line-clamp -webkit-locale -webkit-mask-attachment ' +
  '-webkit-mask-repeat-x -webkit-mask-repeat-y -webkit-overflow-scrolling -webkit-perspective-origin-x ' +
  '-webkit-perspective-origin-y -webkit-rtl-ordering -webkit-ruby-position -webkit-tap-highlight-color ' +
  '-webkit-text-decorations-in-effect -webkit-text-fill-color -webkit-text-security -webkit-touch-callout ' +
  '-webkit-transform-origin-x -webkit-transform-origin-y -webkit-transform-origin-z -webkit-user-drag ' +
  '-webkit-user-modify accent-color additive-symbols align-tracks anchor-name anchor-scope animation-composition ' +
  'animation-navigation-behavior animation-trigger ascent-override aspect-ratio backdrop-filter background-blend-mode ' +
  'base-palette base-url border-collapse border-shape box-align box-decoration-break box-direction box-flex ' +
  'box-flex-group box-lines box-ordinal-group box-orient box-pack buffered-rendering clear clip clip-rule color ' +
  'color-interpolation color-interpolation-filters color-rendering color-scheme column-fill contain content ' +
  'content-visibility counter-increment counter-reset counter-set cursor cx cy d descent-override direction display ' +
  'dominant-baseline dynamic-range-limit empty-cells fallback field-sizing fill fill-opacity fill-rule fit-tolerance ' +
  'flex-line-count float flood-color flood-opacity font-display font-palette font-smooth font-synthesis-position ' +
  'forced-color-adjust frame-sizing grid-lanes-pack hanging-punctuation hash hostname hyphenate-limit-chars hyphens ' +
  'image-animation image-orientation image-rendering image-resolution ime-mode inherits initial-letter ' +
  'initial-letter-align initial-value interactivity interpolate-size isolation justify-tracks letter-spacing ' +
  'lighting-color line-break line-gap-override line-height-step link-parameters margin-trim mask-type ' +
  'masonry-auto-flow math-depth math-shift math-style max-content-sizing mix-blend-mode navigation negative ' +
  'object-fit object-position object-view-box origin-trial-test-property orphans outline-offset overflow-anchor ' +
  'overflow-clip-box overflow-clip-margin overlay override-colors overscroll-container-type pad page ' +
  'page-margin-safety page-orientation paint-order path-length pathname pattern pointer-events port position ' +
  'position-anchor position-area position-visibility prefix protocol quotes r range reading-flow reading-order resize ' +
  'result rotate ruby-align ruby-merge ruby-overhang ruby-position rule-overlap rx ry scale scroll-axis-lock ' +
  'scroll-behavior scroll-initial-target scroll-marker-group scroll-snap-align scroll-snap-coordinate ' +
  'scroll-snap-destination scroll-snap-points-x scroll-snap-points-y scroll-snap-stop scroll-snap-type ' +
  'scroll-snap-type-x scroll-snap-type-y scroll-target-group scrollbar-color scrollbar-gutter scrollbar-width search ' +
  'shape-rendering size size-adjust speak speak-as src stop-color stop-opacity stroke stroke-color stroke-dasharray ' +
  'stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width suffix symbols ' +
  'syntax system tab-size table-layout text-align text-align-last text-anchor text-combine-upright ' +
  'text-decoration-inset text-decoration-skip text-decoration-skip-ink text-decoration-skip-spaces text-fit ' +
  'text-indent text-justify text-orientation text-overflow text-rendering text-shadow text-underline-offset ' +
  'text-underline-position timeline-scope touch-action transform-box translate trigger-scope types unicode-bidi ' +
  'unicode-range vector-effect view-transition-class view-transition-group view-transition-name view-transition-scope ' +
  'visibility widows will-change window-drag word-spacing writing-mode x y z-index zoom'
