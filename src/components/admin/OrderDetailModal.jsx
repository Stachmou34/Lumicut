import { useState } from 'react'
import { useAdminStore, STATUS_CONFIG, MATERIAL_LABELS, MOTIF_LABELS } from '../../store/adminStore'
import CutFilePanel from './CutFilePanel'
import WithdrawalPanel from './WithdrawalPanel'
import { lightingBomLines } from '../../lib/lighting/lightingCatalog'
import { materialLabel } from '../../lib/materials'
import { hasWhiteBack } from '../../lib/panelMaterials'
import { escapeHtml } from '../../lib/escapeHtml'

// Adresse en lignes : commandes du site (line1, postal_code) et données de démo (street, zip)
function addressLines(address = {}) {
  return [
    address.line1 ?? address.street,
    address.line2,
    [address.postal_code ?? address.zip, address.city].filter(Boolean).join(' '),
    address.country,
  ].filter(Boolean)
}

// Matière d'un panneau pour l'atelier : acrylique noir et fumé avec leur dos blanc de série (voir WHITE_BACK)
function materialForWorkshop(id, label) {
  return `${label}${hasWhiteBack(id) ? ' · dos blanc' : ''}`
}

// Description courte d'un panneau commandé (commandes passées depuis l'enregistrement de tous les articles)
function itemTitle(item) {
  return `${item.quantity} × ${item.motifName ?? item.motifId ?? 'Panneau'} — ${item.width}×${item.height} cm · ${materialForWorkshop(item.material, materialLabel(item.material))}`
}

function itemOptions(item) {
  return [item.options?.giftWrap && 'Emballage cadeau', item.options?.dimmer && 'Variateur', item.options?.engraving && `Gravure : ${item.options.engraving}`]
    .filter(Boolean)
}

// Génère et ouvre une fenêtre d'impression pour le bon de livraison.
// Toutes les données client sont échappées : un nom ou une adresse ne peut pas injecter de code.
function printDeliveryNote(order) {
  const e = escapeHtml
  const items = Array.isArray(order.items) && order.items.length ? order.items : null
  const panelRows = items
    ? items.map(item => `<div class="row"><span>${e(itemTitle(item))}</span><span>${e(itemOptions(item).join(' · '))}</span></div>`).join('')
    : `<div class="row"><span class="label">Taille</span><span>${e(order.config?.size)}</span></div>
    <div class="row"><span class="label">Matériau</span><span>${e(materialForWorkshop(order.config?.material, MATERIAL_LABELS[order.config?.material] ?? order.config?.material))}</span></div>
    <div class="row"><span class="label">Motif</span><span>${e(MOTIF_LABELS[order.config?.motif] ?? order.config?.motif)}</span></div>
    <div class="row"><span class="label">LED</span><span>${e(order.config?.led)}</span></div>
    ${order.config?.engraving ? `<div class="row"><span class="label">Gravure</span><span>${e(order.config.engraving)}</span></div>` : ''}`
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Bon de livraison ${e(order.id)}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 40px; color: #000; }
    h1 { font-size: 22px; margin-bottom: 4px; }
    .subtitle { color: #666; font-size: 13px; margin-bottom: 32px; }
    .section { margin-bottom: 20px; }
    .section h2 { font-size: 14px; font-weight: bold; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin-bottom: 10px; }
    .row { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 6px; font-size: 13px; }
    .label { color: #666; }
  </style>
</head>
<body>
  <h1>LumiCut — Bon de livraison</h1>
  <div class="subtitle">Commande ${e(order.id)} · ${e(new Date(order.created_at).toLocaleDateString('fr-FR'))}</div>

  <div class="section">
    <h2>Client</h2>
    <div class="row"><span class="label">Nom</span><span>${e(order.customer_name)}</span></div>
    <div class="row"><span class="label">Email</span><span>${e(order.customer_email)}</span></div>
    ${order.customer_phone ? `<div class="row"><span class="label">Téléphone</span><span>${e(order.customer_phone)}</span></div>` : ''}
    <div class="row"><span class="label">Adresse</span><span>${addressLines(order.customer_address).map(e).join('<br>')}</span></div>
  </div>

  <div class="section">
    <h2>Commande</h2>
    ${panelRows}
  </div>

  <div class="section">
    <h2>Prix</h2>
    <div class="row"><span class="label">Prix HT</span><span>${e(Number(order.price_ht ?? 0).toFixed(2))} €</span></div>
    <div class="row"><span class="label">TVA (20%)</span><span>${e(((order.price_ttc ?? 0) - (order.price_ht ?? 0)).toFixed(2))} €</span></div>
    <div class="row"><span><strong>Total TTC</strong></span><span><strong>${e(Number(order.price_ttc ?? 0).toFixed(2))} €</strong></span></div>
  </div>
</body>
</html>`

  const win = window.open('', '_blank')
  win.document.write(html)
  win.document.close()
  win.print()
}

// Modal de détail d'une commande
export default function OrderDetailModal({ order, onClose }) {
  const requestStatus = useAdminStore(s => s.requestStatus)
  const openShipping = useAdminStore(s => s.openShipping)
  const updateOrderNotes = useAdminStore(s => s.updateOrderNotes)
  const [notes, setNotes] = useState(order.notes ?? '')
  const [notesSaved, setNotesSaved] = useState(false)

  if (!order) return null

  const handleStatusChange = (e) => {
    requestStatus(order.id, e.target.value)
  }

  const handleSaveNotes = () => {
    updateOrderNotes(order.id, notes)
    setNotesSaved(true)
    setTimeout(() => setNotesSaved(false), 2000)
  }

  const handleOpenEmail = () => {
    const subject = encodeURIComponent(`Votre commande LumiCut ${order.id}`)
    const body = encodeURIComponent(`Bonjour ${order.customer_name.split(' ')[0]},\n\nConcernant votre commande ${order.id}...\n\nCordialement,\nL'équipe LumiCut`)
    window.open(`mailto:${order.customer_email}?subject=${subject}&body=${body}`)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-gray-900 rounded-2xl border border-gray-700 w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* En-tête */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <div>
            <h2 className="text-white font-bold text-lg">{order.id}</h2>
            <p className="text-gray-400 text-sm">
              {order.customer_name} · {order.customer_address?.city} ·{' '}
              {new Date(order.created_at).toLocaleDateString('fr-FR', {
                day: '2-digit', month: 'long', year: 'numeric',
              })}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors text-2xl leading-none"
          >
            ×
          </button>
        </div>

        {/* Contenu scrollable */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {order.payment_issue && (
            <div role="alert" className="bg-red-500/10 border border-red-500/30 text-red-300 text-sm rounded-lg px-4 py-3">
              ⚠️ {order.payment_issue}
            </div>
          )}
          {/* Statut + actions */}
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={order.status}
              onChange={handleStatusChange}
              className="bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2
                         focus:outline-none focus:border-violet-500"
            >
              {Object.entries(STATUS_CONFIG).map(([val, cfg]) => (
                <option key={val} value={val}>{cfg.label}</option>
              ))}
            </select>

            <button
              onClick={() => printDeliveryNote(order)}
              className="flex items-center gap-1.5 px-3 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700
                         text-white text-sm rounded-lg transition-colors"
            >
              🖨 Bon de livraison
            </button>

            <button
              onClick={handleOpenEmail}
              className="flex items-center gap-1.5 px-3 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700
                         text-white text-sm rounded-lg transition-colors"
            >
              ✉ Email client
            </button>
          </div>

          <WithdrawalPanel order={order} />

          {/* Configuration du panneau */}
          <section>
            <h3 className="text-gray-300 font-semibold text-sm mb-3 uppercase tracking-wider">
              Configuration du panneau
            </h3>
            <div className="grid grid-cols-2 gap-2 text-sm">
              {[
                ['Taille', order.config?.size],
                ['Matériau', materialForWorkshop(order.config?.material, MATERIAL_LABELS[order.config?.material] ?? order.config?.material)],
                ['Motif', MOTIF_LABELS[order.config?.motif] ?? order.config?.motif],
                ['LED (aperçu)', order.config?.led],
                ['Variateur', order.config?.dimmer ? 'Oui' : 'Non'],
                ['Gravure', order.config?.engraving || '—'],
              ].map(([label, val]) => (
                <div key={label} className="bg-gray-800 rounded-lg px-3 py-2.5">
                  <span className="text-gray-500 block text-xs">{label}</span>
                  <span className="text-white font-medium">{val}</span>
                </div>
              ))}
            </div>
            {/* Éclairage à préparer : ruban, coupe, collage (commandes passées depuis l'arrivée de Philips Hue) */}
            {order.config?.lighting && (
              <div className="mt-2 bg-gray-800 rounded-lg px-3 py-2.5 text-sm">
                <span className="text-gray-500 block text-xs">Éclairage à préparer</span>
                {lightingBomLines(order.config.lighting).map(line => (
                  <span key={line} className="text-white block">{line}</span>
                ))}
              </div>
            )}
          </section>

          {/* Tous les panneaux de la commande (commandes passées depuis l'enregistrement de tous les articles) */}
          {Array.isArray(order.items) && order.items.length > 0 && (
            <section>
              <h3 className="text-gray-300 font-semibold text-sm mb-3 uppercase tracking-wider">
                Panneaux commandés ({order.items.reduce((n, i) => n + (i.quantity ?? 1), 0)})
              </h3>
              <div className="space-y-2">
                {order.items.map((item, i) => (
                  <div key={i} className="bg-gray-800 rounded-lg px-3 py-2.5 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-white font-medium">{itemTitle(item)}</span>
                      <span className="text-gray-300 whitespace-nowrap">{Number(item.lineTotal ?? 0).toFixed(2)} €</span>
                    </div>
                    {item.lighting && lightingBomLines(item.lighting).map(line => (
                      <span key={line} className="text-gray-400 block text-xs">{line}</span>
                    ))}
                    {itemOptions(item).length > 0 && (
                      <span className="text-amber-300 block text-xs mt-0.5">{itemOptions(item).join(' · ')}</span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <CutFilePanel order={order} />

          {/* Adresse de livraison */}
          <section>
            <h3 className="text-gray-300 font-semibold text-sm mb-3 uppercase tracking-wider">
              Livraison
            </h3>
            <div className="bg-gray-800 rounded-lg px-4 py-3 text-sm text-white space-y-0.5">
              <p>{order.customer_name}</p>
              {addressLines(order.customer_address).map(line => <p key={line}>{line}</p>)}
              <p className="text-gray-400 text-xs mt-1">
                {order.customer_email}{order.customer_phone ? ` · ${order.customer_phone}` : ''}
              </p>
              {/* Suivi du colis, dès que la commande est partie */}
              {(order.tracking || order.status === 'shipped' || order.status === 'delivered') && (
                <div className="flex items-center justify-between gap-3 border-t border-gray-700 pt-2 mt-2">
                  {order.tracking ? (
                    <span>
                      {order.tracking.carrier} <span className="font-mono">{order.tracking.number}</span>
                      {order.tracking.url && (
                        <a href={order.tracking.url} target="_blank" rel="noreferrer" className="ml-2 text-violet-400 hover:text-violet-300 underline">
                          Suivre ↗
                        </a>
                      )}
                    </span>
                  ) : (
                    <span className="text-gray-400">Expédiée sans numéro de suivi</span>
                  )}
                  <button onClick={() => openShipping(order.id)} className="text-violet-400 hover:text-violet-300 whitespace-nowrap">
                    {order.tracking ? 'Modifier' : 'Ajouter le suivi'}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Prix */}
          <section>
            <h3 className="text-gray-300 font-semibold text-sm mb-3 uppercase tracking-wider">Prix</h3>
            <div className="bg-gray-800 rounded-lg px-4 py-3 text-sm flex justify-between">
              <div className="space-y-1">
                <p className="text-gray-400">HT</p>
                <p className="text-gray-400">TVA 20%</p>
                <p className="text-white font-semibold">TTC</p>
              </div>
              <div className="space-y-1 text-right">
                <p className="text-white">{order.price_ht?.toFixed(2)} €</p>
                <p className="text-white">{((order.price_ttc ?? 0) - (order.price_ht ?? 0)).toFixed(2)} €</p>
                <p className="text-white font-semibold">{order.price_ttc?.toFixed(2)} €</p>
              </div>
            </div>
          </section>

          {/* Historique des statuts */}
          <section>
            <h3 className="text-gray-300 font-semibold text-sm mb-3 uppercase tracking-wider">
              Historique
            </h3>
            <div className="space-y-2">
              {[...(order.status_history ?? [])].reverse().map((entry, i) => (
                <div key={i} className="flex items-center gap-3 text-sm">
                  <span className={`px-2 py-0.5 rounded-full text-xs ${STATUS_CONFIG[entry.status]?.badge ?? 'bg-gray-700 text-gray-300'}`}>
                    {STATUS_CONFIG[entry.status]?.label ?? entry.status}
                  </span>
                  <span className="text-gray-500 text-xs">
                    {new Date(entry.timestamp).toLocaleString('fr-FR', {
                      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                    })}
                  </span>
                  {entry.note && <span className="text-gray-400 text-xs">{entry.note}</span>}
                </div>
              ))}
            </div>
          </section>

          {/* Notes internes */}
          <section>
            <h3 className="text-gray-300 font-semibold text-sm mb-3 uppercase tracking-wider">
              Notes internes
            </h3>
            <div className="space-y-2">
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                rows={3}
                placeholder="Notes pour l'équipe de production..."
                className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5
                           resize-none focus:outline-none focus:border-violet-500 transition-colors"
              />
              <button
                onClick={handleSaveNotes}
                className="px-4 py-1.5 bg-violet-600 hover:bg-violet-500 text-white text-sm rounded-lg transition-colors"
              >
                {notesSaved ? '✓ Sauvegardé' : 'Sauvegarder'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
