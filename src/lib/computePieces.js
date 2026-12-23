// Pièces à découper pour un panneau, en millimètres réels. Mêmes cotes que la vue 3D (lib/panelProfile.js,
// lib/fixings.js, lib/stripLayout.js).
// Acrylique : une seule plaque, avec les découpes du motif et du texte, les trous de fixation et quatre rabats, pliés
// à chaud vers l'arrière pour former les bords du U. Bois et MDF, qui ne se plient pas : une façade et quatre bandes.
// Le kerf (largeur de matière brûlée par le laser) est appliqué ici, et nulle part ailleurs : le laser suit le
// milieu de son trait, donc chaque pièce est agrandie d'un demi-trait et chaque ouverture réduite d'autant.
// Une fois découpées, les pièces ont exactement les cotes demandées.
// Repère de chaque pièce : coin bas gauche de sa forme finie, x vers la droite, y vers le haut ; la façade est vue
// de face. Les rabats d'une plaque à plat dépassent de la forme finie (bounds : emprise de la pièce à plat).
import ClipperLib from 'clipper-lib'
import { panelProfile, isFolded } from './panelProfile'
import { NOTCH_WIDTH_MM, NOTCH_DEPTH_MM } from './stripLayout'

// Calcul en entiers (Clipper) : 1 unité = 0,1 µm
const SCALE = 1e4
// Ouvertures et morceaux plus petits : poussières du tracé, ignorés (mm²)
const MIN_AREA_MM2 = 0.05
const MIN_ISLAND_MM2 = 0.5
export const MAX_KERF_MM = 1
// Jeu entre deux rabats dans les angles (mm) : ils se rejoignent sans se gêner au pliage
export const CORNER_GAP_MM = 0.3
// Longueur plate minimale d'un rabat après l'arrondi du pli (mm) : la place de l'encoche du câble
const MIN_FLAT_MM = NOTCH_DEPTH_MM + 2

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
  return { id, label, width, height, bounds: [0, 0, width, height], contour: part.contour, openings: [], islands: [], circles: [], folds: [] }
}

/**
 * Pli à 90° d'une plaque d'épaisseur t. radiusMm : rayon intérieur ; lossMm : perte au pli, c'est-à-dire la longueur
 * à retirer à la somme des deux cotes extérieures pour obtenir la longueur à plat. Se mesure sur une chute :
 * cote A + cote B après pliage, moins la longueur de départ. Sans mesure, elle est calculée pour une matière
 * qui s'allonge à l'extérieur autant qu'elle se resserre à l'intérieur (fibre neutre au milieu de l'épaisseur).
 */
export function foldSpec(t, { radiusMm = t, lossMm = null } = {}) {
  const outside = radiusMm + t // de l'extérieur du bord au début de l'arrondi
  const loss = lossMm ?? 2 * outside - (Math.PI / 2) * (radiusMm + t / 2)
  return { radiusMm, outside, lossMm: loss, arc: 2 * outside - loss }
}

// Contour à plat de la plaque pliée et axes des plis, dans le repère de la façade finie (0 → W, 0 → H).
// Les rabats du haut et du bas couvrent toute la largeur ; ceux des côtés se logent entre eux.
function foldedOutline(W, H, depthMm, t, fold, kerfMm) {
  const o = fold.outside
  const flat = depthMm - o
  if (!(fold.arc > 0)) throw new Error('Perte au pli trop grande pour cette épaisseur')
  if (flat < MIN_FLAT_MM) throw new Error(`Rayon de pli trop grand : il ne reste que ${flat.toFixed(1)} mm de bord plat sur ${depthMm} mm`)
  // Ce que chaque rabat ajoute au-delà de la façade finie
  const e = fold.arc + flat - o
  // Jeu toujours plus large que le trait du laser : sinon la fente entre deux rabats ne pourrait pas être découpée
  const g = Math.max(CORNER_GAP_MM, kerfMm + 0.1)
  // Côté : l'arrondi s'arrête au rabat voisin ; la partie droite, une fois relevée, va jusqu'à sa face intérieure
  const ear = Math.max(o - t - g, -g)
  const earX = Math.max(fold.arc, o + g) - o // début de la partie droite, au-delà de la façade finie
  const notch = Math.min(NOTCH_DEPTH_MM, flat - 2)
  const n0 = (W - NOTCH_WIDTH_MM) / 2
  const n1 = n0 + NOTCH_WIDTH_MM
  // Demi-hauteur des côtés, depuis le bas : arrondi, puis partie droite
  const y0 = o + g
  const y1 = o - ear
  const ring = [
    [0, -e], [n0, -e], [n0, -e + notch], [n1, -e + notch], [n1, -e], [W, -e], // rabat du bas, encoche ouverte côté mur
    [W, o], [W - o, o], [W - o, y0], [W + earX, y0], [W + earX, y1], [W + e, y1],
    [W + e, H - y1], [W + earX, H - y1], [W + earX, H - y0], [W - o, H - y0], [W - o, H - o], [W, H - o],
    [W, H + e], [0, H + e],
    [0, H - o], [o, H - o], [o, H - y0], [-earX, H - y0], [-earX, H - y1], [-e, H - y1],
    [-e, y1], [-earX, y1], [-earX, y0], [o, y0], [o, o], [0, o],
  ]
  const axis = o - fold.arc / 2 // milieu de l'arrondi : là où chauffer
  const folds = [
    [[0, axis], [W, axis]], [[0, H - axis], [W, H - axis]],
    [[axis, y0], [axis, H - y0]], [[W - axis, y0], [W - axis, H - y0]],
  ]
  return { ring, folds, extra: e, flat }
}

/**
 * width, height : format du panneau (cm) ; material : matière (épaisseur) ;
 * openings : découpes du motif et du texte (mm, règle pair-impair, voir traceOpenings) ;
 * holes : trous de fixation { x, y, r } en cm depuis le centre du panneau (computeFixingHoles) ;
 * kerfMm : largeur du trait du laser ; bend : { radiusMm, lossMm } du pli, voir foldSpec (acrylique seulement).
 * Renvoie { pieces, warnings, thicknessMm, fold } (fold : cotes du pli, null si les bords ne sont pas pliés).
 */
export function computePieces({ width, height, material, openings = [], holes = [], kerfMm = 0, bend = {} }) {
  if (!(kerfMm >= 0 && kerfMm <= MAX_KERF_MM)) throw new Error(`Kerf hors limites (0 à ${MAX_KERF_MM} mm)`)
  const W = width * 10
  const H = height * 10
  const { depthMm, faceMm, rimMm, hollowMm } = panelProfile(material)
  const warnings = []
  const fold = isFolded(material) ? foldSpec(faceMm, bend) : null
  const outline = fold ? foldedOutline(W, H, depthMm, faceMm, fold, kerfMm) : null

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
  let face = boolean(ctDifference, [toPath(outline ? outline.ring : rect(W, H))], cuts)
  if (merged.length) face = boolean(ctDifference, face, merged, pftNonZero)
  const [main, ...rest] = kerfed(face, kerfMm)
  if (!main) throw new Error('Il ne reste aucune matière dans la façade')
  const islands = rest.filter(p => p.area >= MIN_ISLAND_MM2)
  if (islands.length) {
    warnings.push(`${islands.length} morceau${islands.length > 1 ? 'x' : ''} de matière se détache${islands.length > 1 ? 'nt' : ''} à la découpe.`)
  }
  // Zone à garder pleine : jusqu'au bord, ou jusqu'au début de l'arrondi du pli
  const edge = fold ? fold.outside : 0.01
  if (openings.some(r => r.some(([x, y]) => x < edge || y < edge || x > W - edge || y > H - edge))) {
    warnings.push(fold
      ? 'Une découpe du motif ou du texte entre dans la zone du pli : la plaque risque de casser au pliage.'
      : 'Une découpe du motif ou du texte atteint le bord du panneau.')
  }
  if (!main.openings.length) warnings.push('Aucune découpe : ni motif, ni texte.')

  const facade = {
    id: 'facade', label: fold ? 'Plaque à plat, bords à plier' : 'Façade', width: W, height: H,
    bounds: outline ? [-outline.extra, -outline.extra, W + outline.extra, H + outline.extra] : [0, 0, W, H],
    folds: outline?.folds ?? [],
    contour: main.contour, openings: main.openings,
    islands: islands.map(({ contour, openings: o }) => ({ contour, openings: o })),
    circles: circles.map(c => ({ ...c, r: c.r - kerfMm / 2 })),
  }

  if (fold) return { pieces: [facade], warnings, thicknessMm: faceMm, fold }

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
  return { pieces, warnings, thicknessMm: faceMm, fold: null }
}

// Place les pièces sur une même planche, sans chevauchement : façade en haut, bandes éventuelles en dessous.
// Renvoie { width, height, pieces: [{ …pièce, x, y }] } (x, y : place du repère de la pièce sur la planche).
export function layoutPieces(pieces, gapMm = 5) {
  const sized = pieces.map(p => ({ p, w: p.bounds[2] - p.bounds[0], h: p.bounds[3] - p.bounds[1] }))
  const [facade, ...bands] = sized
  const place = ({ p }, x, y) => ({ ...p, x: x - p.bounds[0], y: y - p.bounds[1] })
  const rows = []
  for (const band of bands) {
    const row = rows.at(-1)
    if (row && row.w + gapMm + band.w <= facade.w) {
      row.items.push({ band, x: row.w + gapMm })
      row.w += gapMm + band.w
    } else {
      rows.push({ w: band.w, h: band.h, items: [{ band, x: 0 }] })
    }
  }
  let y = gapMm
  const placed = []
  for (const row of rows.reverse()) {
    for (const { band, x } of row.items) placed.push(place(band, x + gapMm, y))
    y += row.h + gapMm
  }
  return { width: facade.w + 2 * gapMm, height: y + facade.h + gapMm, pieces: [place(facade, gapMm, y), ...placed] }
}
