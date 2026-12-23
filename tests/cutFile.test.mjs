// Fichier de découpe : cotes réelles en millimètres, kerf, encoche, morceaux qui tombent, écriture DXF et SVG
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const bundle = await build({
  stdin: {
    contents: "export * from './src/lib/computePieces.js'; export * from './src/lib/cutFiles.js'; export * from './src/lib/cutTrace.js'; export { computeFixingHoles } from './src/lib/fixings.js'",
    resolveDir: root,
  },
  bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], write: false, logLevel: 'silent',
})
const lib = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)

const box = ring => {
  const xs = ring.map(p => p[0])
  const ys = ring.map(p => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
const near = (a, b, tol = 0.001) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${a} ≠ ${b}`))
const square = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]]
const M = { width: 60, height: 30, material: 'acrylic-black' }
const holes = lib.computeFixingHoles(60, 30, 'standoff-steel')

test('format M sans kerf : façade de 600 × 300 mm, trous Ø 10 à 30 mm des bords, bandes de 16 mm', () => {
  const { pieces, warnings, thicknessMm } = lib.computePieces({ ...M, openings: [square(200, 100, 50)], holes })
  assert.deepEqual(warnings, [])
  assert.equal(thicknessMm, 4)
  const [face, top, bottom, left, right] = pieces
  near(box(face.contour), [0, 0, 600, 300])
  assert.equal(face.openings.length, 1)
  near(box(face.openings[0]), [200, 100, 250, 150])
  assert.deepEqual(face.circles.map(c => [c.x, c.y, c.r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), [[30, 30, 5], [30, 270, 5], [570, 30, 5], [570, 270, 5]])
  near(box(top.contour), [0, 0, 600, 16])
  near(box(left.contour), [0, 0, 292, 16]) // entre les bandes du haut et du bas (4 mm chacune)
  near(box(right.contour), [0, 0, 292, 16])
  // Encoche du câble : 14 × 8 mm au milieu, ouverte côté mur
  assert.equal(bottom.contour.length, 8)
  const notch = bottom.contour.filter(p => p[0] > 1 && p[0] < 599)
  near(box(notch), [293, 8, 307, 16])
})

test('kerf : pièces agrandies et ouvertures réduites d’un demi-trait, partout', () => {
  const { pieces: [face, top] } = lib.computePieces({ ...M, openings: [square(200, 100, 50)], holes, kerfMm: 0.2 })
  near(box(face.contour), [-0.1, -0.1, 600.1, 300.1])
  near(box(face.openings[0]), [200.1, 100.1, 249.9, 149.9])
  assert.ok(face.circles.every(c => Math.abs(c.r - 4.9) < 1e-9))
  near(box(top.contour), [-0.1, -0.1, 600.1, 16.1])
  assert.throws(() => lib.computePieces({ ...M, kerfMm: 5 }), /Kerf/)
})

test('bois : façade de 6 mm, bandes de 14 mm', () => {
  const { pieces, thicknessMm } = lib.computePieces({ width: 40, height: 20, material: 'birch-plywood', openings: [square(100, 80, 20)] })
  assert.equal(thicknessMm, 6)
  near(box(pieces[1].contour), [0, 0, 400, 14])
  near(box(pieces[3].contour), [0, 0, 188, 14])
})

test('avertissements : morceau qui tombe, découpe au bord, trou de fixation touché, rien à découper', () => {
  const run = openings => lib.computePieces({ ...M, openings, holes })
  const ring = run([square(200, 100, 50), square(210, 110, 30)])
  assert.equal(ring.pieces[0].islands.length, 1)
  assert.match(ring.warnings.join(), /1 morceau de matière se détache /)
  assert.match(run([square(-10, 100, 50)]).warnings.join(), /bord du panneau/)
  const hit = run([square(25, 25, 40)])
  assert.match(hit.warnings.join(), /trou de fixation/)
  assert.equal(hit.pieces[0].circles.length, 3)
  assert.match(run([]).warnings.join(), /Aucune découpe/)
})

test('suivi du masque : un disque est retrouvé à quelques centièmes de millimètre', () => {
  // Disque de rayon 12,3 mm, dessiné avec anticrénelage à 0,2 mm par pixel
  const mm = 0.2
  const w = 200
  const h = 160
  const [cx, cy, r] = [20.05, 13.7, 12.3]
  const values = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let inside = 0
      for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
        if (Math.hypot((x + (a + 0.5) / 8) * mm - cx, (h - y - (b + 0.5) / 8) * mm - cy) <= r) inside++
      }
      values[y * w + x] = Math.round((inside / 64) * 255)
    }
  }
  const rings = lib.traceGrid(values, w, h, mm)
  assert.equal(rings.length, 1)
  assert.ok(rings[0].length < 200, `${rings[0].length} points`)
  const worst = Math.max(...rings[0].map(([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - r)))
  assert.ok(worst < 0.05, `écart ${worst} mm`)
})

test('planche : aucune pièce ne se chevauche ; DXF et SVG aux mêmes cotes, contours en dernier', () => {
  const { pieces } = lib.computePieces({ ...M, openings: [square(200, 100, 50)], holes, kerfMm: 0.2 })
  const placed = lib.layoutPieces(pieces).pieces
  assert.equal(placed.length, 5)
  const boxes = placed.map(p => box(p.contour).map((v, i) => v + (i % 2 ? p.y : p.x)))
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => {
    assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], 'pièces superposées')
  }))
  const sheet = lib.cutSheet(pieces)
  assert.ok(boxes.every(b => b[0] >= 0 && b[1] >= 0 && b[2] <= sheet.width && b[3] <= sheet.height))
  const layers = sheet.entities.map(e => e.layer)
  assert.equal(layers.indexOf('CONTOUR'), layers.length - 5)

  const lines = lib.toDxf(sheet).split('\r\n')
  assert.equal(lines.filter(l => l === 'POLYLINE').length, 6)
  assert.equal(lines.filter(l => l === 'CIRCLE').length, 4)
  assert.ok(!lines.includes('TEXT'))
  const svg = lib.toSvg(sheet)
  assert.match(svg, new RegExp(`width="${sheet.width}mm" height="${sheet.height}mm"`))
  assert.equal((svg.match(/<path/g) ?? []).length, 6)
})
