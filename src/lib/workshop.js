// Fichiers de découpe d'une commande, préparés dans le navigateur de l'atelier (page d'administration).
// Le panneau est reconstruit à partir de la commande : design vérifié par le serveur, dessin du motif figé au
// moment de l'achat. Il passe par le même masque que le studio, puis est vectorisé et mis en pièces.
import { useConfiguratorStore } from '../store/configuratorStore'
import { DESIGN_KEYS, deserializeDesign } from './designSerializer'
import { designFromState } from './panelDesign'
import { sanitizeSvg } from './sanitizeSvg'
import { ensureFont } from './fonts'
import { getSizePreset } from './sizes'
import { isLibraryMotif, libraryIdOf, loadLibraryForme, loadLibraryIndex, loadLibrarySvg } from './library/libraryClient'
import { loadOnlineMotif } from './onlineMotif'
import { traceOpenings } from './cutTrace'
import { computePieces, MAX_KERF_MM } from './computePieces'
import { cutSheet, cutLength, toDxf, toSvg } from './cutFiles'

// Kerf proposé tant que l'atelier n'a pas mesuré le sien (mm) : ordre de grandeur d'un laser CO2
export const DEFAULT_KERF_MM = 0.2
const SETTINGS_KEY = 'lumicut_cut_settings'

// Réglages de l'atelier : kerfMm ; radiusMm (rayon intérieur du pli) et lossMm (perte au pli), null tant qu'ils
// n'ont pas été mesurés : rayon égal à l'épaisseur, perte calculée (voir foldSpec). limits : bornes de saisie.
export const CUT_SETTINGS = {
  kerfMm: { fallback: DEFAULT_KERF_MM, limits: [0, MAX_KERF_MM] },
  radiusMm: { fallback: null, limits: [0, 8] },
  lossMm: { fallback: null, limits: [0, 15] },
}
const settingOk = (key, v) => typeof v === 'number' && v >= CUT_SETTINGS[key].limits[0] && v <= CUT_SETTINGS[key].limits[1]

export function savedSettings() {
  let saved = {}
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') ?? {}
  } catch {
    // Stockage indisponible ou illisible : valeurs par défaut
  }
  return Object.fromEntries(Object.entries(CUT_SETTINGS).map(([k, s]) => [k, settingOk(k, saved[k]) ? saved[k] : s.fallback]))
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Stockage indisponible : le réglage vaut pour cette page seulement
  }
}

// Saisie d'un réglage (« 0,2 ») : le nombre, la valeur par défaut si le champ est vide, undefined si elle est refusée
export function parseSetting(key, text) {
  if (!text.trim()) return CUT_SETTINGS[key].fallback
  const v = Number(text.replace(',', '.'))
  return settingOk(key, v) ? v : undefined
}

// Panneaux d'une commande : tous ses articles, ou le seul panneau décrit par une ancienne commande
export function orderPanels(order) {
  if (Array.isArray(order.items) && order.items.length) {
    return order.items.map((item, i) => ({
      key: `${order.id}-${i + 1}`,
      design: item.design ?? { width: item.width, height: item.height, material: item.material, motifId: item.motifId },
      motif: item.motif ?? null,
      quantity: item.quantity ?? 1,
      name: item.motifName ?? item.motifId ?? 'Panneau',
    }))
  }
  const config = order.config ?? {}
  const saved = typeof config.design === 'string' ? deserializeDesign(config.design) : config.design
  const preset = getSizePreset(config.size)
  const [w, h] = String(config.size ?? '').split('×').map(parseFloat)
  const size = preset ? { width: preset.width, height: preset.height } : { width: w, height: h }
  return [{
    key: `${order.id}`,
    design: saved ?? { ...size, material: config.material, motifId: config.motif },
    motif: null,
    quantity: 1,
    name: config.motif_name ?? config.motif ?? 'Panneau',
  }]
}

// Design complet du panneau, au format attendu par le masque de découpe. Tout ce qui empêcherait de découper
// exactement ce qui a été acheté est une erreur, jamais un remplacement silencieux.
async function resolveDesign({ design, motif }) {
  if (!(design.width > 0 && design.height > 0)) throw new Error('Dimensions du panneau inconnues dans cette commande')
  const known = Object.fromEntries(DESIGN_KEYS.filter(k => design[k] !== undefined).map(k => [k, design[k]]))
  const state = { ...useConfiguratorStore.getInitialState(), ...known }

  if (!motif) {
    if (isLibraryMotif(state.motifId)) {
      const id = libraryIdOf(state.motifId)
      const [svg, index] = await Promise.all([loadLibrarySvg(id), loadLibraryIndex()])
      const styles = index.motifs.find(m => m.id === id)?.styles !== false
      Object.assign(state, { librarySvg: svg, librarySvgId: id, libraryStyles: styles })
      if (styles && state.cutStyle !== 'silhouette') {
        Object.assign(state, { libraryForme: await loadLibraryForme(id), libraryFormeId: id })
      }
    } else if (state.motifId === 'ai-generated') {
      if (!state.onlineMotif) throw new Error('Le dessin du motif « En ligne » n’a pas été enregistré avec cette ancienne commande')
      state.aiMotifSvg = (await loadOnlineMotif(state.onlineMotif)).svg
    }
  }
  const text = state.showText ? `${state.textContent ?? ''}${state.textSecondary ?? ''}` : ''
  if (text && !(await ensureFont(state.textFont, text))) {
    throw new Error(`Police « ${state.textFont} » indisponible : vérifiez la connexion et réessayez (le texte serait découpé dans une autre police)`)
  }
  const resolved = designFromState(state)
  if (motif) {
    const svg = sanitizeSvg(motif.svg)
    if (!svg) throw new Error('Le dessin du motif enregistré avec la commande est illisible')
    Object.assign(resolved, { svg, fullPanel: motif.fullPanel === true })
  }
  return { resolved, material: state.material }
}

// Prépare les fichiers d'un panneau (voir orderPanels). Renvoie pièces, avertissements, DXF, SVG et longueur de découpe.
export async function prepareCutFiles(panel, { kerfMm, radiusMm, lossMm }) {
  const { resolved, material } = await resolveDesign(panel)
  const openings = await traceOpenings(resolved)
  const { pieces, warnings, thicknessMm, fold } = computePieces({
    width: resolved.width, height: resolved.height, material, openings, holes: resolved.holes, kerfMm,
    bend: { radiusMm: radiusMm ?? undefined, lossMm },
  })
  if (!panel.motif) {
    warnings.push('Commande sans dessin figé : le motif a été recalculé à partir des réglages. Comparez-le à la commande.')
  }
  const sheet = cutSheet(pieces)
  return {
    pieces, warnings, thicknessMm, material, kerfMm, fold,
    width: sheet.width,
    height: sheet.height,
    lengthMm: cutLength(sheet.entities),
    dxf: toDxf(sheet),
    svg: toSvg(sheet),
    preview: toSvg(sheet, { strokeMm: Math.max(sheet.width, sheet.height) / 600 }),
  }
}

// Nom de fichier : commande, numéro du panneau, matière, épaisseur, quantité
export function cutFileName(panel, files, extension) {
  const safe = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '')
  return `${safe(panel.key)}_${safe(panel.name)}_${safe(files.material)}-${files.thicknessMm}mm_x${panel.quantity}.${extension}`
}

export function downloadBlob(content, name, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
