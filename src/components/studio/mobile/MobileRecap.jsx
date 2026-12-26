import { useConfiguratorStore } from '../../../store/configuratorStore'
import { computePrice, OPTION_PRICES } from '../../../lib/computePrice'
import { formatEuros } from '../../../lib/formatEuros'
import { motifLabel } from '../../../lib/panelDesign'
import { materialLabel } from '../../../lib/materials'
import { getFixing } from '../../../lib/fixings'
import { getPlacementLabel } from '../../../lib/rooms'
import { lightingSummary, isHueModel } from '../../../lib/lighting/lightingCatalog'
import { cutNotice } from '../../../lib/mobileSteps'
import DeliveryEstimate from '../DeliveryEstimate'
import ShareDesignButton from '../ShareDesignButton'
import ListRow, { ListGroup } from './ListRow'

const extra = v => (v > 0 ? `+${formatEuros(v)}` : null)

// Résumé sur téléphone : chaque ligne se touche pour changer le choix, les options sont des interrupteurs
export default function MobileRecap({ onStep, onSheet, onAR }) {
  const state = useConfiguratorStore()
  const { showText, textContent, sizePreset, width, height, giftWrap, toggleGiftWrap, dimmer, toggleDimmer } = state
  const price = computePrice(state)
  const text = showText && textContent

  return (
    <div className="flex flex-col gap-4">
      <ListGroup>
        <ListRow label="Motif" value={motifLabel(state)} onClick={() => onStep('motif')} />
        <ListRow label={text ? 'Texte' : 'Ajouter un texte'} value={text ? `« ${textContent} »` : 'Prénom, date… sans supplément'} onClick={() => onSheet('text')} />
        <ListRow label="Format" value={`${sizePreset === 'custom' ? 'Sur mesure' : sizePreset} · ${width} × ${height} cm`} aside={formatEuros(price.base)} onClick={() => onStep('size')} />
        <ListRow label="Matière" value={materialLabel(state.material)} aside={extra(price.material)} onClick={() => onStep('finish')} />
        <ListRow label="Lumière" value={lightingSummary(state)} aside={extra(price.lighting)} onClick={() => onStep('finish')} />
        <ListRow label="Pose" value={`${getPlacementLabel(state.placement)} · ${getFixing(state.mounting).label}`} onClick={() => onSheet('fixing')} />
      </ListGroup>

      <ListGroup>
        <ListRow label="Emballage cadeau" aside={extra(OPTION_PRICES.giftWrap)} toggled={giftWrap} onClick={toggleGiftWrap} />
        {/* Un ruban Hue se règle dans l'application : pas de variateur */}
        {!isHueModel(state.lightModel) && (
          <ListRow label="Variateur de lumière" aside={extra(OPTION_PRICES.dimmer)} toggled={dimmer} onClick={toggleDimmer} />
        )}
      </ListGroup>

      {cutNotice(state.cutCheck) === 'fine' && (
        <ListGroup><ListRow label="Passages fins à la découpe" value="Le panneau peut être commandé. Voir où" onClick={() => onSheet('check')} /></ListGroup>
      )}

      <DeliveryEstimate />

      <ListGroup>
        <ListRow label="Voir sur mon mur" value="Avec l’appareil photo" onClick={onAR} />
        <ListRow label="Comment poser le ruban ?" value="Livré avec le panneau, à coller au dos" onClick={() => onSheet('strip')} />
      </ListGroup>

      <ShareDesignButton />
    </div>
  )
}
