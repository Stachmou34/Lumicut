import Header from './Header'
import Footer from './Footer'
import { COMPANY, COMPANY_LABELS } from '../../lib/company'

// Mise en page commune des pages légales
export default function LegalPage({ title, subtitle, children }) {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <Header />
      <div className="max-w-3xl mx-auto px-6 pt-28 pb-20">
        <h1 className="text-3xl font-bold mb-2">{title}</h1>
        <p className="text-slate-500 text-sm mb-10">{subtitle}</p>
        {children}
      </div>
      <Footer />
    </div>
  )
}

export function Section({ title, children }) {
  return (
    <section className="mb-8">
      <h2 className="text-lg font-bold text-white mb-3">{title}</h2>
      <div className="text-slate-400 text-sm leading-relaxed space-y-2">{children}</div>
    </section>
  )
}

export function List({ children }) {
  return <ul className="list-disc list-outside space-y-1 ml-5">{children}</ul>
}

export function Strong({ children }) {
  return <strong className="text-slate-200">{children}</strong>
}

// Information sur le vendeur (lib/company.js), bien visible tant qu'elle manque
export function Info({ name }) {
  const value = COMPANY[name]
  if (value) return <>{value}</>
  return <mark className="bg-amber-400/20 text-amber-300 rounded px-1">[à compléter : {COMPANY_LABELS[name]}]</mark>
}

export function ContactLink() {
  return <a href={`mailto:${COMPANY.email}`} className="text-amber-400 hover:text-amber-300">{COMPANY.email}</a>
}
