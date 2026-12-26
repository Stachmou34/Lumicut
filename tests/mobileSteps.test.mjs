// Parcours du studio sur téléphone : correspondance avec les étapes de l'ordinateur, corrections, place du texte
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/lib/mobileSteps.js'",
      "export { STUDIO_STEPS } from './src/lib/studioSteps.js'",
      "export { motifBesideText } from './src/lib/textRoom.js'",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
  write: false,
  logLevel: 'silent',
})
const lib = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

// Mesure de texte du navigateur, remplacée par une largeur fixe par lettre
globalThis.document = { createElement: () => ({ getContext: () => ({ measureText: t => ({ width: t.length * 12 }) }) }) }

test('chaque étape de l\'ordinateur a son écran sur téléphone, et inversement', () => {
  const phone = lib.MOBILE_STEPS.map(s => s.id)
  const desktop = lib.STUDIO_STEPS.map(s => s.id)
  for (const id of desktop) assert.ok(phone.includes(lib.mobileStep(id).id), id)
  assert.equal(lib.mobileStep('led').id, 'finish')
  assert.equal(lib.mobileStep(undefined).id, 'motif')
  for (const id of phone) assert.ok(desktop.includes(lib.desktopStepId(id)), id)
})

test('un problème de découpe mène au bon réglage', () => {
  assert.deepEqual(lib.fixTarget('motif', {}), { step: 'motif' })
  assert.deepEqual(lib.fixTarget('custom', { textIslands: 2 }), { sheet: 'text' })
  assert.deepEqual(lib.fixTarget('custom', { stripBand: { textInBand: true } }), { sheet: 'text' })
  assert.deepEqual(lib.fixTarget('custom', { textIslands: 0, stripBand: { motifInBand: true } }), { sheet: 'place' })
})

test('le motif laisse sa place au texte, sans le toucher', () => {
  const design = {
    width: 60, height: 30, showText: true, textContent: 'Léa', textSecondary: '', textFont: 'x', textSize: 70,
    textAlign: 'center', textPosition: 'bottom', textLetterSpacing: 0, textX: null, textY: null, stripBandMm: 21,
  }
  const bottom = lib.motifBesideText(design, 90, 21)
  assert.ok(bottom.motifScale >= 40 && bottom.motifScale < 90)
  assert.ok(bottom.motifY < 0, 'texte en bas : le motif monte')
  // Bord bas du motif au-dessus du haut du texte (180 − 62 % de la hauteur de police)
  assert.ok(100 + bottom.motifY + bottom.motifScale <= 180 - 21 * 0.62)
  assert.ok(lib.motifBesideText({ ...design, textPosition: 'top' }, 90, 21).motifY > 0, 'texte en haut : le motif descend')
  assert.equal(lib.motifBesideText({ ...design, textContent: '' }, 90, 21), null)
  assert.equal(lib.motifBesideText({ ...design, textPosition: 'center' }, 90, 21), null)
  assert.equal(lib.motifBesideText({ ...design, fullPanel: true }, 90, 21), null)
})

test('alerte de découpe : seulement ce qui bloque ou se corrige', () => {
  assert.equal(lib.cutNotice(null), null)
  assert.equal(lib.cutNotice({ status: 'bad', pending: true }), null)
  assert.equal(lib.cutNotice({ status: 'ok' }), null)
  assert.equal(lib.cutNotice({ status: 'bad' }), 'blocked')
  assert.equal(lib.cutNotice({ status: 'warn', stripBand: {} }), 'fix')
  assert.equal(lib.cutNotice({ status: 'warn' }), 'fine')
})
