import { deserializeDesign, serializeDesign } from './designSerializer'

// Design en cours, gardé dans l'onglet : actualiser la page (ou un onglet mis en veille par le téléphone)
// ne fait plus perdre le travail. Oublié à la fermeture de l'onglet.
const KEY = 'lumicut_draft'
const SAVE_DELAY_MS = 300

function storage() {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

export function keepDesignDraft(store) {
  const session = storage()
  if (!session) return
  const saved = deserializeDesign(session.getItem(KEY) ?? '')
  if (saved) store.getState().applyDesign(saved)

  let last = serializeDesign(store.getState())
  let timer = null
  const save = () => {
    timer = null
    const next = serializeDesign(store.getState())
    if (!next || next === last) return
    last = next
    try {
      session.setItem(KEY, next)
    } catch { /* mémoire du navigateur pleine ou refusée : le design n'est simplement pas gardé */ }
  }
  store.subscribe(() => { timer ??= setTimeout(save, SAVE_DELAY_MS) })
  // Page quittée juste après une modification
  globalThis.addEventListener?.('pagehide', save)
}
