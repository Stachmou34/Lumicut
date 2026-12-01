import { useConfiguratorStore } from '../../store/configuratorStore'
import { MATERIALS } from '../../lib/materials'
import { getPanelMaterial, hasWhiteBack } from '../../lib/panelMaterials'
import { PANEL_DEPTH_MM } from '../../lib/panelProfile'
import { formatSurcharge } from '../../lib/formatEuros'
import { OptionCard } from './StepUI'

// Épaisseur de la plaque en millimètres (données de rendu et de découpe)
const thicknessMm = id => Math.round(getPanelMaterial(id).thickness * 1000)

// Étape « Matériau » : une carte par matière, avec sa pastille, son épaisseur et son supplément.
// Acrylique noir et fumé : dos blanc de série (voir WHITE_BACK), expliqué sous les cartes.
export default function MaterialSelector() {
  const { material, setMaterial } = useConfiguratorStore()

  return (
    <div className="flex flex-col gap-3">
      {MATERIALS.map(m => (
        <OptionCard
          key={m.id}
          active={material === m.id}
          onClick={() => setMaterial(m.id)}
          leading={
            <span
              className="w-10 h-10 flex-shrink-0 rounded-full ring-1 ring-white/15 shadow-inner"
              style={{ background: m.color }}
            />
          }
          title={m.label}
          subtitle={`Façade de ${thicknessMm(m.id)} mm, panneau en U de ${PANEL_DEPTH_MM / 10} cm${hasWhiteBack(m.id) ? ', dos blanc' : ''}`}
          aside={formatSurcharge(m.surcharge)}
        />
      ))}
      <p className="px-1 text-sm text-slate-400 leading-snug">
        Acrylique noir et fumé : dos blanc de série, sans supplément. Invisible une fois le panneau posé, il renvoie
        vers le centre du motif la lumière du ruban qu’un dos noir absorberait.
      </p>
    </div>
  )
}
