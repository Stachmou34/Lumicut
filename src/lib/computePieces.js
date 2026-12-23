// Pièces à découper pour un panneau, en millimètres réels : la façade (découpes du motif et du texte, trous de
// fixation) et les quatre bandes qui forment les bords du U, collées au dos de la façade. Mêmes cotes que la vue 3D
// (lib/panelProfile.js, lib/fixings.js, lib/stripLayout.js).
// Le kerf (largeur de matière brûlée par le laser) est appliqué ici, et nulle part ailleurs : le laser suit le
// milieu de son trait, donc chaque pièce est agrandie d'un demi-trait et chaque ouverture réduite d'autant.
// Une fois découpées, les pièces ont exactement les cotes demandées.
// Repère de chaque pièce : origine au coin bas gauche de sa forme finie, x vers la droite, y vers le haut ;
// la façade est vue de face.
import ClipperLib from 'clipper-lib'
import { panelProfile } from './panelProfile'
import { NOTCH_WIDTH_MM, NOTCH_DEPTH_MM } from './stripLayout'

// Calcul en entiers (Clipper) : 1 unité = 0,1 µm
const SCALE = 1e4
// Ouvertures et morceaux plus petits : poussières du tracé, ignorés (mm²)
const MIN_AREA_MM2 = 0.05
const MIN_ISLAND_MM2 = 0.5
export const MAX_KERF_MM = 1

const toPath = ring => ring.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }))
const toRing = path => path.map(p => [p.X / SCALE, p.Y / SCALE])
const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]]
const { ptSubject, ptClip, ctDifference, ctIntersection, pftEvenOdd, pftNonZero } = {
  ptSubject: ClipperLib.PolyType.ptSubject,
  ptClip: ClipperLib.PolyType.ptClip,
  ctDifference: ClipperLib.ClipType.ctDifference,
  ctIntersection: ClipperLib.ClipType.ctIntersection,
  pftEvenOdd: ClipperLib.PolyFillType.pftEvenOdd,
  pftNonZero: ClipperLib.PolyFillType.pftNonZero,
}

function boolean(type, subject, clip, clipRule = pftEvenOdd) {
  const c = new ClipperLib.Clipper()
  c.AddPaths(subject, ptSubject, true)
  c.AddPaths(clip, ptClip, true)
  const out = new ClipperLib.Paths()
  c.Execute(type, out, pftNonZero, clipRule)
  return out
}

const areaMm2 = path => Math.abs(ClipperLib.Clipper.Area(path)) / (SCALE * SCALE)
const circlePath = ({ x, y, r }) => toPath(Array.from({ length: 96 }, (_, i) => {
  const a = (i / 96) * 2 * Math.PI
  return [x + r * Math.cos(a), y + r * Math.sin(a)]
}))

// Matière (chemins Clipper) → contours extérieurs et ouvertures suivis par le laser, kerf compris
function kerfed(paths, kerfMm) {
  const tree = new ClipperLib.PolyTree()
  // Angles vifs gardés vifs (onglet), limité pour les pointes très aiguës
  const offset = new ClipperLib.ClipperOffset(2, 0.01 * SCALE)
  offset.AddPaths(paths, ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon)
  offset.Execute(tree, (kerfMm / 2) * SCALE)
  const parts = []
  const visit = node => {
    for (const outer of node.Childs()) {
      const openings = []
      for (const hole of outer.Childs()) {
        if (areaMm2(hole.Contour()) >= MIN_AREA_MM2) openings.push(toRing(hole.Contour()))
        visit(hole) // matière à l'intérieur d'une ouverture : morceau qui tombe
      }
      parts.push({ contour: toRing(outer.Contour()), openings, area: areaMm2(outer.Contour()) })
    }
  }
  visit(tree)
  return parts.sort((a, b) => b.area - a.area)
}

function simplePiece(id, label, ring, width, height, kerfMm) {
  const [part] = kerfed([toPath(ring)], kerfMm)
  return { id, label, width, height, contour: part.contour, openings: [], islands: [], circles: [] }
}

/**
 * width, height : format du panneau (cm) ; material : matière (épaisseur) ;
 * openings : découpes du motif et du texte (mm, règle pair-impair, voir traceOpenings) ;
 * holes : trous de fixation { x, y, r } en cm depuis le centre du panneau (computeFixingHoles) ;
 * kerfMm : largeur du trait du laser.
 * Renvoie { pieces, warnings, thicknessMm }.
 */
export function computePieces({ width, height, material, openings = [], holes = [], kerfMm = 0 }) {
  if (!(kerfMm >= 0 && kerfMm <= MAX_KERF_MM)) throw new Error(`Kerf hors limites (0 à ${MAX_KERF_MM} mm)`)
  const W = width * 10
  const H = height * 10
  const { faceMm, rimMm, hollowMm } = panelProfile(material)
  const warnings = []

  // Façade : le rectangle moins les découpes. Les trous de fixation restent de vrais cercles, sauf si une
  // découpe les touche : ils sont alors fondus avec elle.
  const cuts = openings.map(toPath)
  const circles = []
  const merged = []
  for (const hole of holes) {
    const c = { x: W / 2 + hole.x * 10, y: H / 2 + hole.y * 10, r: hole.r * 10 }
    const touched = boolean(ctIntersection, [circlePath(c)], cuts).reduce((s, p) => s + areaMm2(p), 0) > 0.01
    if (touched) merged.push(circlePath(c))
    else circles.push(c)
  }
  if (merged.length) warnings.push('Une découpe du motif touche un trou de fixation : la fixation ne tiendra pas à cet endroit.')
  let face = boolean(ctDifference, [toPath(rect(W, H))], cuts)
  if (merged.length) face = boolean(ctDifference, face, merged, pftNonZero)
  const [main, ...rest] = kerfed(face, kerfMm)
  if (!main) throw new Error('Il ne reste aucune matière dans la façade')
  const islands = rest.filter(p => p.area >= MIN_ISLAND_MM2)
  if (islands.length) {
    warnings.push(`${islands.length} morceau${islands.length > 1 ? 'x' : ''} de matière se détache${islands.length > 1 ? 'nt' : ''} à la découpe.`)
  }
  if (main.contour.length !== 4) warnings.push('Une découpe du motif ou du texte atteint le bord du panneau.')
  if (!main.openings.length) warnings.push('Aucune découpe : ni motif, ni texte.')

  const facade = {
    id: 'facade', label: 'Façade', width: W, height: H,
    contour: main.contour, openings: main.openings,
    islands: islands.map(({ contour, openings: o }) => ({ contour, openings: o })),
    circles: circles.map(c => ({ ...c, r: c.r - kerfMm / 2 })),
  }

  // Bandes des bords du U : celles du haut et du bas sur toute la largeur, celles des côtés entre elles.
  // Celle du bas porte l'encoche du câble, au milieu, ouverte côté mur (en haut sur le dessin).
  const side = H - 2 * rimMm
  const notch = Math.min(NOTCH_DEPTH_MM, hollowMm - 2)
  const n0 = (W - NOTCH_WIDTH_MM) / 2
  const n1 = n0 + NOTCH_WIDTH_MM
  const bottom = [[0, 0], [W, 0], [W, hollowMm], [n1, hollowMm], [n1, hollowMm - notch], [n0, hollowMm - notch], [n0, hollowMm], [0, hollowMm]]
  const pieces = [
    facade,
    simplePiece('bord-haut', 'Bord du haut', rect(W, hollowMm), W, hollowMm, kerfMm),
    simplePiece('bord-bas', 'Bord du bas (encoche du câble)', bottom, W, hollowMm, kerfMm),
    simplePiece('bord-gauche', 'Bord gauche', rect(side, hollowMm), side, hollowMm, kerfMm),
    simplePiece('bord-droit', 'Bord droit', rect(side, hollowMm), side, hollowMm, kerfMm),
  ]
  return { pieces, warnings, thicknessMm: faceMm }
}

// Place les pièces sur une même planche, sans chevauchement : façade en haut, bandes en dessous.
// Renvoie { width, height, pieces: [{ …pièce, x, y }] } (x, y : coin bas gauche de la forme finie).
export function layoutPieces(pieces, gapMm = 5) {
  const [facade, ...bands] = pieces
  const rows = []
  for (const band of bands) {
    const row = rows.at(-1)
    if (row && row.width + gapMm + band.width <= facade.width) {
      row.items.push({ ...band, x: row.width + gapMm })
      row.width += gapMm + band.width
    } else {
      rows.push({ width: band.width, height: band.height, items: [{ ...band, x: 0 }] })
    }
  }
  let y = gapMm
  const placed = []
  for (const row of rows.reverse()) {
    for (const item of row.items) placed.push({ ...item, x: item.x + gapMm, y })
    y += row.height + gapMm
  }
  return {
    width: facade.width + 2 * gapMm,
    height: y + facade.height + gapMm,
    pieces: [{ ...facade, x: gapMm, y }, ...placed],
  }
}
