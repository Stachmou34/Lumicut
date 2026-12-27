// Épaisseur du trait proposée en style Contour, selon le format du panneau
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../src/lib/library/cutStyles.js', import.meta.url))],
  bundle: true,
  external: ['@fontsource/*'],
  format: 'esm',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  write: false,
  logLevel: 'silent',
})
const { contourWidth, styleParams } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

test('trait du contour : 1,6 mm jusqu’au format M, puis en proportion, 4 mm au plus', () => {
  assert.deepEqual([10, 20, 30, 40, 60, 80].map(contourWidth), [1.6, 1.6, 1.6, 2.1, 3.2, 4])
  assert.equal(contourWidth(undefined), 1.6)
})

test('trait du contour : le réglage du client passe avant, les autres styles ne changent pas', () => {
  assert.equal(styleParams('contour', undefined, 60).width, 3.2)
  assert.equal(styleParams('contour', { width: 1.6 }, 60).width, 1.6)
  assert.equal(styleParams('contour', { every: 60 }, 60).width, 3.2)
  assert.equal(styleParams('contour').width, 1.6)
  assert.equal(styleParams('echo', {}, 60).width, 1.4)
  assert.equal(styleParams('lines', {}, 60).width, 1.6)
})
