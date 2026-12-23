import { useState } from 'react'
import JSZip from 'jszip'
import { useAdminStore, KANBAN_COLUMNS, kanbanColumnOf } from '../../store/adminStore'
import { orderPanels, prepareCutFiles, cutFileName, downloadBlob, savedSettings } from '../../lib/workshop'
import KanbanCard from './KanbanCard'
import OrderDetailModal from './OrderDetailModal'

// Fichiers de découpe de toutes les commandes « À produire », dans un seul ZIP (DXF et SVG de chaque panneau).
// Un panneau impossible à préparer ou à vérifier est listé dans A-VERIFIER.txt, jamais laissé de côté en silence.
// Renvoie le nombre de lignes à vérifier.
async function downloadCutFiles(orders, onProgress) {
  const panels = orders.filter(o => o.status === 'paid').flatMap(orderPanels)
  const zip = new JSZip()
  const settings = savedSettings()
  const toCheck = []
  for (const [i, panel] of panels.entries()) {
    onProgress(`Panneau ${i + 1} sur ${panels.length}…`)
    await new Promise(r => setTimeout(r, 30)) // laisse s'afficher l'avancement
    try {
      const files = await prepareCutFiles(panel, settings)
      zip.file(cutFileName(panel, files, 'dxf'), files.dxf)
      zip.file(cutFileName(panel, files, 'svg'), files.svg)
      for (const w of files.warnings) toCheck.push(`${panel.key} (${panel.name}) : ${w}`)
    } catch (err) {
      toCheck.push(`${panel.key} (${panel.name}) : PAS DE FICHIER, ${err.message}`)
    }
  }
  if (toCheck.length) zip.file('A-VERIFIER.txt', toCheck.join('\r\n'))
  downloadBlob(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), `decoupe_${new Date().toISOString().split('T')[0]}.zip`)
  return toCheck.length
}

// Kanban en 4 colonnes avec drag & drop HTML5
export default function KanbanBoard() {
  const orders = useAdminStore(s => s.orders)
  const moveOrderToKanbanColumn = useAdminStore(s => s.moveOrderToKanbanColumn)
  const openShipping = useAdminStore(s => s.openShipping)
  const [draggingId, setDraggingId] = useState(null)
  const [overColumn, setOverColumn] = useState(null)
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [progress, setProgress] = useState(null) // avancement de la préparation des fichiers

  const downloadAll = async () => {
    if (!orders.some(o => o.status === 'paid')) {
      alert('Aucune commande à produire.')
      return
    }
    setProgress('Préparation…')
    try {
      const toCheck = await downloadCutFiles(orders, setProgress)
      if (toCheck) alert(`${toCheck} point${toCheck > 1 ? 's' : ''} à vérifier avant de découper : voir A-VERIFIER.txt dans le ZIP.`)
    } catch (err) {
      alert(`Fichiers non préparés : ${err.message}`)
    } finally {
      setProgress(null)
    }
  }

  // Filtrer les commandes pertinentes pour la production
  const productionOrders = orders.filter(o =>
    o.status === 'paid' || o.status === 'in_production'
  )

  const handleDragStart = (orderId) => setDraggingId(orderId)

  const handleDragOver = (e, columnId) => {
    e.preventDefault()
    setOverColumn(columnId)
  }

  const handleDrop = (e, columnId) => {
    e.preventDefault()
    if (draggingId) {
      moveOrderToKanbanColumn(draggingId, columnId)
    }
    setDraggingId(null)
    setOverColumn(null)
  }

  const handleDragEnd = () => {
    setDraggingId(null)
    setOverColumn(null)
  }

  return (
    <>
      {/* Barre d'actions */}
      <div className="flex items-center justify-between mb-6">
        <p className="text-gray-400 text-sm">
          {productionOrders.length} commande{productionOrders.length !== 1 ? 's' : ''} en cours
        </p>
        <button
          onClick={downloadAll}
          disabled={Boolean(progress)}
          className="flex items-center gap-2 px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm
                     rounded-lg transition-colors font-medium"
        >
          {progress ?? '⬇ Fichiers de découpe à produire (ZIP)'}
        </button>
      </div>

      {/* Colonnes kanban */}
      <div className="grid grid-cols-4 gap-4 items-start">
        {KANBAN_COLUMNS.map(col => {
          const colOrders = productionOrders.filter(o => kanbanColumnOf(o) === col.id)
          const isOver = overColumn === col.id

          return (
            <div
              key={col.id}
              onDragOver={e => handleDragOver(e, col.id)}
              onDrop={e => handleDrop(e, col.id)}
              onDragLeave={() => setOverColumn(null)}
              className={`rounded-xl border-2 transition-colors min-h-64 p-3 ${
                isOver ? 'border-violet-500/50 bg-violet-500/5' : `${col.color} bg-gray-900/50`
              }`}
            >
              {/* En-tête colonne */}
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-white font-semibold text-sm">{col.label}</h3>
                <span className="text-gray-400 text-xs bg-gray-800 px-2 py-0.5 rounded-full">
                  {colOrders.length}
                </span>
              </div>

              {/* Cartes */}
              <div className="space-y-3" onDragEnd={handleDragEnd}>
                {colOrders.map(order => (
                  <KanbanCard
                    key={order.id}
                    order={order}
                    onDragStart={handleDragStart}
                    onClick={() => setSelectedOrder(order)}
                    onShip={col.id === 'ready' ? () => openShipping(order.id) : null}
                  />
                ))}
                {colOrders.length === 0 && (
                  <div className="text-gray-600 text-xs text-center py-8 border border-dashed border-gray-800 rounded-lg">
                    Glissez une commande ici
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Modal détail */}
      {selectedOrder && (
        <OrderDetailModal
          order={orders.find(o => o.id === selectedOrder.id)}
          onClose={() => setSelectedOrder(null)}
        />
      )}
    </>
  )
}
