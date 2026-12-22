// Fails unless each page loads the rules of what it renders. A production build may write a `css()`
// call as one compound class standing beside its atoms' selectors, or as the atoms themselves, and
// Astro inlines a page's stylesheet or links it by its size; each has to pass.
import { readdirSync, readFileSync } from 'node:fs'

const read = (path) => readFileSync(`dist/${path}`, 'utf8')
const unescape = (selector) => selector.trim().replace(/\\(.)/g, '$1')

/** What a page inlines, and what each stylesheet it links holds, which throws where there is no such file. */
const stylesOf = (html) => {
  const inlined = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(([, css]) => css)
  const linked = [...html.matchAll(/<link\s[^>]*>/g)].flatMap(([link]) =>
    /\srel="?stylesheet\b/.test(link) ? [read(/\shref="?\/([^"\s>]+)/.exec(link)[1])] : [],
  )
  return [...inlined, ...linked].join('\n')
}

/** For each declaration, the classes a rule of `css` gives it. */
const ownersOf = (css, declarations) =>
  declarations.map((declaration) => {
    const names = new Set()
    for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!body.split(';').includes(declaration)) continue
      for (const selector of selectors.split(',')) {
        const name = /^\.([^\s.:#[>+~\\]|\\.)+$/.test(selector.trim()) ? unescape(selector).slice(1) : undefined
        if (name) names.add(name)
      }
    }
    return names
  })

/** Whether one of `classLists` holds, for each declaration, a class giving it. */
const isStyled = (owners, classLists) =>
  classLists.some((classList) => {
    const tokens = classList.split(/\s+/)
    return owners.every((names) => tokens.some((token) => names.has(token)))
  })

/** What the browser runs: the files, and what Astro inlines into a page. */
const files = readdirSync('dist/_astro').filter((file) => file.endsWith('.js'))
const scriptsOf = (html) =>
  [...files.map((file) => read(`_astro/${file}`)), ...html.split('<script').slice(1)].join('\n')

/** Whether `code` names, for each declaration, a class giving it. */
const isNamed = (owners, code) => {
  const named = new Set(code.split(/[^\w:.%#/[\]-]+/))
  return owners.every((names) => [...names].some((name) => named.has(name)))
}

const missing = []
for (const [page, { markup, browser = [] }] of Object.entries({
  'index.html': { markup: [['background:var(--colors-green-600)', 'padding:40px']] },
  'about/index.html': {
    markup: [['max-width:610px', 'padding:12px']],
    // What only the browser renders: a `client:only` component, and what a script writes.
    browser: [
      ['letter-spacing:.2em', 'opacity:.7'],
      ['text-decoration:underline', 'text-underline-offset:4px'],
    ],
  },
})) {
  const html = read(page)
  const css = stylesOf(html)
  const classLists = [...html.matchAll(/\sclass="([^"]*)"/g)].map(([, value]) => value)
  for (const wanted of markup) if (!isStyled(ownersOf(css, wanted), classLists)) missing.push([page, wanted])
  for (const wanted of browser) if (!isNamed(ownersOf(css, wanted), scriptsOf(html))) missing.push([page, wanted])
}

if (missing.length) {
  for (const [page, wanted] of missing) {
    console.error(`dist/${page} loads no rules setting ${wanted.join(' and ')} for a class it uses.`)
  }
  process.exit(1)
}
