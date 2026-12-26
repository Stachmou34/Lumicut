// Polices proposées pour le texte, et leur chargement. Toutes sont hébergées sur le site (paquets @fontsource,
// licence libre OFL) : aucune adresse IP n'est transmise à un service de polices, et l'atelier retrouve
// toujours la police d'une commande. Chacune n'est téléchargée que si elle sert.

// Police par défaut : une police pochoir, dont les lettres gardent leur intérieur (O, A, e) attaché.
// Avec une police ordinaire, l'intérieur de ces lettres tombe à la découpe.
export const DEFAULT_FONT = 'Saira Stencil One'

// load : feuille de style de la police (absente : déjà dans la page, voir main.jsx)
// stencil : police pochoir, l'intérieur des lettres (O, A, e) tient toujours à la découpe
export const FONTS = [
  { id: 'Saira Stencil One', label: 'Pochoir moderne ✓', stencil: true },
  { id: 'Stardos Stencil', label: 'Pochoir classique ✓', stencil: true },
  { id: 'Inter',           label: 'Moderne Sans',     load: () => import('@fontsource/inter/400.css') },
  { id: 'Playfair Display',label: 'Serif Élégant',    load: () => import('@fontsource/playfair-display/400.css') },
  { id: 'Dancing Script',  label: 'Script Manuscrit', load: () => import('@fontsource/dancing-script/400.css') },
  { id: 'Bebas Neue',      label: 'Bold Impact',      load: () => import('@fontsource/bebas-neue/400.css') },
  { id: 'Oswald',          label: 'Condensée',        load: () => import('@fontsource/oswald/400.css') },
  { id: 'Nunito',          label: 'Rounded',          load: () => import('@fontsource/nunito/400.css') },
  { id: 'UnifrakturMaguntia', label: 'Gothic',        load: () => import('@fontsource/unifrakturmaguntia/400.css') },
  { id: 'Raleway',         label: 'Minimal Thin',     load: () => import('@fontsource/raleway/400.css') },
]

// Ajoute la feuille de style de la police à la page, une seule fois
export async function loadFontSheet(family) {
  await FONTS.find(f => f.id === family)?.load?.()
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
