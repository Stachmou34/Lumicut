// Lumière renvoyée dans le creux du U, pour le rendu temps réel de la vue 3D.
// La lumière directe du ruban sur le support (mur ou plafond) est calculée exactement dans le shader
// (haloLight). Restent les rebonds : le support renvoie la lumière vers le dos du panneau, qui la renvoie
// vers le support, et ainsi de suite. Un dos blanc (de série sur l'acrylique noir et fumé) ou clair (bouleau,
// acrylique blanc) éclaire ainsi le centre du motif bien plus que la lumière directe seule.
// On les calcule ici par tracé de photons (cavitySim), pour chaque morceau de ruban (chacun a sa couleur),
// sur la surface où la vue 3D dessine la lumière du ruban : le panneau et une marge autour.
// Calcul progressif, fait en tâche de fond (bounceField.worker.js) : une première image en quelques
// centièmes de seconde, de plus en plus nette ensuite.
// Unités : éclairement du support pour une luminance du ruban de 1 (comme rectFactor dans haloLight).

import { createCavityTracer } from './cavitySim.js'

// Lissage du relevé (écart-type, m) : enlève le bruit des photons sans effacer la forme de la lumière des
// rebonds, qui varie sur plusieurs centimètres (l'échelle du déport). Pendant le calcul, avec encore peu de
// photons, le lissage est plus large (en 1 / √photons, bruit constant), puis se resserre jusqu'à SMOOTHING
// une fois SMOOTH_PHOTONS photons tracés.
const SMOOTHING = 0.015
const SMOOTH_PHOTONS = 1500000

// Grille du relevé, qui couvre exactement la surface dessinée (panneau + marge de chaque côté) :
// mailles d'environ 1 cm (au moins 6 mm), au plus maxCells sur le grand côté
export function bounceGrid(width, height, margin, maxCells = 144) {
  const w = width + 2 * margin
  const h = height + 2 * margin
  const bin = Math.max(0.006, Math.max(w, h) / maxCells)
  const nx = Math.max(8, Math.round(w / bin))
  const ny = Math.max(8, Math.round(h / bin))
  return { nx, ny, binX: w / nx, binY: h / ny, x0: -w / 2, y0: -h / 2 }
}

// Noyau gaussien normalisé (écart-type s en mailles)
function gaussian(s) {
  const r = Math.max(1, Math.ceil(3 * s))
  const k = new Float32Array(2 * r + 1)
  let sum = 0
  for (let i = -r; i <= r; i++) {
    k[i + r] = Math.exp(-(i * i) / (2 * s * s))
    sum += k[i + r]
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum
  return { k, r }
}

// Flou gaussien séparable sur des valeurs RVB entrelacées (nx × ny), bords recopiés
export function blurRGB(src, nx, ny, sx, sy) {
  const tmp = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  const gx = gaussian(sx)
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      let r = 0
      let g = 0
      let b = 0
      for (let i = -gx.r; i <= gx.r; i++) {
        const o = (y * nx + Math.min(nx - 1, Math.max(0, x + i))) * 3
        const w = gx.k[i + gx.r]
        r += w * src[o]
        g += w * src[o + 1]
        b += w * src[o + 2]
      }
      const o = (y * nx + x) * 3
      tmp[o] = r
      tmp[o + 1] = g
      tmp[o + 2] = b
    }
  }
  const gy = gaussian(sy)
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      let r = 0
      let g = 0
      let b = 0
      for (let i = -gy.r; i <= gy.r; i++) {
        const o = (Math.min(ny - 1, Math.max(0, y + i)) * nx + x) * 3
        const w = gy.k[i + gy.r]
        r += w * tmp[o]
        g += w * tmp[o + 1]
        b += w * tmp[o + 2]
      }
      const o = (y * nx + x) * 3
      out[o] = r
      out[o + 1] = g
      out[o + 2] = b
    }
  }
  return out
}

// Valeur d'un relevé (une valeur par maille) au point (x, y), par interpolation bilinéaire
export function sampleGrid(values, grid, x, y) {
  const fx = Math.min(grid.nx - 1, Math.max(0, (x - grid.x0) / grid.binX - 0.5))
  const fy = Math.min(grid.ny - 1, Math.max(0, (y - grid.y0) / grid.binY - 0.5))
  const i = Math.min(grid.nx - 2, Math.floor(fx))
  const j = Math.min(grid.ny - 2, Math.floor(fy))
  const u = fx - i
  const v = fy - j
  const at = (a, b) => values[b * grid.nx + a]
  return (1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) + v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1))
}

// Lumière des rebonds (luminance, tous les morceaux de ruban, ruban blanc) sur la zone du motif (moitié
// centrale du panneau en largeur et en hauteur, 5 × 5 points) et sous le ruban du haut : mêmes points que
// motifLightRatio (haloLight) pour la lumière directe
export function bounceStats(tiles, grid, { width, height, face, stripW }) {
  const lum = new Float32Array(grid.nx * grid.ny)
  for (const t of tiles) {
    for (let c = 0; c < lum.length; c++) lum[c] += 0.2126 * t[c * 3] + 0.7152 * t[c * 3 + 1] + 0.0722 * t[c * 3 + 2]
  }
  let sum = 0
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) sum += sampleGrid(lum, grid, (i / 4 - 0.5) * 0.5 * width, (j / 4 - 0.5) * 0.5 * height)
  }
  return { center: sum / 25, under: sampleGrid(lum, grid, 0, height / 2 - face - stripW / 2) }
}

// Calcul progressif des rebonds. request :
// panel : géométrie du creux (cavityGeometry : width, height, face, depth, gap, stripW, stripH, strips,
//   emitters ; gap = distance du support au dos du U) ;
// surfaces : back, rimEdge, outside, strip, wall, wallTint (createCavityTracer) ;
// open ou openMap : découpes du motif ; margin : marge de la surface dessinée autour du panneau ;
// maxCells, seed.
// step(n) ajoute n photons et renvoie le relevé lissé : un tableau RVB par morceau de ruban (tiles),
// la grille, le nombre de photons et les moyennes utiles à l'exposition (stats).
export function createBounceField({ panel, surfaces = {}, open = 0.1, openMap = null, margin = 0.15, maxCells = 144, seed = 7 }) {
  const grid = bounceGrid(panel.width, panel.height, margin, maxCells)
  const tracer = createCavityTracer(panel, { ...surfaces, open, openMap, grid, perEmitter: true, seed })
  return {
    grid,
    get photons() { return tracer.photons },
    step(count) {
      tracer.run(count)
      const res = tracer.result()
      const sigma = SMOOTHING * Math.sqrt(Math.max(1, SMOOTH_PHOTONS / res.photons))
      const sx = Math.max(1, sigma / grid.binX)
      const sy = Math.max(1, sigma / grid.binY)
      const tiles = res.bounce.map(f => blurRGB(f, grid.nx, grid.ny, sx, sy))
      return { grid, tiles, photons: res.photons, share: res.share, stats: bounceStats(tiles, grid, panel) }
    },
  }
}
