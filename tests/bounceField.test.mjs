// Rebonds dans le creux pour la vue 3D : relevé par morceau de ruban cohérent avec la simulation complète,
// dos blanc qui éclaire le centre du motif, teinte du mur, exposition qui n'a plus besoin de s'allonger
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCavityTracer, cavityGeometry } from '../src/lib/cavitySim.js'
import { createBounceField, bounceGrid, blurRGB, sampleGrid } from '../src/lib/bounceField.js'
import { surfaceOf, albedoOf, linearRGB, motifLightRatio, nightAdaptation } from '../src/lib/haloLight.js'

const STRIP = { stripW: 0.0145, stripH: 0.006 }
const WALL = { wall: albedoOf('#e9e1d3'), wallTint: linearRGB('#e9e1d3') }
const BLACK = surfaceOf('#0c0c0e', true)
const WHITE = surfaceOf('#eeede9')

test('chaque arrivée sur le mur est soit directe, soit relevée dans les rebonds de son morceau de ruban', () => {
  const t = createCavityTracer({ width: 0.4, height: 0.2, ...STRIP }, { back: WHITE, ...WALL, perEmitter: true, seed: 2 })
  t.run(60000)
  const r = t.result()
  assert.equal(r.bounce.length, 4)
  let worst = 0
  for (let c = 0; c < r.E.length; c++) {
    let b = 0
    for (const f of r.bounce) b += 0.2126 * f[c * 3] + 0.7152 * f[c * 3 + 1] + 0.0722 * f[c * 3 + 2]
    worst = Math.max(worst, Math.abs(r.E[c] - r.direct[c] - b) / Math.max(1e-6, r.E[c]))
  }
  assert.ok(worst < 1e-4, `écart ${worst}`)
})

test('ruban et sources donnés morceau par morceau : même creux que le tour complet par défaut', () => {
  const base = cavityGeometry({ width: 0.6, height: 0.3, ...STRIP })
  const custom = cavityGeometry({ width: 0.6, height: 0.3, ...STRIP, strips: base.boxes.filter(b => b.kind === 'strip').map(b => ({ x0: b.min[0], x1: b.max[0], y0: b.min[1], y1: b.max[1] })), emitters: base.emitters })
  assert.deepEqual(custom.boxes, base.boxes)
  assert.ok(Math.abs(custom.emitArea - base.emitArea) < 1e-12)
})

test('relevé lissé : grille qui couvre la surface dessinée, lissage qui conserve la lumière', () => {
  const g = bounceGrid(1.2, 0.6, 0.15)
  assert.ok(Math.abs(g.nx * g.binX - 1.5) < 1e-9 && Math.abs(g.ny * g.binY - 0.9) < 1e-9)
  assert.ok(g.nx <= 144 && g.binX > 0.009)
  const src = new Float32Array(g.nx * g.ny * 3)
  const mid = (Math.floor(g.ny / 2) * g.nx + Math.floor(g.nx / 2)) * 3
  src[mid] = 1
  const out = blurRGB(src, g.nx, g.ny, 2, 2)
  let sum = 0
  for (let c = 0; c < out.length; c += 3) sum += out[c]
  assert.ok(Math.abs(sum - 1) < 1e-5)
  // Interpolation : une valeur uniforme reste uniforme
  const flat = new Float32Array(g.nx * g.ny).fill(0.3)
  assert.ok(Math.abs(sampleGrid(flat, g, 0.123, -0.2) - 0.3) < 1e-6)
})

// Lumière du motif (zone centrale / sous le ruban), rebonds compris, pour un format XL au mur
function xl(back, outside = BLACK, wall = WALL) {
  const panel = { width: 1.2, height: 0.6, face: 0.004, depth: 0.02, gap: 0.03, ...STRIP }
  const f = createBounceField({ panel, surfaces: { back, rimEdge: outside, outside, ...wall }, margin: 0.15, seed: 4 })
  const res = f.step(250000)
  const ratio = motifLightRatio({ width: 1.2, height: 0.6, gap: 0.03, rim: 0.004, rimDepth: 0.016, ...STRIP, emitW: 0.0087 }, res.stats)
  return { res, ratio }
}

test('format XL : le dos blanc éclaire bien plus le motif, l’exposition n’a plus besoin de s’allonger', () => {
  const black = xl(BLACK)
  const white = xl(WHITE)
  assert.equal(white.res.tiles.length, 4)
  assert.ok(white.ratio > 4 * black.ratio, `blanc ${white.ratio} / noir ${black.ratio}`)
  assert.ok(nightAdaptation(white.ratio) < 1.15, `adaptation dos blanc ${nightAdaptation(white.ratio)}`)
  assert.ok(nightAdaptation(black.ratio) > 1.8, `adaptation dos noir ${nightAdaptation(black.ratio)}`)
})

test('les rebonds prennent la teinte du mur', () => {
  const warm = { wall: albedoOf('#e8c9a0'), wallTint: linearRGB('#e8c9a0') }
  const { res } = xl(WHITE, BLACK, warm)
  let r = 0
  let b = 0
  for (const t of res.tiles) {
    for (let c = 0; c < t.length; c += 3) {
      r += t[c]
      b += t[c + 2]
    }
  }
  assert.ok(r > 1.3 * b, `rouge ${r}, bleu ${b}`)
})
