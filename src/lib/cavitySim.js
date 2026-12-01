// Lumière dans le creux du panneau en U, par tracé de photons (méthode de Monte-Carlo).
// Le ruban éclaire le mur, le mur renvoie la lumière vers le dos du panneau (dos de la façade et intérieur
// des bords du U), qui la renvoie à son tour vers le mur… Avec un dos sombre, presque toute cette lumière
// renvoyée est perdue ; avec un dos clair, elle fait des allers-retours et gagne le centre du panneau,
// derrière le motif.
// Chaque photon part de la face lumineuse du ruban (émission lambertienne vers le mur) et rebondit
// jusqu'à être absorbé, sortir par les découpes du motif ou s'échapper dans la pièce par la fente
// entre le panneau et le mur. On compte la lumière reçue par le mur, point par point.
// Sert à l'étude du dos clair (scripts/etude-dos-clair.mjs) et à la vue 3D (bounceField) : pour chaque
// morceau de ruban, la lumière qui arrive au mur après au moins un rebond, en couleur (les surfaces
// teintées, mur beige ou bouleau, colorent la lumière qu'elles renvoient).
// Repère du panneau : mur en z = 0, panneau vu de face, origine au centre, mètres.
// Fonctions pures et reproductibles (générateur pseudo-aléatoire à graine).

// Générateur pseudo-aléatoire rapide et reproductible (mulberry32)
export function seededRandom(seed = 1) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Réflexion d'une surface :
// - diffuse : part renvoyée dans toutes les directions (peinture mate, bois, film blanc diffusant) ;
// - index : indice de réfraction d'un vernis ou d'une matière brillante (acrylique : 1,49), qui ajoute un
//   reflet de Fresnel (environ 4 % de face, beaucoup plus en lumière rasante) ;
// - mirror : part renvoyée en miroir (film aluminium, miroir) ;
// - tint (facultatif) : réflectance diffuse par couleur [r, v, b] en lumière linéaire, dont la luminance
//   vaut diffuse (la lumière renvoyée prend la teinte de la surface).
export const SURFACES = {
  // Acrylique noir brillant : presque rien de diffus, le reflet de la surface (indice 1,49, environ 4 %
  // de face selon les fiches du PMMA)
  blackAcrylic: { diffuse: 0.01, index: 1.49, mirror: 0 },
  // Contreplaqué de bouleau brut : estimation d'après la teinte du site (aucune valeur publiée trouvée)
  birch: { diffuse: 0.47, index: 0, mirror: 0 },
  // Peinture blanche mate : facteur de réflexion lumineuse (LRV) des blancs purs du commerce, 84 à 90
  whitePaint: { diffuse: 0.85, index: 0, mirror: 0 },
  // Film réflecteur blanc diffusant pour luminaires : 98 % annoncés (WhiteOptics F16)
  whiteFilm: { diffuse: 0.98, index: 0, mirror: 0 },
  // Papier aluminium ménager, face brillante : environ 86 % dans le visible (mesure publiée), surtout en miroir
  aluminium: { diffuse: 0, index: 0, mirror: 0.86 },
}

// Reflet de Fresnel d'un diélectrique (lumière non polarisée) pour un cosinus d'incidence donné
export function fresnel(cosI, n) {
  const c = Math.min(1, Math.max(0, cosI))
  const sinT = Math.sqrt(Math.max(0, 1 - c * c)) / n
  if (sinT >= 1) return 1
  const cosT = Math.sqrt(1 - sinT * sinT)
  const rs = (c - n * cosT) / (c + n * cosT)
  const rp = (n * c - cosT) / (n * c + cosT)
  return (rs * rs + rp * rp) / 2
}

// Géométrie du creux. Mesures en mètres :
// width, height : panneau ; face : épaisseur de la façade et des bords ; depth : profondeur totale du U ;
// gap : déport (mur → dos du U) ; stripW, stripH : section du ruban ; emitShare : part lumineuse de sa largeur.
// strips : rectangles du ruban posé { x0, x1, y0, y1 } (par défaut le tour complet, contre les bords) ;
// emitters : rectangles lumineux, la ligne des LED (par défaut un par côté, sans recouvrement aux coins).
export function cavityGeometry({
  width, height, face = 0.004, depth = 0.02, gap = 0.03, stripW = 0.0145, stripH = 0.006, emitShare = 0.6,
  strips = null, emitters = null,
}) {
  const hw = width / 2
  const hh = height / 2
  const R = face
  const faceBack = gap + depth - face
  const zLed = faceBack - stripH
  const sw = stripW
  const stripRects = strips ?? [
    { x0: -hw + R, x1: hw - R, y0: hh - R - sw, y1: hh - R },
    { x0: -hw + R, x1: hw - R, y0: -hh + R, y1: -hh + R + sw },
    { x0: -hw + R, x1: -hw + R + sw, y0: -hh + R + sw, y1: hh - R - sw },
    { x0: hw - R - sw, x1: hw - R, y0: -hh + R + sw, y1: hh - R - sw },
  ]
  // Boîtes pleines : façade, bords du U, ruban (collé au fond du creux, contre les bords)
  const boxes = [
    { kind: 'face', min: [-hw, -hh, faceBack], max: [hw, hh, faceBack + face] },
    { kind: 'rim', min: [-hw, hh - R, gap], max: [hw, hh, faceBack] },
    { kind: 'rim', min: [-hw, -hh, gap], max: [hw, -hh + R, faceBack] },
    { kind: 'rim', min: [-hw, -hh + R, gap], max: [-hw + R, hh - R, faceBack] },
    { kind: 'rim', min: [hw - R, -hh + R, gap], max: [hw, hh - R, faceBack] },
    ...stripRects.map(r => ({ kind: 'strip', min: [r.x0, r.y0, zLed], max: [r.x1, r.y1, faceBack] })),
  ]
  const e = sw * emitShare
  const cx = hw - R - sw / 2
  const cy = hh - R - sw / 2
  const emitRects = (emitters ?? [
    { x0: -cx - e / 2, x1: cx + e / 2, y0: cy - e / 2, y1: cy + e / 2 },
    { x0: -cx - e / 2, x1: cx + e / 2, y0: -cy - e / 2, y1: -cy + e / 2 },
    { x0: -cx - e / 2, x1: -cx + e / 2, y0: -cy + e / 2, y1: cy - e / 2 },
    { x0: cx - e / 2, x1: cx + e / 2, y0: -cy + e / 2, y1: cy - e / 2 },
  ]).map(r => ({ x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1, area: Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0) }))
  return { hw, hh, R, gap, faceBack, zLed, boxes, emitters: emitRects, emitArea: emitRects.reduce((s, r) => s + r.area, 0) }
}

// Luminance relative d'une couleur linéaire [r, v, b]
const luminanceOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b

// Surface prête pour le calcul : facteurs de teinte appliqués au poids du photon à chaque rebond diffus
function prepareSurface(s) {
  const diffuse = s.diffuse ?? 0
  const t = s.tint && diffuse > 0 ? s.tint : null
  return {
    index: s.index ?? 0,
    mirror: s.mirror ?? 0,
    diffuse,
    tr: t ? t[0] / diffuse : 1,
    tg: t ? t[1] / diffuse : 1,
    tb: t ? t[2] / diffuse : 1,
  }
}

// Traceur réutilisable : run(n) ajoute n photons aux relevés (calcul progressif), result() les renvoie.
// Options :
// back : surface du dos de la façade et de l'intérieur des bords du U ; rimEdge : tranche des bords (côté mur) ;
// outside : extérieur du panneau ; strip : ruban (silicone blanc) ; wall : réflectance du mur (diffus),
// wallTint : sa couleur en lumière linéaire (facultatif) ;
// open : part de la façade ouverte par les découpes du motif (répartie uniformément), ou openMap
// { nx, ny, data } : part ouverte maille par maille sur la façade (ligne 0 en bas) ;
// seed ; margin et bin : zone et maille du relevé sur le mur (m), ou grid { x0, y0, nx, ny, binX, binY } ;
// perEmitter : relève aussi, pour chaque rectangle lumineux, la lumière arrivée au mur après au moins un
// rebond, en couleur (r, v, b entrelacés).
export function createCavityTracer(geometryParams, {
  back = SURFACES.blackAcrylic, rimEdge = SURFACES.blackAcrylic, outside = SURFACES.blackAcrylic,
  strip = { diffuse: 0.7, index: 0, mirror: 0 }, wall = 0.8, wallTint = null, open = 0.1, openMap = null,
  seed = 1, margin = 0.15, bin = 0.005, grid = null, perEmitter = false, maxBounces = 400,
} = {}) {
  const g = cavityGeometry(geometryParams)
  const rand = seededRandom(seed)
  const nx = grid?.nx ?? Math.ceil((2 * (g.hw + margin)) / bin)
  const ny = grid?.ny ?? Math.ceil((2 * (g.hh + margin)) / bin)
  const binX = grid?.binX ?? bin
  const binY = grid?.binY ?? bin
  const x0 = grid?.x0 ?? (-nx * binX) / 2
  const y0 = grid?.y0 ?? (-ny * binY) / 2
  const hits = new Float64Array(nx * ny)
  const direct = new Float64Array(nx * ny)
  const bounce = perEmitter ? g.emitters.map(() => new Float64Array(nx * ny * 3)) : null
  const nb = g.boxes.length
  const bmin = Float64Array.from(g.boxes.flatMap(b => b.min))
  const bmax = Float64Array.from(g.boxes.flatMap(b => b.max))
  // 0 : façade, 1 : bord du U, 2 : ruban
  const kinds = Uint8Array.from(g.boxes, b => (b.kind === 'face' ? 0 : b.kind === 'rim' ? 1 : 2))
  const ne = g.emitters.length
  const areas = g.emitters.map(r => r.area)
  const sBack = prepareSurface(back)
  const sRimEdge = prepareSurface(rimEdge)
  const sOutside = prepareSurface(outside)
  const sStrip = prepareSurface(strip)
  const wr0 = wallTint && wall > 0 ? wallTint[0] / wall : 1
  const wg0 = wallTint && wall > 0 ? wallTint[1] / wall : 1
  const wb0 = wallTint && wall > 0 ? wallTint[2] / wall : 1
  const budget = { motif: 0, room: 0, absorbedWall: 0, absorbedBack: 0, absorbedStrip: 0, absorbedOther: 0, wallInside: 0, wallOutside: 0 }
  const p = new Float64Array(3)
  const d = new Float64Array(3)
  const EPS = 1e-7
  let traced = 0

  // Nouvelle direction diffuse (loi du cosinus) autour d'une normale alignée sur un axe (toutes les
  // surfaces du creux le sont) : axe 0, 1 ou 2, sens ±1
  const diffuseDir = (axis, sign) => {
    const u1 = rand()
    const r = Math.sqrt(u1)
    const phi = 2 * Math.PI * rand()
    const a = r * Math.cos(phi)
    const b = r * Math.sin(phi)
    const c = sign * Math.sqrt(Math.max(0, 1 - u1))
    if (axis === 2) { d[0] = a; d[1] = b; d[2] = c }
    else if (axis === 1) { d[0] = a; d[1] = c; d[2] = b }
    else { d[0] = c; d[1] = a; d[2] = b }
  }

  // Part ouverte de la façade au point touché
  const openAt = (x, y) => {
    if (!openMap) return open
    const i = Math.min(openMap.nx - 1, Math.max(0, Math.floor(((x + g.hw) / (2 * g.hw)) * openMap.nx)))
    const j = Math.min(openMap.ny - 1, Math.max(0, Math.floor(((y + g.hh) / (2 * g.hh)) * openMap.ny)))
    return openMap.data[j * openMap.nx + i]
  }

  function run(count) {
    for (let i = 0; i < count; i++) {
      // Départ : un point de la face lumineuse du ruban, direction lambertienne vers le mur
      let r = rand() * g.emitArea
      let k = 0
      for (; k < ne - 1; k++) {
        if (r <= areas[k]) break
        r -= areas[k]
      }
      const em = g.emitters[k]
      const tally = bounce ? bounce[k] : null
      p[0] = em.x0 + rand() * (em.x1 - em.x0)
      p[1] = em.y0 + rand() * (em.y1 - em.y0)
      p[2] = g.zLed - EPS
      diffuseDir(2, -1)
      // Poids du photon par couleur (lumière blanche au départ)
      let wr = 1
      let wg = 1
      let wb = 1
      let first = true
      let fate = 'absorbedOther'

      for (let step = 0; step < maxBounces; step++) {
        // Obstacle le plus proche : le mur, ou une face d'une des boîtes
        let tBest = Infinity
        let hit = -2
        let axis = 2
        let sign = 1
        if (d[2] < 0) {
          tBest = -p[2] / d[2]
          hit = -1
        }
        for (let b = 0; b < nb; b++) {
          const o = b * 3
          let tIn = -Infinity
          let tOut = Infinity
          let ax = -1
          let sg = 0
          let miss = false
          for (let q = 0; q < 3; q++) {
            const dq = d[q]
            if (dq > -1e-15 && dq < 1e-15) {
              if (p[q] < bmin[o + q] || p[q] > bmax[o + q]) { miss = true; break }
              continue
            }
            let t1 = (bmin[o + q] - p[q]) / dq
            let t2 = (bmax[o + q] - p[q]) / dq
            let s = -1
            if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1 }
            if (t1 > tIn) { tIn = t1; ax = q; sg = s }
            if (t2 < tOut) tOut = t2
            if (tIn > tOut) { miss = true; break }
          }
          if (miss || tIn <= EPS || tIn >= tBest || ax < 0) continue
          tBest = tIn
          hit = b
          axis = ax
          sign = sg
        }
        if (hit === -2) {
          fate = 'room'
          break
        }
        p[0] += d[0] * tBest
        p[1] += d[1] * tBest
        p[2] += d[2] * tBest
        const lum = luminanceOf(wr, wg, wb)

        if (hit === -1) {
          // Mur : relevé de la lumière reçue, puis réflexion diffuse
          const ix = Math.floor((p[0] - x0) / binX)
          const iy = Math.floor((p[1] - y0) / binY)
          if (ix >= 0 && ix < nx && iy >= 0 && iy < ny) {
            const c = iy * nx + ix
            hits[c] += lum
            if (first) direct[c] += lum
            else if (tally) {
              tally[c * 3] += wr
              tally[c * 3 + 1] += wg
              tally[c * 3 + 2] += wb
            }
          }
          if (Math.abs(p[0]) < g.hw && Math.abs(p[1]) < g.hh) budget.wallInside += lum
          else budget.wallOutside += lum
          first = false
          p[2] = EPS
          if (rand() < wall) {
            wr *= wr0
            wg *= wg0
            wb *= wb0
            diffuseDir(2, 1)
            continue
          }
          fate = 'absorbedWall'
          break
        }

        first = false
        p[axis] += sign * EPS
        const kind = kinds[hit]
        let surf
        let absorbed = 'absorbedOther'
        if (kind === 0) {
          if (axis === 2 && sign < 0) {
            // Dos de la façade : une découpe du motif laisse sortir la lumière, sinon le revêtement du dos
            if (rand() < openAt(p[0], p[1])) {
              fate = 'motif'
              break
            }
            surf = sBack
            absorbed = 'absorbedBack'
          } else {
            surf = sOutside
          }
        } else if (kind === 1) {
          if (axis === 2) {
            surf = sRimEdge
          } else {
            // Face intérieure du bord (tournée vers le centre) : revêtement du dos ; extérieure : matière
            const inner = sign * p[axis] < 0
            surf = inner ? sBack : sOutside
            if (inner) absorbed = 'absorbedBack'
          }
        } else {
          surf = sStrip
          absorbed = 'absorbedStrip'
        }
        // Rebond : reflet (Fresnel ou miroir), sinon diffus (teinté), sinon absorbé
        const cosI = Math.abs(d[axis])
        const spec = surf.index ? fresnel(cosI, surf.index) : surf.mirror
        const u = rand()
        if (u < spec) {
          d[axis] = -d[axis]
          continue
        }
        if (u < spec + (1 - spec) * surf.diffuse) {
          wr *= surf.tr
          wg *= surf.tg
          wb *= surf.tb
          diffuseDir(axis, sign)
          continue
        }
        fate = absorbed
        break
      }
      budget[fate] += luminanceOf(wr, wg, wb)
    }
    traced += count
  }

  // Éclairement par maille : flux d'un photon (luminance 1 × π × surface lumineuse / nombre de photons) / maille
  function result() {
    const scale = traced ? (Math.PI * g.emitArea) / traced / (binX * binY) : 0
    const share = {}
    for (const [key, v] of Object.entries(budget)) share[key] = traced ? v / traced : 0
    return {
      geometry: g, nx, ny, x0, y0, bin: binX, binX, binY,
      E: Float64Array.from(hits, v => v * scale),
      direct: Float64Array.from(direct, v => v * scale),
      bounce: bounce ? bounce.map(f => Float32Array.from(f, v => v * scale)) : null,
      share,
      photons: traced,
    }
  }

  return { run, result, get photons() { return traced } }
}

// Simulation complète en une fois (photons : nombre de photons tracés ; autres options : createCavityTracer).
// Renvoie l'éclairement du mur par maille (en unités de la luminance du ruban), celui de la seule lumière
// directe, et le bilan : part du flux sortie par le motif, sortie dans la pièce, absorbée.
export function simulateCavity(geometryParams, { photons = 200000, ...options } = {}) {
  const tracer = createCavityTracer(geometryParams, options)
  tracer.run(photons)
  return tracer.result()
}

// Éclairement moyen du mur sur un rectangle (m), à partir du relevé
export function meanIrradiance(result, { x0, x1, y0, y1 }, field = 'E') {
  const { nx, ny } = result
  const bx = result.binX ?? result.bin
  const by = result.binY ?? result.bin
  let s = 0
  let c = 0
  for (let iy = 0; iy < ny; iy++) {
    const y = result.y0 + (iy + 0.5) * by
    if (y < y0 || y > y1) continue
    for (let ix = 0; ix < nx; ix++) {
      const x = result.x0 + (ix + 0.5) * bx
      if (x < x0 || x > x1) continue
      s += result[field][iy * nx + ix]
      c++
    }
  }
  return c ? s / c : 0
}
