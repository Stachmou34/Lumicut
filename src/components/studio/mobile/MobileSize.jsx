import { useConfiguratorStore } from '../../../store/configuratorStore'
import { SIZE_BASE, computePrice } from '../../../lib/computePrice'
import { SIZE_PRESETS, CUSTOM_LIMITS } from '../../../lib/sizes'
import { formatEuros } from '../../../lib/formatEuros'
import { SizeIcon, NumberField } from '../DimensionSelector'

const card = active => `rounded-2xl border transition-colors ${active ? 'border-amber-400 ring-1 ring-amber-400 bg-amber-400/[0.06]' : 'border-slate-700 bg-slate-800/40'}`

// Étape « Format » sur téléphone : tous les formats visibles d'un coup, sans défiler
export default function MobileSize() {
  const state = useConfiguratorStore()
  const { sizePreset, width, height, setSizePreset, setCustomSize } = state
  const custom = sizePreset === 'custom'

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-2.5">
        {SIZE_PRESETS.map(p => (
          <button
            key={p.id}
            type="button"
            onClick={() => setSizePreset(p.id, p.width, p.height)}
            aria-pressed={sizePreset === p.id}
            className={`flex flex-col gap-1.5 p-3.5 text-left ${card(sizePreset === p.id)}`}
          >
            <span className="flex items-center justify-between w-full">
              <SizeIcon width={p.width} height={p.height} active={sizePreset === p.id} />
              <span className={`text-base font-semibold ${sizePreset === p.id ? 'text-amber-300' : 'text-slate-100'}`}>{formatEuros(SIZE_BASE[p.id])}</span>
            </span>
            <span className="text-[15px] text-slate-100"><b className="font-semibold">{p.id}</b> · {p.width} × {p.height} cm</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setSizePreset('custom', width, height)}
        aria-pressed={custom}
        className={`flex items-center justify-between gap-3 px-4 min-h-[52px] text-left ${card(custom)}`}
      >
        <span className="text-[15px] text-slate-100">Sur mesure</span>
        <span className="text-sm text-slate-400">
          {custom ? formatEuros(computePrice(state).base) : `jusqu’à ${CUSTOM_LIMITS.width[1]} × ${CUSTOM_LIMITS.height[1]} cm`}
        </span>
      </button>
      {custom && (
        <div className="flex gap-3">
          <NumberField label="Largeur (cm)" value={width} min={CUSTOM_LIMITS.width[0]} max={CUSTOM_LIMITS.width[1]} onCommit={v => setCustomSize(v, height)} />
          <NumberField label="Hauteur (cm)" value={height} min={CUSTOM_LIMITS.height[0]} max={CUSTOM_LIMITS.height[1]} onCommit={v => setCustomSize(width, v)} />
        </div>
      )}
    </div>
  )
}
