import { useState } from 'react'
import { Link } from 'react-router-dom'
import LegalPage, { Section, Info, ContactLink } from '../components/shared/LegalPage'
import { COMPANY } from '../lib/company'
import { WITHDRAWAL_DAYS } from '../lib/withdrawal'

const FIELD = 'w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400'

// Rétractation : déclaration préparée en email, et formulaire type du Code de la consommation
export default function Retractation() {
  const [form, setForm] = useState({ name: '', order: '', received: '', panels: '' })
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))

  const submit = e => {
    e.preventDefault()
    const body = [
      'Je vous notifie par la présente ma rétractation du contrat portant sur la vente du bien ci-dessous :',
      '',
      form.panels.trim() || 'Toute la commande',
      `Commande n° : ${form.order.trim()}`,
      form.received && `Reçue le : ${new Date(`${form.received}T12:00`).toLocaleDateString('fr-FR')}`,
      `Nom : ${form.name.trim()}`,
      `Date : ${new Date().toLocaleDateString('fr-FR')}`,
    ].filter(Boolean).join('\n')
    const subject = `Rétractation, commande n° ${form.order.trim()}`
    window.location.href = `mailto:${COMPANY.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  }

  return (
    <LegalPage title="Renoncer au contrat" subtitle={`Droit de rétractation : ${WITHDRAWAL_DAYS} jours après la réception`}>
      <Section title="Votre panneau est-il concerné ?">
        <p>
          Oui, si c’est un motif du catalogue, dans un format S à XL, sans texte ni gravure. Un panneau personnalisé (format
          sur mesure, texte, gravure, motif importé, choisi en ligne ou créé avec vos réglages) ne peut pas être retourné
          pour changement d’avis. Le détail est à l’article 6 des{' '}
          <Link to="/cgv" className="text-amber-400 hover:text-amber-300">CGV</Link>.
        </p>
        <p>Un défaut, une casse ou une erreur ? Tous les panneaux restent couverts par les garanties légales : <ContactLink />.</p>
      </Section>

      <Section title="Faire ma déclaration">
        <form onSubmit={submit} className="space-y-4 max-w-md">
          <label className="block space-y-1">
            <span>Prénom et nom</span>
            <input required autoComplete="name" value={form.name} onChange={set('name')} className={FIELD} />
          </label>
          <label className="block space-y-1">
            <span>Numéro de commande (dans votre email de confirmation)</span>
            <input required value={form.order} onChange={set('order')} className={FIELD} />
          </label>
          <label className="block space-y-1">
            <span>Date de réception, si vous avez déjà le colis</span>
            <input type="date" value={form.received} onChange={set('received')} className={FIELD} />
          </label>
          <label className="block space-y-1">
            <span>Panneaux concernés (vide : toute la commande)</span>
            <input value={form.panels} onChange={set('panels')} className={FIELD} />
          </label>
          <button type="submit" className="w-full py-3 bg-amber-400 hover:bg-amber-300 text-black font-bold rounded-xl transition-colors">
            Préparer mon email de rétractation
          </button>
          <p className="text-xs text-slate-500">
            Votre messagerie s’ouvre avec la déclaration remplie : elle ne compte qu’une fois l’email envoyé. S’il ne se
            passe rien, écrivez directement à {COMPANY.email}.
          </p>
        </form>
      </Section>

      <Section title="Formulaire type">
        <p>Veuillez compléter et renvoyer le présent formulaire uniquement si vous souhaitez vous rétracter du contrat.</p>
        <div className="border border-slate-700 rounded-xl p-5 space-y-2 text-slate-300">
          <p>À l’attention de <Info name="owner" />, <Info name="address" />, {COMPANY.email} :</p>
          <p>
            Je/nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente
            du bien (*)/pour la prestation de services (*) ci-dessous :
          </p>
          <p>Commandé le (*)/reçu le (*) :</p>
          <p>Nom du (des) consommateur(s) :</p>
          <p>Adresse du (des) consommateur(s) :</p>
          <p>Signature du (des) consommateur(s) (uniquement en cas de notification du présent formulaire sur papier) :</p>
          <p>Date :</p>
          <p>(*) Rayez la mention inutile.</p>
        </div>
      </Section>
    </LegalPage>
  )
}
