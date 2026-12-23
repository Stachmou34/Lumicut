// Parcours client : design gardé dans l'onglet, dessin partagé studio / panier, motif de bibliothèque absent
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const bundle = await build({
  stdin: {
    contents: `export * from './src/lib/designDraft.js'; export * from './src/lib/panelDrawing.js'; export { useConfiguratorStore } from './src/store/configuratorStore.js'
      export { loadLibrarySvg, loadLibraryForme } from './src/lib/library/libraryClient.js'`,
    resolveDir: root,
  },
  bundle: true, external: ['@fontsource/*'], format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], write: false, logLevel: 'silent',
  define: { 'import.meta.env': '{"BASE_URL":"/","DEV":false}' },
})
const lib = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const memory = new Map()
globalThis.sessionStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) }
beforeEach(() => memory.clear())

function fakeStore(state) {
  const listeners = []
  const store = {
    state: { ...state, applyDesign: data => Object.assign(store.state, data) },
    getState: () => store.state,
    subscribe: f => listeners.push(f),
    change: patch => { Object.assign(store.state, patch); listeners.forEach(f => f()) },
  }
  return store
}
const wait = ms => new Promise(r => setTimeout(r, ms))

test('page actualisée : le design en cours est retrouvé', async () => {
  const before = fakeStore({ motifId: 'arbre-de-vie', textContent: '' })
  lib.keepDesignDraft(before)
  before.change({ motifId: 'lib:loup', textContent: 'Léa' })
  await wait(350)
  const after = fakeStore({ motifId: 'arbre-de-vie', textContent: '' })
  lib.keepDesignDraft(after)
  assert.equal(after.state.motifId, 'lib:loup')
  assert.equal(after.state.textContent, 'Léa')
})

test('design gardé illisible : ignoré, le studio s’ouvre normalement', () => {
  memory.set('lumicut_draft', '%%%zz')
  const store = fakeStore({ motifId: 'arbre-de-vie' })
  lib.keepDesignDraft(store)
  assert.equal(store.state.motifId, 'arbre-de-vie')
})

const DESIGN = { width: 60, height: 30, motifX: 5, motifY: -4, motifRotation: 10, motifScale: 80, textAlign: 'center', textPosition: 'bottom', textSize: 50, textLetterSpacing: 2, textFont: 'Montserrat' }
const MOTIF = { svg: '<svg viewBox="0 0 24 24"><path fill="black" d="M0 0"/></svg>', fullPanel: false }

test('dessin du panneau : cadre aux proportions, motif placé et recoloré', () => {
  const wide = lib.panelDrawing(DESIGN, MOTIF)
  assert.deepEqual(wide.vb, { x: -100, y: 0, w: 400, h: 200 })
  assert.equal(wide.viewBox, '-100 0 400 200')
  assert.equal(wide.motifTransform, 'translate(105, 96) rotate(10) scale(1,1) scale(0.8) translate(-100,-100)')
  assert.match(wide.motifMarkup, /viewBox="0 0 24 24"/)
  assert.match(lib.recolor(wide.motifMarkup, '#ffa757'), /fill="#ffa757"/)
  assert.deepEqual(lib.panelDrawing({ ...DESIGN, width: 30, height: 60 }, MOTIF).vb, { x: 0, y: -100, w: 200, h: 400 })
})

test('motif absent : la page d’accueil renvoyée par l’hébergeur n’est pas prise pour un dessin', async () => {
  const reply = body => { globalThis.fetch = async () => new Response(body, { status: 200 }) }
  reply('<!doctype html><html><body><svg></svg></body></html>')
  await assert.rejects(lib.loadLibrarySvg('retire'), /Motif introuvable/)
  await assert.rejects(lib.loadLibraryForme('retire'), /Forme introuvable/)
  // L'échec n'est pas gardé en mémoire
  reply('<?xml version="1.0"?>\n<svg viewBox="0 0 1 1"></svg>')
  assert.match(await lib.loadLibrarySvg('retire'), /<svg/)
})

test('design ouvert depuis un lien : rien ne reste du design précédent', () => {
  const store = lib.useConfiguratorStore
  store.setState({ showText: true, textContent: 'Zoé', giftWrap: true, motifRotation: 40 })
  store.getState().openDesign({ motifId: 'lib:loup', sizePreset: 'S' })
  const s = store.getState()
  assert.deepEqual([s.motifId, s.width, s.showText, s.textContent, s.giftWrap, s.motifRotation], ['lib:loup', 40, false, '', false, 0])
})
