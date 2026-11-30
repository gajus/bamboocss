---
'@bamboocss/node': patch
'@bamboocss/shared': patch
'@bamboocss/vite': patch
---

Compile a `cx()` call past 32 combinations of its conditions' answers when its conditions set properties apart. A call
is written out whole, one class string per combination, which doubles with every independent condition, so
`cx(base, active && raised, size === 'sm' && small, size === 'lg' && large, wide && full, dense && tight, muted && soft)`
was left to the runtime `cx`, which merged its arguments again on every render.

Such a call is now split into the classes no condition changes and, per group of conditions setting a property in
common, the classes each answer of the group gives, written once into a table the module declares. The groups' ternaries
choose a number, and `cxJoin`, which the plugin serves with the other helpers compiled code calls, joins the table's
strings for it once and keeps the string in the table. A call of six conditions in four such groups takes 9ns where the
runtime join took 280ns, and 28ns beside a class passed in where it took 306ns.

Only a call whose conditions run nothing but reads is split, since each group asks its own: one with a condition that
could run something, or passing a class through as written, stays the runtime join, as does one with a single group of
more than 32 combinations. A call within 32 is written out whole as before, so nothing that compiled before changes.
