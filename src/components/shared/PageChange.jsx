import { useEffect } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

const SITE = 'LumiCut'
const TITLES = {
  '/': 'LumiCut — Panneaux lumineux découpés au laser',
  '/studio': 'Studio',
  '/gallery': 'Galerie de motifs',
  '/cart': 'Votre panier',
  '/checkout': 'Finaliser la commande',
  '/order-confirmation': 'Votre commande',
  '/cgv': 'Conditions générales de vente',
  '/retractation': 'Renoncer au contrat',
  '/mentions-legales': 'Mentions légales',
  '/politique-confidentialite': 'Politique de confidentialité',
  '/credits': 'Crédits des motifs',
  '/pose': 'Guide de pose',
}

// À chaque changement de page : titre de l'onglet, et retour en haut (ou à la section demandée, /pose#ruban).
// Avec les boutons « précédent » et « suivant », le navigateur retrouve lui-même la position.
export default function PageChange() {
  const { pathname, hash } = useLocation()
  const type = useNavigationType()

  useEffect(() => {
    const title = TITLES[pathname] ?? (pathname.startsWith('/admin') ? 'Administration' : null)
    document.title = !title ? SITE : title.startsWith(SITE) ? title : `${title} — ${SITE}`
  }, [pathname])

  useEffect(() => {
    if (hash) {
      const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 50)
      return () => clearTimeout(t)
    }
    if (type !== 'POP') window.scrollTo(0, 0)
    return undefined
  }, [pathname, hash, type])

  return null
}
