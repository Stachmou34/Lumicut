import { fetchSVGContent } from './svgrepoClient'
import { cleanSVGForLaser } from './svgCleaner'
import { getCachedSVG, cacheSVG } from './svgCache'

// Dessin d'un motif « En ligne », prêt pour la découpe, à partir de sa référence (« collection:icône ») :
// cache du navigateur, sinon téléchargement et nettoyage. Renvoie { svg, warnings }.
export async function loadOnlineMotif(reference) {
  const cached = getCachedSVG(reference)
  if (cached) return { svg: cached, warnings: [] }
  const { svgString, warnings } = cleanSVGForLaser(await fetchSVGContent(reference))
  cacheSVG(reference, svgString)
  return { svg: svgString, warnings }
}
