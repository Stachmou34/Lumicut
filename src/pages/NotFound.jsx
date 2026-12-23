import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import Header from '../components/shared/Header'
import Footer from '../components/shared/Footer'

// Adresse inconnue
export default function NotFound() {
  // L'hébergeur sert index.html pour toutes les adresses : on demande aux moteurs de recherche d'ignorer celle-ci
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <Header />
      <main className="flex-1 flex flex-col items-center justify-center text-center px-6 py-24">
        <p className="text-amber-400 font-semibold mb-3">Erreur 404</p>
        <h1 className="text-3xl md:text-5xl font-semibold tracking-tight mb-4">Cette page n’existe pas.</h1>
        <p className="text-slate-400 max-w-md mb-10">
          Le lien est peut-être incomplet ou la page a changé d’adresse.
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <Link to="/studio" className="bg-amber-400 hover:bg-amber-300 text-black font-semibold rounded-full px-7 py-3 transition-colors">
            Créer mon panneau
          </Link>
          <Link to="/" className="border border-slate-600 hover:border-slate-400 rounded-full px-7 py-3 transition-colors">
            Retour à l’accueil
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  )
}
