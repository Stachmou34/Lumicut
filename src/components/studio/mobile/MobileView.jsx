import { useConfiguratorStore } from '../../../store/configuratorStore'
import { ROOMS } from '../../../lib/rooms'
import { Segmented } from '../StepUI'
import ListRow, { ListGroup } from './ListRow'

const ANGLES = [{ id: 'face', label: 'Face' }, { id: 'angle', label: 'Côté' }, { id: 'detail', label: 'Détail' }, { id: 'room', label: 'Pièce' }]
const MOMENTS = [{ id: 'day', label: '☀️ Jour' }, { id: 'night', label: '🌙 Nuit' }]

// Réglages de l'aperçu sur téléphone : ils ne changent rien au panneau commandé
export default function MobileView({ webgl, view, onView, physical, onPhysical }) {
  const s = useConfiguratorStore()
  const show3D = webgl && s.previewMode === '3d'
  return (
    <div className="flex flex-col gap-3">
      {show3D && <Segmented options={ANGLES} value={view} onChange={onView} label="Angle de vue" />}
      <Segmented options={MOMENTS} value={s.dayNight} onChange={s.setDayNight} label="Moment de la journée" />
      <div className="-mx-4 px-4 flex gap-2 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Pièce">
        {ROOMS.map(r => (
          <button
            key={r.id}
            type="button"
            onClick={() => s.setAmbiance(r.id)}
            aria-pressed={s.ambiance === r.id}
            className={`flex-shrink-0 h-11 px-4 rounded-full border text-sm whitespace-nowrap ${s.ambiance === r.id ? 'border-amber-400 bg-amber-400/10 text-amber-200' : 'border-slate-700 text-slate-300'}`}
          >
            {r.emoji} {r.label}
          </button>
        ))}
      </div>
      <ListGroup>
        <ListRow label="Panneau allumé" toggled={s.lightOn} onClick={s.toggleLight} />
        {show3D && <ListRow label="Lumière réelle" value="Rendu plus fidèle, plus lent" toggled={physical} onClick={onPhysical} />}
        {webgl && <ListRow label="Vue 3D" toggled={show3D} onClick={() => s.setPreviewMode(show3D ? '2d' : '3d')} />}
      </ListGroup>
    </div>
  )
}
