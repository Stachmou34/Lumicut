import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import LegalPage, { Section, Info, ContactLink } from '../components/shared/LegalPage'
import { COMPANY } from '../lib/company'
import { callFunction } from '../lib/serverApi'
import { newUuid } from '../lib/createOrder'
import { WITHDRAWAL_DAYS, formatDay, formatDateTime } from '../lib/withdrawal'

const FIELD = 'w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400'
const BUTTON = 'w-full py-3 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-black font-bold rounded-xl transition-colors'

// Étape 1 : retrouver la commande
function FindForm({ form, setForm, onSubmit, loading }) {
  const field = (key, label, props) => (
    <label className="block space-y-1">
      <span>{label}</span>
      <input required value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} className={FIELD} {...props} />
    </label>
  )
  return (
    <form onSubmit={onSubmit} className="space-y-4 max-w-md">
      {field('name', 'Prénom et nom', { autoComplete: 'name', minLength: 2, maxLength: 120 })}
      {field('orderNumber', 'Numéro de commande (dans votre email de confirmation)', { placeholder: 'AB12CD34', autoComplete: 'off' })}
      {field('email', 'Email utilisé pour la commande', { type: 'email', autoComplete: 'email' })}
      <button type="submit" disabled={loading} className={BUTTON}>{loading ? 'Recherche…' : 'Continuer'}</button>
      <p className="text-xs text-slate-500">Rien n’est envoyé à cette étape : vous choisirez les panneaux, puis vous confirmerez.</p>
    </form>
  )
}

// Étape 2 : choisir les panneaux et confirmer
function ConfirmForm({ order, name, chosen, setChosen, onSubmit, onBack, loading }) {
  const possible = order.lines.filter(l => !l.personalised && l.remaining > 0)
  const reason = l => (l.personalised ? 'Personnalisé : pas de droit de rétractation' : 'Rétractation déjà enregistrée')
  return (
    <form onSubmit={onSubmit} className="space-y-4 max-w-md">
      <p>Commande n° <span className="text-white font-semibold">{order.orderNumber}</span></p>
      {possible.length > 0 && <p>Je soussigné(e) {name} me rétracte du contrat de vente portant sur :</p>}
      <ul className="space-y-2">
        {order.lines.map(l => possible.includes(l) ? (
          <li key={l.index} className="flex items-center justify-between gap-3 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5">
            <label className="flex items-center gap-3 text-white cursor-pointer flex-1">
              <input
                type="checkbox"
                checked={Boolean(chosen[l.index])}
                onChange={e => setChosen(c => ({ ...c, [l.index]: e.target.checked ? l.remaining : 0 }))}
                className="w-4 h-4 accent-amber-400"
              />
              {l.label}
            </label>
            {l.remaining > 1 && chosen[l.index] > 0 && (
              <select
                aria-label={`Quantité pour ${l.label}`}
                value={chosen[l.index]}
                onChange={e => setChosen(c => ({ ...c, [l.index]: Number(e.target.value) }))}
                className="bg-slate-900 border border-slate-600 rounded px-2 py-1 text-white"
              >
                {Array.from({ length: l.remaining }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            )}
          </li>
        ) : (
          <li key={l.index} className="border border-slate-800 rounded-lg px-3 py-2.5">
            {l.label}<span className="block text-xs text-slate-500">{reason(l)}</span>
          </li>
        ))}
      </ul>
      {order.late && (
        <p className="text-amber-300">
          D’après notre suivi, le délai s’est terminé le {formatDay(order.deadline)}. Si vous avez reçu le colis plus tard,
          envoyez quand même votre déclaration : nous vérifierons.
        </p>
      )}
      {!order.late && order.deadline && <p>Vous avez jusqu’au {formatDay(order.deadline)} inclus.</p>}
      {possible.length > 0 ? (
        <button type="submit" disabled={loading || !Object.values(chosen).some(Boolean)} className={BUTTON}>
          {loading ? 'Envoi…' : 'Confirmer la rétractation'}
        </button>
      ) : (
        <p>Aucun panneau de cette commande ne peut être rétracté en ligne. Une question, un défaut ? <ContactLink /></p>
      )}
      <button type="button" onClick={onBack} disabled={loading} className="w-full text-xs text-slate-400 hover:text-white">
        ← Changer de commande
      </button>
    </form>
  )
}

// Étape 3 : déclaration enregistrée
function Done({ result }) {
  return (
    <div role="status" className="max-w-md border border-emerald-500/40 bg-emerald-500/10 rounded-xl p-5 space-y-2 text-slate-300">
      <p className="text-white font-bold text-base">Votre rétractation est enregistrée</p>
      <p>Reçue le {formatDateTime(result.receivedAt)} (heure de Paris).</p>
      <p>Commande n° {result.orderNumber}, au nom de {result.name} :</p>
      <ul className="list-disc ml-5">{result.lines.map((l, i) => <li key={i}>{l.quantity} × {l.label}</li>)}</ul>
      {result.acknowledged
        ? <p>L’accusé de réception est envoyé à {result.email}, avec la suite à suivre.</p>
        : (
          <p className="text-amber-300">
            L’email d’accusé de réception n’est pas parti. Votre déclaration est bien enregistrée : gardez une capture de
            cette page, nous vous écrirons à {result.email}.
          </p>
        )}
      {!result.shipped && <p>Votre commande n’est pas encore partie : vous n’avez rien à renvoyer.</p>}
    </div>
  )
}

// Rétractation en ligne : déclaration, confirmation, accusé de réception ; et formulaire type du Code de la consommation
export default function Retractation() {
  const [params] = useSearchParams()
  const [form, setForm] = useState({ name: '', orderNumber: params.get('commande') ?? '', email: '' })
  const [order, setOrder] = useState(null)
  const [chosen, setChosen] = useState({}) // quantité par panneau
  const [requestId, setRequestId] = useState(null)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const run = task => async e => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      await task()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const find = run(async () => {
    const found = await callFunction('withdraw-order', { action: 'find', ...form })
    const possible = found.lines.filter(l => !l.personalised && l.remaining > 0)
    setChosen(possible.length === 1 ? { [possible[0].index]: possible[0].remaining } : {})
    setRequestId(newUuid())
    setOrder(found)
  })

  const confirm = run(async () => {
    const lines = Object.entries(chosen).filter(([, quantity]) => quantity > 0)
      .map(([index, quantity]) => ({ index: Number(index), quantity }))
    setResult(await callFunction('withdraw-order', { action: 'confirm', ...form, requestId, lines }))
  })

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
        {result ? <Done result={result} />
          : order ? (
            <ConfirmForm
              order={order} name={form.name.trim()} chosen={chosen} setChosen={setChosen} loading={loading}
              onSubmit={confirm} onBack={() => { setOrder(null); setError(null) }}
            />
          ) : <FindForm form={form} setForm={setForm} onSubmit={find} loading={loading} />}
        {error && (
          <div role="alert" className="max-w-md border border-red-500/40 bg-red-500/10 text-red-300 rounded-lg px-4 py-3">
            {error} Vous pouvez aussi envoyer votre déclaration à <ContactLink />.
          </div>
        )}
      </Section>

      <Section title="Formulaire type">
        <p>
          Vous préférez l’email ou le courrier ? Veuillez compléter et renvoyer le présent formulaire uniquement si vous
          souhaitez vous rétracter du contrat.
        </p>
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
