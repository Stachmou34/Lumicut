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
  bundle: true, external: ['@fontsource/*'], format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], write: false, logLevel: 'silent',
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

test('acrylique : une seule plaque à plat ; une fois pliée, le panneau fait 600 × 300 × 20 mm', () => {
  const { pieces, warnings, thicknessMm, fold } = lib.computePieces({ ...M, openings: [square(200, 100, 50)], holes })
  assert.deepEqual(warnings, [])
  assert.equal(pieces.length, 1)
  const [plate] = pieces
  // Pli par défaut : rayon intérieur = épaisseur, fibre neutre au milieu
  assert.equal(thicknessMm, 4)
  assert.ok(Math.abs(fold.lossMm - (16 - 3 * Math.PI)) < 1e-9)
  const [x0, y0, x1, y1] = box(plate.contour)
  near([x1 - x0, y1 - y0], [600 + 40 - 2 * fold.lossMm, 300 + 40 - 2 * fold.lossMm])
  near([x0, y0, x1, y1], plate.bounds)
  // Repliage : partie plate de la façade + deux arrondis extérieurs (rayon + épaisseur) = cote finie ; bord = 20 mm
  const outside = fold.radiusMm + thicknessMm
  const flat = -y0 + outside - fold.arc
  assert.ok(Math.abs(flat + outside - 20) < 0.001, `bord de ${flat + outside} mm`)
  // Le motif et les trous restent à leur place sur la façade finie
  near(box(plate.openings[0]), [200, 100, 250, 150])
  assert.deepEqual(plate.circles.map(c => [c.x, c.y, c.r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), [[30, 30, 5], [30, 270, 5], [570, 30, 5], [570, 270, 5]])
  // Axes des plis au milieu de chaque arrondi, sur les quatre côtés
  assert.equal(plate.folds.length, 4)
  near(plate.folds[0].flat(), [0, outside - fold.arc / 2, 600, outside - fold.arc / 2])
  // Encoche du câble (14 × 8 mm) au milieu du rabat du bas, ouverte côté mur
  near(box(plate.contour.filter(p => p[0] > 290 && p[0] < 310 && p[1] < 0)), [293, y0, 307, y0 + 8])
})

test('angles : une fois relevés, les rabats voisins ne se touchent pas, même avec un kerf large', () => {
  for (const kerfMm of [0, 0.2, 0.6]) {
    for (const radiusMm of [0, 2, 4, 6]) {
      const { pieces: [plate], fold } = lib.computePieces({ ...M, openings: [square(200, 100, 50)], kerfMm, bend: { radiusMm } })
      const [part] = [plate.contour]
      // Partie droite du rabat droit : elle s'arrête avant la face intérieure du rabat du bas (4 mm)
      const right = part.filter(p => p[0] > plate.bounds[2] - 0.5)
      const low = Math.min(...right.map(p => p[1])) + kerfMm / 2
      assert.ok(low >= 4 + 0.29, `rayon ${radiusMm}, kerf ${kerfMm} : ${low}`)
      // La fente entre l'arrondi du côté et le rabat du bas existe toujours dans le fichier
      const o = fold.outside
      assert.ok(part.some(p => Math.abs(p[0] - (600 - o + kerfMm / 2)) < 0.01 && p[1] < o + 1), 'fente absente')
    }
  }
})

test('réglages du pli : perte mesurée appliquée, rayon impossible refusé', () => {
  const { pieces: [plate] } = lib.computePieces({ ...M, openings: [square(200, 100, 50)], bend: { radiusMm: 4, lossMm: 6 } })
  near([box(plate.contour)[2] - box(plate.contour)[0]], [628])
  assert.throws(() => lib.computePieces({ ...M, bend: { radiusMm: 8 } }), /Rayon de pli trop grand/)
})

test('kerf : pièces agrandies et ouvertures réduites d’un demi-trait, partout', () => {
  const { pieces: [plate] } = lib.computePieces({ ...M, openings: [square(200, 100, 50)], holes, kerfMm: 0.2 })
  near(box(plate.contour), plate.bounds.map((v, i) => v + (i < 2 ? -0.1 : 0.1)))
  near(box(plate.openings[0]), [200.1, 100.1, 249.9, 149.9])
  assert.ok(plate.circles.every(c => Math.abs(c.r - 4.9) < 1e-9))
  assert.throws(() => lib.computePieces({ ...M, kerfMm: 5 }), /Kerf/)
})

test('bois et MDF : pas de pli, façade de 6 mm et quatre bandes de 14 mm', () => {
  const { pieces, thicknessMm, fold } = lib.computePieces({ ...M, material: 'birch-plywood', openings: [square(100, 80, 20)], kerfMm: 0.2 })
  assert.equal(fold, null)
  assert.equal(thicknessMm, 6)
  const [face, top, bottom, left, right] = pieces
  near(box(face.contour), [-0.1, -0.1, 600.1, 300.1])
  near(box(top.contour), [-0.1, -0.1, 600.1, 14.1])
  near(box(left.contour), [-0.1, -0.1, 288.1, 14.1]) // entre les bandes du haut et du bas (6 mm chacune)
  near(box(right.contour), [-0.1, -0.1, 288.1, 14.1])
  assert.equal(bottom.contour.length, 8)
})

test('avertissements : morceau qui tombe, découpe au bord, trou de fixation touché, rien à découper', () => {
  const run = openings => lib.computePieces({ ...M, openings, holes })
  const ring = run([square(200, 100, 50), square(210, 110, 30)])
  assert.equal(ring.pieces[0].islands.length, 1)
  assert.match(ring.warnings.join(), /1 morceau de matière se détache /)
  assert.match(run([square(5, 100, 50)]).warnings.join(), /zone du pli/)
  assert.match(lib.computePieces({ ...M, material: 'mdf-black', openings: [square(-10, 100, 50)] }).warnings.join(), /bord du panneau/)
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
  const { pieces } = lib.computePieces({ ...M, material: 'mdf-black', openings: [square(200, 100, 50)], holes, kerfMm: 0.2 })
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

test('plaque pliée : axes des plis sur un calque à part, hors longueur de découpe', () => {
  const { pieces } = lib.computePieces({ ...M, openings: [square(200, 100, 50)], holes })
  const sheet = lib.cutSheet(pieces)
  const folds = sheet.entities.filter(e => e.layer === lib.FOLD_LAYER)
  assert.equal(folds.length, 4)
  assert.equal(lib.cutLength(sheet.entities), lib.cutLength(sheet.entities.filter(e => e.layer !== lib.FOLD_LAYER)))
  const inside = v => v.every(([x, y]) => x >= 0 && y >= 0 && x <= sheet.width && y <= sheet.height)
  assert.ok(sheet.entities.every(e => inside(e.ring ?? e.line ?? [[e.circle.x, e.circle.y]])))
  assert.equal(lib.toDxf(sheet).split('\r\n').filter(l => l === 'LINE').length, 4)
})
