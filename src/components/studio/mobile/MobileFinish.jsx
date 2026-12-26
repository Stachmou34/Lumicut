import { useConfiguratorStore } from '../../../store/configuratorStore'
import { MATERIALS } from '../../../lib/materials'
import { STANDARD_WHITES, LIGHT_MODELS, DEFAULT_HUE_MODEL, lightingFor } from '../../../lib/lighting/lightingCatalog'
import { kelvinToHex } from '../../../lib/lighting/colorTemperature'
import { formatEuros } from '../../../lib/formatEuros'
import ListRow, { ListGroup } from './ListRow'

const HUE_WHEEL = 'conic-gradient(#ff5f5f, #ffd25f, #5fff8f, #5fc8ff, #b05fff, #ff5f5f)'

// Pastille à toucher : couleur, nom court, supplément éventuel
function Swatch({ background, label, extra, active, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className="flex flex-col items-center gap-1.5 py-1">
      <span
        className={`w-12 h-12 rounded-full ring-1 ring-white/20 ${active ? 'outline outline-2 outline-offset-[3px] outline-amber-400' : ''}`}
        style={{ background }}
      />
      <span className={`mt-1 text-[13px] leading-tight text-center ${active ? 'text-white font-medium' : 'text-slate-300'}`}>{label}</span>
      <span className="text-xs text-slate-400 leading-none">{extra}</span>
    </button>
  )
}

// Étape « Finition » sur téléphone : la matière et la lumière, sur un seul écran
export default function MobileFinish({ onSheet }) {
  const state = useConfiguratorStore()
  const { material, setMaterial, ledKelvin, setLedPreset, setLightModel } = state
  const lighting = lightingFor(state)
  const hueFrom = Math.min(...LIGHT_MODELS.filter(m => m.hue).map(m => lightingFor({ ...state, lightModel: m.id }).price))

  return (
    <div className="flex flex-col gap-5">
      <section>
        <h2 className="text-base font-semibold text-slate-100 mb-2">Matière</h2>
        <div className="grid grid-cols-5 gap-1">
          {MATERIALS.map(m => (
            <Swatch
              key={m.id}
              background={m.color}
              label={m.shortLabel}
              extra={m.surcharge ? `+${formatEuros(m.surcharge)}` : ''}
              active={material === m.id}
              onClick={() => setMaterial(m.id)}
            />
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-100 mb-2">Lumière</h2>
        <div className="grid grid-cols-4 gap-1">
          {STANDARD_WHITES.map(w => (
            <Swatch
              key={w.id}
              background={kelvinToHex(w.kelvin)}
              label={w.label}
              active={!lighting.hue && ledKelvin === w.kelvin}
              // Un blanc choisi ici est celui du ruban inclus : on quitte un éventuel ruban Hue
              onClick={() => { setLightModel('standard'); setLedPreset(w.id) }}
            />
          ))}
          <Swatch
            background={HUE_WHEEL}
            label="Couleurs"
            extra={`dès +${formatEuros(hueFrom)}`}
            active={lighting.hue}
            onClick={() => { if (!lighting.hue) setLightModel(DEFAULT_HUE_MODEL) }}
          />
        </div>
        {lighting.hue && (
          <div className="mt-3">
            <ListGroup>
              <ListRow
                label={lighting.model.name}
                value="Choisir le modèle et l’ambiance"
                aside={`+${formatEuros(lighting.price)}`}
                onClick={() => onSheet('light')}
              />
            </ListGroup>
          </div>
        )}
      </section>
    </div>
  )
}
