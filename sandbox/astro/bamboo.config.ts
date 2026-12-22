import { defineConfig } from '@bamboocss/dev'

export default defineConfig({
  preflight: true,
  include: ['./src/**/*.{astro,ts,tsx}'],
  outdir: 'styled-system',
})
