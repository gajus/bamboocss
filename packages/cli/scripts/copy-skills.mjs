import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The repo's `skills/` stays the source the skills are written in, and `npx skills add` reads it
// there. The package ships a copy of the skills as they stand at the release being packed, under
// `skills/<name>/SKILL.md`, where pnpm 12.11 and later links a direct dependency's skills from
// once they are approved (`pnpm approve @bamboocss/dev`). Run as `prepack`, so a copy that is not
// the release's is never left in the package; the folder is ignored by git.
const source = fileURLToPath(new URL('../../../skills', import.meta.url))
const target = fileURLToPath(new URL('../skills', import.meta.url))

rmSync(target, { force: true, recursive: true })

for (const name of readdirSync(source)) {
  if (existsSync(join(source, name, 'SKILL.md'))) {
    cpSync(join(source, name), join(target, name), { recursive: true })
  }
}
