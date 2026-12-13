import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import { createSideEffectsCheck } from '../src/side-effects'

/**
 * Whether the bundler keeps a module's side effects, read off its nearest `package.json` as Vite's
 * resolver reads it. Where this cannot tell, it says the module has none, which only costs it the
 * rewrite of an element's read of a style it exports into the style's class.
 */
const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-side-effects-')))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const write = (file: string, contents: string) => {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), contents)
}
const pkg = (name: string, sideEffects?: unknown) =>
  write(`${name}/package.json`, JSON.stringify({ name, ...(sideEffects === undefined ? {} : { sideEffects }) }))

pkg('silent')
pkg('effectful', true)
pkg('pure', false)
pkg('styles-only', ['*.css'])
pkg('named', ['register.ts', './src/setup.ts', 'src/**/*.effect.ts'])
write('nested/package.json', JSON.stringify({ name: 'nested', sideEffects: false }))
write('nested/inner/package.json', 'not json')

const at = (file: string) => join(root, file)

describe('a package', () => {
  const keeps = createSideEffectsCheck(undefined)

  test.each([
    ['saying nothing', 'silent/src/a.ts', true],
    ['saying true', 'effectful/src/a.ts', true],
    ['saying false', 'pure/src/a.ts', false],
    ['naming only its stylesheets, of a module', 'styles-only/src/a.ts', false],
    ['naming only its stylesheets by a glob, of one, which is read as named by none', 'styles-only/src/a.css', false],
    ['naming a file by name, anywhere', 'named/src/deep/register.ts', true],
    ['naming a file by path', 'named/src/setup.ts', true],
    ['naming a file by path, of another', 'named/setup.ts', false],
    ['naming files by a glob, which is read as naming none', 'named/src/a.effect.ts', false],
    ['whose manifest is no JSON, as one saying nothing', 'nested/inner/a.ts', true],
  ])('%s', (_, file, expected) => {
    expect(keeps(at(file))).toBe(expected)
  })
})

describe("the build's own treeshake", () => {
  test('off, keeps every module', () => {
    expect(createSideEffectsCheck(false)(at('pure/src/a.ts'))).toBe(true)
  })

  test.each([[false], ['no-external'], [() => true], [['a.ts']]])(
    'with a moduleSideEffects of its own, %s, keeps none',
    (moduleSideEffects) => {
      expect(createSideEffectsCheck({ moduleSideEffects })(at('silent/src/a.ts'))).toBe(false)
    },
  )

  test('with moduleSideEffects true, reads the packages', () => {
    const keeps = createSideEffectsCheck({ moduleSideEffects: true })
    expect(keeps(at('silent/src/a.ts'))).toBe(true)
    expect(keeps(at('pure/src/a.ts'))).toBe(false)
  })
})
