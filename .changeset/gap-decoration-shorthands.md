---
'@bamboocss/shared': patch
---

The shorthands of CSS Gap Decorations and of scroll-triggered animations rank below the properties they set, so a
longhand wins whichever of the two the stylesheet holds later. `rule`, `rowRule`, `ruleColor`, `ruleStyle`, `ruleWidth`,
`ruleBreak`, `ruleVisibilityItems` and the inset shorthands ranked as longhands, sharing a cascade sublayer with what
they set, so `css({ rule: '1px solid red' })` beat `css({ rowRuleColor: 'blue' })` on one element whenever it arrived
later. `ruleInset` sets `columnRuleInset`, which sets `columnRuleInsetCap`, which sets its longhands, a level deeper
than any shorthand before it, and takes a rank of its own below `rule`'s. `timelineTriggerActivationRange` and
`timelineTriggerActiveRange` rank as the shorthands they are, and `timelineTrigger`, which sets both, below them.

mdn-data, whose properties the test comparing each shorthand with Chrome's expansion of it was limited to, has none of
these yet, so that test passed them by. It now holds every unprefixed name Chrome expands. Rules for these properties
move to the sublayer of their new rank, `timelineTrigger`'s among them. A property's rank is now one lookup rather than
one per rank: sorting 10,000 rules by property alone takes 0.75–0.83x the time.
