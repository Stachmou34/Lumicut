// Parcours du studio sur téléphone : quatre écrans au lieu de sept. Tout le reste a une valeur de départ
// qui convient et s'ouvre dans un volet, seulement si le client le demande.
// shot : cadrage de la caméra 3D à l'ouverture de l'étape (plans définis dans Studio3D).
export const MOBILE_STEPS = [
  { id: 'motif', label: 'Motif', shot: 'face' },
  { id: 'size', label: 'Format', shot: 'room' },
  { id: 'finish', label: 'Finition', shot: 'halo' },
  { id: 'recap', label: 'Résumé', shot: 'face' },
]

// Volets : titre, et cadrage de la caméra pendant qu'ils sont ouverts (celui de l'étape si absent)
export const SHEETS = {
  text: { title: 'Personnaliser', shot: 'face' },
  style: { title: 'Personnaliser', shot: 'face' },
  place: { title: 'Personnaliser', shot: 'face' },
  ideas: { title: 'Trouver une idée' },
  create: { title: 'Créer un motif', shot: 'face' },
  online: { title: 'Chercher en ligne', shot: 'face' },
  light: { title: 'Philips Hue', shot: 'halo' },
  fixing: { title: 'Pose et fixation', shot: 'fixing' },
  strip: { title: 'Pose du ruban' },
  view: { title: 'Aperçu' },
  check: { title: 'Contrôle de la découpe', shot: 'face' },
}

// Étape du téléphone correspondant à une étape de l'ordinateur (écran agrandi, tablette tournée, page actualisée)
const FROM_DESKTOP = { custom: 'motif', material: 'finish', led: 'finish', fixing: 'recap' }
// Et l'inverse : seule « Finition » n'existe pas sur ordinateur
export const desktopStepId = id => (id === 'finish' ? 'material' : id)

export function mobileStep(id) {
  const target = FROM_DESKTOP[id] ?? id
  return MOBILE_STEPS.find(s => s.id === target) ?? MOBILE_STEPS[0]
}

export const mobileStepIndex = id => MOBILE_STEPS.indexOf(mobileStep(id))

// Alerte à montrer sur téléphone : 'blocked' (le panneau ne peut pas être découpé), 'fix' (motif ou texte
// dans la bande du ruban, à corriger), 'fine' (passages fins : à savoir, sans interrompre), ou null
export function cutNotice(cutCheck) {
  if (!cutCheck || cutCheck.pending) return null
  if (cutCheck.status === 'bad') return 'blocked'
  if (cutCheck.status !== 'warn') return null
  return cutCheck.stripBand ? 'fix' : 'fine'
}

// Où corriger un problème de découpe sur téléphone : { step } ou { sheet }.
// Le contrôle désigne une étape de l'ordinateur (« custom » : texte ou place du motif).
export function fixTarget(step, cutCheck) {
  if (step !== 'custom') return { step: mobileStep(step).id }
  const text = cutCheck?.textIslands > 0 || cutCheck?.stripBand?.textInBand
  return { sheet: text ? 'text' : 'place' }
}
