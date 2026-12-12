---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Bamboo can now compose static properties of local style objects in production builds. For example,
`cx(styles.card, active && styles.active)` can become a choice between precompiled classes. Properties read only by
elements or fully compiled joins no longer need runtime registrations.
