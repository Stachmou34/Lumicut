import { useState } from 'react'
import { useAdminStore } from '../../store/adminStore'
import { CARRIERS, OTHER_CARRIER, buildTracking } from '../../lib/tracking'

const FIELD = 'w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500'

// Fenêtre d'expédition : transporteur et numéro de suivi, puis passage à « Expédiée » et email au client.
// Pour une commande déjà expédiée, elle sert à ajouter ou corriger le suivi.
export default function ShippingDialog({ order, onClose }) {
  const shipOrder = useAdminStore(s => s.shipOrder)
  const saved = order.tracking
  const alreadyShipped = order.status === 'shipped' || order.status === 'delivered'
  const [form, setForm] = useState({
    carrierId: saved?.carrierId ?? '',
    number: saved?.number ?? '',
    otherName: saved?.carrierId === OTHER_CARRIER ? saved.carrier : '',
    otherUrl: saved?.carrierId === OTHER_CARRIER ? saved.url ?? '' : '',
  })
  const [showError, setShowError] = useState(false)
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))
  const address = order.customer_address
  const { tracking, error } = buildTracking(form, address?.postal_code ?? address?.zip)

  const submit = notify => {
    if (error) {
      setShowError(true)
      return
    }
    shipOrder(order.id, { tracking, notify })
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="shipping-title"
        onSubmit={e => { e.preventDefault(); submit(true) }}
        onKeyDown={e => { if (e.key === 'Escape') onClose() }}
        className="bg-gray-900 rounded-2xl border border-gray-700 w-full max-w-md p-6 space-y-4"
      >
        <div>
          <h2 id="shipping-title" className="text-white font-bold text-lg">
            {alreadyShipped ? 'Suivi du colis' : 'Expédier la commande'}
          </h2>
          <p className="text-gray-400 text-sm">{order.customer_name} · {address?.city}</p>
        </div>

        <label className="block text-sm text-gray-300 space-y-1">
          <span>Transporteur</span>
          <select autoFocus value={form.carrierId} onChange={set('carrierId')} className={FIELD}>
            <option value="" disabled>Choisir…</option>
            {CARRIERS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        {form.carrierId === OTHER_CARRIER && (
          <>
            <label className="block text-sm text-gray-300 space-y-1">
              <span>Nom du transporteur</span>
              <input value={form.otherName} onChange={set('otherName')} className={FIELD} />
            </label>
            <label className="block text-sm text-gray-300 space-y-1">
              <span>Lien de suivi (facultatif)</span>
              <input value={form.otherUrl} onChange={set('otherUrl')} placeholder="https://…" className={FIELD} />
            </label>
          </>
        )}
        <label className="block text-sm text-gray-300 space-y-1">
          <span>Numéro de suivi</span>
          <input value={form.number} onChange={set('number')} autoComplete="off" className={`${FIELD} font-mono`} />
        </label>

        {tracking?.url && (
          <a href={tracking.url} target="_blank" rel="noreferrer" className="inline-block text-violet-400 hover:text-violet-300 text-sm underline">
            Vérifier le lien de suivi ↗
          </a>
        )}
        {showError && error && <p role="alert" className="text-red-300 text-sm">{error}</p>}

        <div className="space-y-2 pt-1">
          <button type="submit" className="w-full px-4 py-2.5 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors">
            {alreadyShipped ? 'Enregistrer et prévenir le client' : 'Expédier et prévenir le client'}
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (alreadyShipped) {
                  submit(false)
                } else {
                  shipOrder(order.id, { tracking: null, notify: true })
                  onClose()
                }
              }}
              className="flex-1 px-3 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 text-sm rounded-lg transition-colors"
            >
              {alreadyShipped ? 'Enregistrer sans email' : 'Expédier sans suivi'}
            </button>
            <button type="button" onClick={onClose} className="flex-1 px-3 py-2 text-gray-400 hover:text-white text-sm rounded-lg transition-colors">
              Annuler
            </button>
          </div>
          {!alreadyShipped && (
            <p className="text-gray-500 text-xs">Dans les deux cas, le client reçoit l’email « Votre panneau est en route ».</p>
          )}
        </div>
      </form>
    </div>
  )
}
