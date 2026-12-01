// Fails unless one element of the built page carries classes whose rules set both declarations
// the page's `css()` call wrote. A production build may write that call as one compound class
// standing beside its atoms' selectors, or as the atoms themselves; either has to pass.
import { readFileSync } from 'node:fs'

const html = readFileSync('dist/index.html', 'utf8')
const wanted = ['background:var(--colors-green-600)', 'padding:40px']

const unescape = (selector) => selector.trim().replace(/\\(.)/g, '$1')
const classesWith = (declaration) => {
  const names = new Set()
  for (const [, selectors, body] of html.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!body.split(';').includes(declaration)) continue
    for (const selector of selectors.split(',')) {
      const name = /^\.([^\s.:#[>+~\\]|\\.)+$/.test(selector.trim()) ? unescape(selector).slice(1) : undefined
      if (name) names.add(name)
    }
  }
  return names
}

const owners = wanted.map(classesWith)
const styled = [...html.matchAll(/\sclass="([^"]*)"/g)].some(([, value]) => {
  const tokens = value.split(/\s+/)
  return owners.every((names) => tokens.some((token) => names.has(token)))
})

if (!styled) {
  console.error(`No element of dist/index.html has classes setting ${wanted.join(' and ')}.`)
  process.exit(1)
}
