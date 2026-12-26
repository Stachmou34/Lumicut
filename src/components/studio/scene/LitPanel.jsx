import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { createPortal, useFrame, useThree } from '@react-three/fiber'
import { buildCutMask } from '../../../lib/cutMask'
import { getPanelMaterial, buildWoodGrainCanvas, safeHexColor, WHITE_BACK } from '../../../lib/panelMaterials'
import { panelProfile } from '../../../lib/panelProfile'
import { stripLoop, loopPieces, stripSamples, stripBand, bandRect, LOOP_SIDES, NOTCH_WIDTH_MM, NOTCH_DEPTH_MM, STRIP_START_MM } from '../../../lib/stripLayout'
import { gradientAt } from '../../../lib/lighting/colorTemperature'
import { useDamped, useDampedColors } from '../../../lib/useDamped'
import { stripLuminance, EMITTING_SHARE, FALLBACK_LUMENS_PER_M } from '../../../lib/lightPhysics'
import { albedoOf, linearRGB, surfaceOf } from '../../../lib/haloLight'
import { createSupportGlowMaterial, GLOW_COLORS } from './supportGlowMaterial'
import { useBounceField } from './useBounceField'

// Distance panneau ↔ mur assurée par les entretoises (mètres)
export const STANDOFF_GAP = 0.03
// Nombre de tranches empilées pour donner de l'épaisseur aux découpes vues de biais
const LAYERS = 7
// Couleurs suivies le long du ruban : un dégradé Philips Hue se déroule du départ à la fin du ruban
const SAMPLES = GLOW_COLORS
// Découpes : chaque pixel de la vue laisse passer la lumière selon la part de découpe qu'il contient (alphaToCoverage,
// avec l'anticrénelage de la chaîne d'effets). Un seuil « tout ou rien » effaçait les fentes de 1,6 mm dès qu'elles
// faisaient moins d'un pixel : motif en pointillés de face, invisible depuis la pièce. Le rendu physique et les ombres
// lisent le masque de près : ils gardent le seuil (userData.ptAlphaTest, matière d'ombre).
const CUT_THRESHOLD = 0.5
const CUT_USER_DATA = { ptAlphaTest: CUT_THRESHOLD }
// Marge autour du panneau couverte par la lumière calculée sur le support (m) ; le shader l'éteint en douceur vers le bord
const GLOW_MARGIN = 0.35
// Revêtement du dos blanc : légèrement décollé des surfaces qu'il couvre (m), sans scintiller avec elles
const LINING_OFFSET = 0.0001
// Ruban (silicone blanc) : part de la lumière qu'il renvoie, pour le calcul des rebonds (hypothèse de l'étude)
const STRIP_REFLECTANCE = 0.7

// Part ouverte de la façade maille par maille (mailles d'environ 2 cm), d'après le masque de découpe
// (blanc = matière, noir = découpe) ; ligne 0 en bas. null si le masque ne se lit pas.
function openMapOf(canvas, W, H) {
  try {
    const nx = Math.max(4, Math.min(64, Math.round(W / 0.02)))
    const ny = Math.max(4, Math.min(64, Math.round(H / 0.02)))
    const { width, height } = canvas
    const px = canvas.getContext('2d').getImageData(0, 0, width, height).data
    const sum = new Float32Array(nx * ny)
    const count = new Float32Array(nx * ny)
    // Un pixel sur quelques-uns suffit (au moins 8 × 8 lectures par maille)
    const step = Math.max(1, Math.floor(Math.min(width / nx, height / ny) / 8))
    for (let y = 0; y < height; y += step) {
      const j = ny - 1 - Math.min(ny - 1, Math.floor((y / height) * ny))
      for (let x = 0; x < width; x += step) {
        const c = j * nx + Math.min(nx - 1, Math.floor((x / width) * nx))
        sum[c] += 1 - px[(y * width + x) * 4] / 255
        count[c]++
      }
    }
    return { nx, ny, data: Float32Array.from(sum, (v, c) => (count[c] ? v / count[c] : 0)) }
  } catch {
    return null
  }
}

// Régénère la texture de découpe quand le design change (motif, texte, dimensions…)
function useCutMaskTexture(design) {
  const [texture, setTexture] = useState(null)
  const latest = useRef(null)
  const invalidate = useThree(s => s.invalidate)
  const key = JSON.stringify(design)

  useEffect(() => {
    let cancelled = false
    const maxPx = window.innerWidth < 768 ? 1024 : 2048
    buildCutMask(design, maxPx)
      .then(canvas => {
        if (cancelled) return
        const tex = new THREE.CanvasTexture(canvas)
        tex.anisotropy = 8
        latest.current?.dispose()
        latest.current = tex
        setTexture(tex)
        invalidate()
      })
      .catch(err => console.error('Masque de découpe :', err))
    return () => { cancelled = true }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // Libère la texture GPU au démontage
  useEffect(() => () => latest.current?.dispose(), [])
  return texture
}

// Texture de surbrillance du contrôle de fabrication (zones qui tombent ou fragiles)
function useOverlayTexture(url) {
  const [texture, setTexture] = useState(null)
  const latest = useRef(null)
  const invalidate = useThree(s => s.invalidate)

  useEffect(() => {
    let alive = true
    if (!url) {
      latest.current?.dispose()
      latest.current = null
      setTexture(null)
      invalidate()
      return
    }
    new THREE.TextureLoader().load(url, tex => {
      if (!alive) { tex.dispose(); return }
      tex.colorSpace = THREE.SRGBColorSpace
      latest.current?.dispose()
      latest.current = tex
      setTexture(tex)
      invalidate()
    })
    return () => { alive = false }
  }, [url, invalidate])

  useEffect(() => () => latest.current?.dispose(), [])
  return texture
}

// Panneau découpé au laser et rétroéclairé (la quincaillerie est dans Fixings.jsx).
// Profil en U : façade découpée + bords de même épaisseur qui reviennent vers le support (2 cm en tout).
// Le ruban, collé au fond du creux contre le bord, part de l'encoche du câble (milieu du bord du bas)
// et éclaire le mur : c'est lui qui fait le halo et la lumière vue à travers les découpes.
// Repère local : support (mur ou plafond) en z = 0, face avant tournée vers +z ;
// gap = distance entre le support et le dos du U (déport des entretoises).
// halo = false coupe la lumière projetée sur le support (vue éclatée, dos du panneau : il est décollé du mur).
// overlayUrl : surbrillance du contrôle de fabrication, posée sur la face avant.
// ledGradient : couleurs d'un dégradé Philips Hue (sinon null).
// strip : section du ruban (mm), longueur gardée et tour complet (cm), voir lightingFor ;
// lumensPerMeter : flux du ruban (lumens par mètre), qui fixe sa luminance réelle.
// support : objet 3D du support (repère où il est en z = -supportOffset), où la lumière du ruban est
// dessinée sans suivre le panneau quand il se décolle ; supportColor : couleur du support.
// Dos blanc (matières à dos blanc de série, voir WHITE_BACK) : revêtement blanc mat au dos de la façade
// et sur l'intérieur des bords du U.
// onLightStats : reçoit la lumière des rebonds sur la zone du motif et sous le ruban (bounceStats), pour
// l'exposition de la vue (adaptation de l'œil le soir).
// Couleurs, allumage et intensité changent en fondu.
// Rendu temps réel : la lumière du ruban sur le support est calculée point par point (supportGlowMaterial),
// avec les rebonds dans le creux calculés en tâche de fond par tracé de photons (useBounceField).
// Rendu physique : les sources du ruban (invisibles en temps réel, userData.ptOnly) portent dans
// userData.pt leur vraie taille (largeur des LED) et leur luminance réelle ; les éléments marqués
// userData.rasterOnly (lumière calculée sur le support, surbrillance du contrôle) n'existent que pour
// le rendu temps réel.
export default function LitPanel({
  design, materialId, ledColor, ledGradient = null, lightOn, intensity,
  gap = STANDOFF_GAP, halo = true, overlayUrl = null,
  strip = { widthMm: 15, heightMm: 6, cutCm: 0, runCm: 0 }, lumensPerMeter = FALLBACK_LUMENS_PER_M,
  support = null, supportOffset = 0, supportColor = '#e9e1d3', onLightStats = null,
}) {
  const mask = useCutMaskTexture(design)
  const overlay = useOverlayTexture(overlayUrl)
  const mat = getPanelMaterial(materialId)
  const led = safeHexColor(ledColor)
  const W = design.width / 100
  const H = design.height / 100
  // Cotes du U (m) : épaisseur totale, façade, bords ; la façade commence au fond du creux
  const profile = panelProfile(materialId)
  const D = profile.depthMm / 1000
  const T = profile.faceMm / 1000
  const R = profile.rimMm / 1000
  const rimDepth = D - T
  const faceBack = gap + rimDepth
  const ledOn = lightOn && intensity > 0
  const whiteBack = mat.back === 'white'

  // Ruban : section, tour suivi contre le bord, longueur collée (même proportion que la coupe réelle)
  const stripW = strip.widthMm / 1000
  const stripH = Math.min(strip.heightMm / 1000, rimDepth - 0.001)
  const loop = useMemo(
    () => stripLoop(W, H, R + stripW / 2, STRIP_START_MM / 1000),
    [W, H, R, stripW]
  )
  const laid = strip.runCm > 0 ? loop.length * Math.min(1, strip.cutCm / strip.runCm) : loop.length
  const pieces = useMemo(() => loopPieces(loop, 0, laid), [loop, laid])
  const samples = useMemo(() => stripSamples(loop, laid, SAMPLES), [loop, laid])
  const zLed = faceBack - stripH // face lumineuse du ruban, tournée vers le mur

  // Couleur de chaque point du ruban : une couleur, ou le dégradé déroulé le long du ruban
  const targets = useMemo(
    () => samples.map(s => (ledGradient ? gradientAt(ledGradient, s.f) : led)),
    [samples, ledGradient, led]
  )
  const colors = useDampedColors(targets, 4)
  const power = useDamped(ledOn ? 1 : 0, 3.2)
  const level = useDamped(intensity, 6)
  // Lumière sur le support : s'éteint quand le panneau s'en décolle (vue éclatée, dos du panneau)
  const haloOn = useDamped(halo ? 1 : 0, 4)
  const glowMaterial = useMemo(() => createSupportGlowMaterial(), [])
  useEffect(() => () => glowMaterial.dispose(), [glowMaterial])
  const glowMesh = useRef(null)

  // Veinage bois pour le contreplaqué
  const grain = useMemo(() => {
    if (!mat.grain) return null
    const tex = new THREE.CanvasTexture(buildWoodGrainCanvas())
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }, [mat.grain])
  useEffect(() => () => grain?.dispose(), [grain])

  // Positions des tranches de la façade, de son dos (fond du creux) vers la face avant
  const layers = useMemo(
    () => Array.from({ length: LAYERS }, (_, i) => faceBack + (T * i) / (LAYERS - 1)),
    [T, faceBack]
  )

  // Bords du U : quatre bandes pleines entre le dos du U et la façade ; celle du bas est entaillée
  // au milieu par l'encoche du câble (ouverte côté mur)
  const nw = NOTCH_WIDTH_MM / 1000
  const nd = Math.min(NOTCH_DEPTH_MM / 1000, rimDepth - 0.002)
  const sideBottom = (W - nw) / 2
  const rims = [
    { p: [0, H / 2 - R / 2, 0], s: [W, R, rimDepth] },
    { p: [-(nw + sideBottom) / 2, -H / 2 + R / 2, 0], s: [sideBottom, R, rimDepth] },
    { p: [(nw + sideBottom) / 2, -H / 2 + R / 2, 0], s: [sideBottom, R, rimDepth] },
    { p: [0, -H / 2 + R / 2, nd / 2], s: [nw, R, rimDepth - nd] },
    { p: [W / 2 - R / 2, 0, 0], s: [R, H - 2 * R, rimDepth] },
    { p: [-W / 2 + R / 2, 0, 0], s: [R, H - 2 * R, rimDepth] },
  ]
  // Dos blanc : revêtement de l'intérieur des bords (faces tournées vers le centre du creux), en laissant
  // l'encoche du câble ouverte (au-dessus d'elle, le pont du bord du bas est revêtu lui aussi)
  const innerW = W - 2 * R
  const innerH = H - 2 * R
  const liningBottom = (innerW - nw) / 2
  const linings = [
    { p: [0, H / 2 - R - LINING_OFFSET, 0], r: [Math.PI / 2, 0, 0], s: [innerW, rimDepth] },
    { p: [-(nw + liningBottom) / 2, -H / 2 + R + LINING_OFFSET, 0], r: [-Math.PI / 2, 0, 0], s: [liningBottom, rimDepth] },
    { p: [(nw + liningBottom) / 2, -H / 2 + R + LINING_OFFSET, 0], r: [-Math.PI / 2, 0, 0], s: [liningBottom, rimDepth] },
    { p: [0, -H / 2 + R + LINING_OFFSET, nd / 2], r: [-Math.PI / 2, 0, 0], s: [nw, rimDepth - nd] },
    { p: [W / 2 - R - LINING_OFFSET, 0, 0], r: [0, -Math.PI / 2, 0], s: [rimDepth, innerH] },
    { p: [-W / 2 + R + LINING_OFFSET, 0, 0], r: [0, Math.PI / 2, 0], s: [rimDepth, innerH] },
  ]

  // Lumière du ruban : surface émettrice réelle (les LED, sur 60 % de la largeur du ruban) et luminance
  // réelle, tirée du flux annoncé (mêmes valeurs pour le rendu temps réel et le rendu physique)
  const emitW = stripW * EMITTING_SHARE
  const luminance = stripLuminance(lumensPerMeter, stripW)

  // Morceaux droits du ruban (ruban plié à 90° dans les coins) : le support et la ligne des LED
  // tournent en L, sans se croiser ni dépasser aux angles (stripBand)
  const stripBoxes = pieces.map(p => ({
    side: p.side,
    support: stripBand(loop, p, laid, stripW / 2),
    led: stripBand(loop, p, laid, emitW / 2),
    // Point du ruban (0 → 1) au milieu du morceau : donne sa couleur
    sample: Math.min(SAMPLES - 1, Math.floor(((p.start + p.length / 2) / laid) * SAMPLES)),
  }))
  const bySide = Object.fromEntries(stripBoxes.map(b => [b.side, b]))

  // Lumière calculée sur le support (temps réel) : hauteurs mesurées depuis le support (panneau
  // suspendu : le plafond est supportOffset plus loin), rectangles lumineux des morceaux de ruban
  const hLed = zLed + supportOffset
  const glowRects = stripBoxes.map(b => bandRect(b.led, emitW))
  const supportLinear = useMemo(() => new THREE.Color(supportColor), [supportColor])
  const glowMargin = GLOW_MARGIN + 2 * supportOffset

  // Rebonds dans le creux (tracé de photons en tâche de fond) : même creux, mêmes morceaux de ruban, dos
  // du panneau (blanc de série ou matière brute, reflet de l'acrylique brillant compris), couleur du support
  // et découpes du motif. Nouveau calcul seulement quand l'un d'eux change.
  const openMap = useMemo(() => (mask?.image ? openMapOf(mask.image, W, H) : null), [mask, W, H])
  const bounceRequest = useMemo(() => {
    const bands = pieces.map(p => ({
      support: bandRect(stripBand(loop, p, laid, stripW / 2), stripW),
      led: bandRect(stripBand(loop, p, laid, emitW / 2), emitW),
    }))
    const material = surfaceOf(mat.color, mat.roughness < 0.5)
    return {
      panel: {
        width: W, height: H, face: R, depth: D, gap: gap + supportOffset, stripW, stripH,
        strips: bands.map(b => b.support), emitters: bands.map(b => b.led),
      },
      surfaces: {
        back: whiteBack ? surfaceOf(WHITE_BACK.color) : material,
        rimEdge: material,
        outside: material,
        strip: { diffuse: STRIP_REFLECTANCE, index: 0, mirror: 0 },
        wall: albedoOf(supportColor),
        wallTint: linearRGB(supportColor),
      },
      openMap,
      margin: glowMargin,
    }
  }, [pieces, loop, laid, stripW, stripH, emitW, mat.color, mat.roughness, whiteBack, W, H, R, D, gap, supportOffset, supportColor, openMap, glowMargin])
  const bounceKey = useMemo(
    () => (mask ? JSON.stringify({ ...bounceRequest, openMap: mask.uuid }) : null),
    [bounceRequest, mask]
  )
  const bounce = useBounceField(bounceRequest, bounceKey, onLightStats)

  // Rendu physique : la ligne des LED, coupée aux coins où elle tourne en L comme sur le ruban dessiné.
  // Une couleur : une source par morceau droit. Dégradé : une source par couleur suivie le long du ruban
  // (un dégradé reste un dégradé). Le traceur tire une source au hasard pour chaque rebond : moins il y en a,
  // moins l'image est granuleuse (la lampe de la pièce, surtout, est tirée bien plus souvent).
  const ptPieces = useMemo(() => {
    const list = []
    const add = (piece, sample) => {
      const band = stripBand(loop, piece, laid, emitW / 2)
      if (band.length < 1e-5) return
      list.push({
        center: band.center,
        width: band.horizontal ? band.length : emitW,
        height: band.horizontal ? emitW : band.length,
        sample,
      })
    }
    if (!ledGradient) {
      for (const piece of loopPieces(loop, 0, laid)) add(piece, 0)
      return list
    }
    for (let k = 0; k < SAMPLES; k++) {
      for (const piece of loopPieces(loop, (k * laid) / SAMPLES, ((k + 1) * laid) / SAMPLES)) add(piece, k)
    }
    return list
  }, [loop, laid, emitW, ledGradient])

  const lights = useRef([])
  const ledMats = useRef([])

  // Applique à chaque image les valeurs en fondu : couleurs, allumage, intensité, halo
  useFrame(() => {
    const p = power.current
    const lv = level.current
    const cols = colors.current.colors
    // Sources du rendu physique : le ruban éclaire toujours (même panneau décollé ou retourné)
    ptPieces.forEach((piece, i) => {
      const light = lights.current[i]
      if (!light) return
      light.color.copy(cols[piece.sample])
      light.userData.ptOnly = true
      light.userData.pt = { width: piece.width, height: piece.height, intensity: luminance * p * lv }
    })
    for (let side = 0; side < LOOP_SIDES; side++) {
      const box = bySide[side]
      const m = ledMats.current[side]
      if (m && box) m.color.copy(cols[box.sample]).multiplyScalar(Math.max(0.08, p * lv))
    }

    // Lumière calculée sur le support, et ombre du panneau (tant qu'il est posé)
    const k = p * lv * haloOn.current
    const u = glowMaterial.uniforms
    u.uL.value = luminance * k
    u.uShade.value = haloOn.current
    u.uDepth.value = gap + D + supportOffset
    u.uMargin.value = glowMargin
    const mesh = glowMesh.current
    if (mesh) mesh.visible = k > 0.001 || haloOn.current > 0.001
    u.uHalf.value.set(W / 2, H / 2)
    u.uRim.value = R
    u.uGap.value = gap + supportOffset
    u.uH.value = hLed
    u.uAlbedo.value.copy(supportLinear)
    u.uCount.value = pieces.length
    u.uBounce.value = bounce.texture
    u.uBounceTiles.value = bounce.texture ? bounce.tiles : 0
    if (bounce.texture) u.uBounceEdge.value.set(0.5 / bounce.nx, 0.5 / bounce.ny)
    pieces.forEach((piece, i) => {
      const r = glowRects[i]
      u.uEmit.value[i].set(r.x0, r.x1, r.y0, r.y1)
      u.uSeg.value[i].set(piece.from[0], piece.from[1], piece.to[0], piece.to[1])
      u.uSegF.value[i].set(piece.start / laid, (piece.start + piece.length) / laid)
    })
    for (let i = 0; i < SAMPLES; i++) u.uColors.value[i].copy(cols[i])
  })

  return (
    <group>
      {/* Support éclairé par le ruban (halo autour du panneau, lumière vue à travers les découpes) :
          dessiné dans le repère du support, il ne suit pas le panneau quand celui-ci se décolle */}
      {support && createPortal(
        <mesh ref={glowMesh} position={[0, 0, 0.0005 - supportOffset]} renderOrder={1} material={glowMaterial} userData={{ rasterOnly: true }}>
          <planeGeometry args={[W + 2 * glowMargin, H + 2 * glowMargin]} />
        </mesh>,
        support
      )}

      {/* Panneau découpé : tranches empilées partageant le même masque (voir CUT_THRESHOLD) */}
      {mask && layers.map((z, i) => {
        const isFront = i === layers.length - 1
        return (
          <mesh key={i} position={[0, 0, z]} castShadow={isFront} receiveShadow={isFront}>
            <planeGeometry args={[W, H]} />
            <meshStandardMaterial
              key={`${materialId}-${isFront}`}
              color={isFront ? mat.color : mat.edge}
              map={isFront ? grain : null}
              roughness={mat.roughness}
              metalness={mat.metalness}
              alphaMap={mask}
              alphaToCoverage
              userData={CUT_USER_DATA}
              side={THREE.DoubleSide}
            />
            {isFront && (
              <meshDepthMaterial attach="customDepthMaterial" depthPacking={THREE.RGBADepthPacking} alphaMap={mask} alphaTest={CUT_THRESHOLD} />
            )}
          </mesh>
        )
      })}

      {/* Surbrillance des zones à problème (rouge = tombe, orange = fragile, jaune = trop fin) */}
      {overlay && (
        <mesh position={[0, 0, gap + D + 0.0008]} renderOrder={2} userData={{ rasterOnly: true }}>
          <planeGeometry args={[W, H]} />
          <meshBasicMaterial map={overlay} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}

      {/* Bords du U, découpés dans la même plaque : ils cachent le ruban collé au fond du creux */}
      <group position={[0, 0, gap + rimDepth / 2]}>
        {rims.map((e, i) => (
          <mesh key={i} position={e.p} castShadow receiveShadow>
            <boxGeometry args={e.s} />
            <meshStandardMaterial color={mat.color} roughness={mat.roughness} metalness={mat.metalness} />
          </mesh>
        ))}
      </group>

      {/* Dos blanc de série : dos de la façade revêtu de blanc mat, découpes du motif ouvertes (même masque),
          visible seulement depuis le creux ; et intérieur des bords du U. Le rendu physique en tient compte */}
      {whiteBack && mask && (
        <mesh position={[0, 0, faceBack - LINING_OFFSET]}>
          <planeGeometry args={[W, H]} />
          <meshStandardMaterial color={WHITE_BACK.color} roughness={0.9} alphaMap={mask} alphaToCoverage userData={CUT_USER_DATA} side={THREE.BackSide} />
        </mesh>
      )}
      {whiteBack && (
        <group position={[0, 0, gap + rimDepth / 2]}>
          {linings.map((e, i) => (
            <mesh key={i} position={e.p} rotation={e.r}>
              <planeGeometry args={e.s} />
              <meshStandardMaterial color={WHITE_BACK.color} roughness={0.9} />
            </mesh>
          ))}
        </group>
      )}

      {/* Chants de la façade (son épaisseur, à l'avant de la tranche du U) */}
      <group position={[0, 0, faceBack + T / 2]}>
        {[
          { p: [0, H / 2, 0], s: [W, 0.001, T] },
          { p: [0, -H / 2, 0], s: [W, 0.001, T] },
          { p: [W / 2, 0, 0], s: [0.001, H, T] },
          { p: [-W / 2, 0, 0], s: [0.001, H, T] },
        ].map((e, i) => (
          <mesh key={i} position={e.p}>
            <boxGeometry args={e.s} />
            <meshStandardMaterial color={mat.edge} roughness={mat.roughness} />
          </mesh>
        ))}
      </group>

      {/* Ruban collé au fond du creux, contre le bord : support blanc, face lumineuse vers le mur */}
      {stripBoxes.map(b => (
        <group key={b.side}>
          {b.support.length > 0 && (
            <mesh position={[b.support.center[0], b.support.center[1], faceBack - stripH / 2 - 0.0002]} rotation={[0, 0, b.support.angle]}>
              <boxGeometry args={[b.support.length, stripW, stripH]} />
              <meshStandardMaterial color="#ecebe6" roughness={0.55} />
            </mesh>
          )}
          {b.led.length > 0 && (
            <mesh position={[b.led.center[0], b.led.center[1], zLed - 0.0004]} rotation={[0, 0, b.led.angle]}>
              <boxGeometry args={[b.led.length, emitW, 0.0006]} />
              <meshBasicMaterial ref={el => { ledMats.current[b.side] = el }} toneMapped={false} />
            </mesh>
          )}
        </group>
      ))}

      {/* Sources du rendu physique : la face lumineuse du ruban, tournée vers le mur, à sa place dans le
          creux. Invisibles pour le rendu temps réel (qui calcule la lumière sur le support lui-même) */}
      {ptPieces.map((piece, i) => (
        <rectAreaLight
          key={i}
          ref={el => { lights.current[i] = el }}
          visible={false}
          intensity={0}
          width={piece.width}
          height={piece.height}
          position={[piece.center[0], piece.center[1], zLed - 0.001]}
        />
      ))}
    </group>
  )
}
