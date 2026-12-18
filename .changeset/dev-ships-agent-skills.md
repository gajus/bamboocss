---
'@bamboocss/dev': minor
---

`@bamboocss/dev` ships Bamboo's agent skills under `skills/`, as they stand at the release installed, so pnpm 12.11 and
later links them into the agent's skills folder once `pnpm approve @bamboocss/dev` approves them, and updates them with
each upgrade. The package's `files` also drops `bin`, `app` and `*.d.ts`, which matched nothing.
