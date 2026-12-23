import { useAdminStore } from '../../store/adminStore'
import { formatEuros } from '../../lib/formatEuros'
import { refundAmount, refundDeadline, formatDay, formatDateTime } from '../../lib/withdrawal'

// Rétractations déclarées en ligne par le client : quoi rembourser, avant quand, accusé de réception
export default function WithdrawalPanel({ order }) {
  const closeWithdrawal = useAdminStore(s => s.closeWithdrawal)
  const resendAcknowledgement = useAdminStore(s => s.resendAcknowledgement)
  if (!order.withdrawals?.length) return null

  return (
    <section>
      <h3 className="text-gray-300 font-semibold text-sm mb-3 uppercase tracking-wider">Rétractation</h3>
      <div className="space-y-2">
        {order.withdrawals.map(w => (
          <div key={w.id} className={`rounded-lg px-4 py-3 text-sm space-y-1 border ${w.handledAt ? 'bg-gray-800 border-gray-700 text-gray-300' : 'bg-red-500/10 border-red-500/30 text-red-200'}`}>
            <p className="text-white font-medium">{w.lines.map(l => `${l.quantity} × ${l.label}`).join(', ')}</p>
            <p>Déclarée le {formatDateTime(w.receivedAt)} par {w.name}</p>
            {w.late && <p className="text-amber-300">Reçue après la fin du délai ({formatDay(w.deadline)}) : vérifie la vraie date de réception du colis.</p>}
            {!w.handledAt && ['paid', 'in_production'].includes(order.status) && <p>Pas encore expédiée : arrête la fabrication de ces panneaux.</p>}
            {!w.handledAt && (
              <p>
                À rembourser dans Stripe : <strong>{formatEuros(refundAmount(order, w), { cents: true })}</strong>, au plus tard le {formatDay(refundDeadline(w))}
                {['shipped', 'delivered'].includes(order.status) && ' (tu peux attendre le retour du panneau ou la preuve de son envoi)'}.
              </p>
            )}
            <p>{w.acknowledgedAt ? `Accusé de réception envoyé le ${formatDateTime(w.acknowledgedAt)}` : 'Accusé de réception non envoyé au client'}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {!w.acknowledgedAt && (
                <button onClick={() => resendAcknowledgement(order.id, w.id)} className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium rounded-lg transition-colors">
                  Envoyer l’accusé
                </button>
              )}
              {w.handledAt
                ? <span className="text-green-300">Traitée le {formatDateTime(w.handledAt)}</span>
                : (
                  <button onClick={() => closeWithdrawal(order.id, w.id)} className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 border border-gray-700 text-white text-xs rounded-lg transition-colors">
                    Marquer comme traitée
                  </button>
                )}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
