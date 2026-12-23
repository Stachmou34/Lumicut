// Polices proposées pour le texte, et leur chargement.
// Les polices pochoir (local) sont dans le site ; les autres viennent de Google Fonts, à la demande.

// Police par défaut : une police pochoir, dont les lettres gardent leur intérieur (O, A, e) attaché.
// Avec une police ordinaire, l'intérieur de ces lettres tombe à la découpe.
export const DEFAULT_FONT = 'Saira Stencil One'

export const FONTS = [
  { id: 'Saira Stencil One', label: 'Pochoir moderne ✓', local: true },
  { id: 'Stardos Stencil', label: 'Pochoir classique ✓', local: true },
  { id: 'Inter',           label: 'Moderne Sans',     google: 'Inter:wght@400;700' },
  { id: 'Playfair Display',label: 'Serif Élégant',    google: 'Playfair+Display:wght@400;700' },
  { id: 'Dancing Script',  label: 'Script Manuscrit', google: 'Dancing+Script:wght@400;700' },
  { id: 'Bebas Neue',      label: 'Bold Impact',      google: 'Bebas+Neue' },
  { id: 'Oswald',          label: 'Condensée',        google: 'Oswald:wght@400;700' },
  { id: 'Nunito',          label: 'Rounded',          google: 'Nunito:wght@400;700' },
  { id: 'UnifrakturMaguntia', label: 'Gothic',        google: 'UnifrakturMaguntia' },
  { id: 'Raleway',         label: 'Minimal Thin',     google: 'Raleway:wght@300;400' },
]

const sheets = new Map()
// Attente maximale d'une police, et délai avant un nouvel essai après un échec (ms)
const TIMEOUT_MS = 5000
const RETRY_MS = 30000

// Ajoute la feuille de style de la police à la page, une seule fois ; se termine quand elle est lue
export function loadFontSheet(family) {
  const font = FONTS.find(f => f.id === family)
  if (!font?.google) return Promise.resolve()
  if (!sheets.has(family)) {
    const promise = new Promise((resolve, reject) => {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = `https://fonts.googleapis.com/css2?family=${font.google}&display=swap`
      const fail = () => {
        link.remove()
        reject(new Error(`Police « ${family} » indisponible`))
      }
      const timer = setTimeout(fail, TIMEOUT_MS)
      link.onload = () => { clearTimeout(timer); resolve() }
      link.onerror = () => { clearTimeout(timer); fail() }
      document.head.appendChild(link)
    })
    promise.catch(() => setTimeout(() => sheets.delete(family), RETRY_MS))
    sheets.set(family, promise)
  }
  return sheets.get(family)
}

// Charge la police pour les lettres du texte. Renvoie false si elle est indisponible :
// le navigateur dessinerait alors le texte dans une autre police.
export async function ensureFont(family, text = '') {
  if (!document.fonts?.load) return false
  try {
    await loadFontSheet(family)
    const faces = await document.fonts.load(`32px "${family}"`, text || 'A')
    return faces.length > 0
  } catch {
    return false
  }
}
