import { useEffect } from 'react'
import { useConfiguratorStore } from '../../../store/configuratorStore'
import { lightingFor } from '../../../lib/lighting/lightingCatalog'
import FabricationCheck from '../FabricationCheck'
import CutStylePicker from '../CutStylePicker'
import MotifAdjuster from '../MotifAdjuster'
import GeneratorPanel from '../GeneratorPanel'
import { IdeasGrid } from '../MotifSelector'
import SVGRepoSearch from '../SVGRepoSearch'
import FixingSelector from '../FixingSelector'
import { HueChoices } from '../LightingSelector'
import StripInstallPreview from '../StripInstallPreview'
import { cutNotice } from '../../../lib/mobileSteps'
import MobileText from './MobileText'
import MobileView from './MobileView'
import ListRow, { ListGroup } from './ListRow'

// Problème de découpe signalé dans le volet même où il se corrige (rien quand tout va bien)
function CutProblem() {
  const notice = useConfiguratorStore(s => cutNotice(s.cutCheck))
  if (!notice) return null
  if (notice === 'fine') return <p className="text-sm text-slate-400">Quelques passages seront fins à la découpe. Un texte ou un motif plus grand sera plus solide.</p>
  return <FabricationCheck />
}

// Volet « Position » : le motif est sélectionné, on le déplace avec le doigt sur l'aperçu
function PlaceMotif() {
  useEffect(() => {
    useConfiguratorStore.getState().setSelectedElement('motif')
    return () => useConfiguratorStore.getState().setSelectedElement(null)
  }, [])
  return <MotifAdjuster />
}

// Contenu de chaque volet du studio sur téléphone
export default function SheetContent({ sheet, onSheet, onGift, onAdvisor, view }) {
  const state = useConfiguratorStore()
  switch (sheet) {
    case 'text': return <MobileText notice={<CutProblem />} />
    case 'style': return <div className="flex flex-col gap-4"><CutProblem /><CutStylePicker /></div>
    case 'place': return <div className="flex flex-col gap-4"><CutProblem /><PlaceMotif /></div>
    case 'check': return <FabricationCheck />
    case 'create': return <div className="flex flex-col gap-4"><GeneratorPanel /><IdeasGrid /></div>
    case 'online': return <SVGRepoSearch />
    case 'light': return <HueChoices />
    case 'fixing': return <FixingSelector />
    case 'strip': return <StripInstallPreview state={state} lighting={lightingFor(state)} pinned={false} />
    case 'view': return <MobileView {...view} />
    case 'ideas':
      return (
        <ListGroup>
          <ListRow icon="🎁" label="C’est pour un cadeau" value="Trois questions, une proposition" onClick={onGift} />
          <ListRow icon="💬" label="Demander au conseiller" value="Décrivez votre idée ou votre pièce" onClick={onAdvisor} />
          <ListRow icon="✨" label="Créer un motif unique" value="Mandala, montagnes, forêt, soleil…" onClick={() => onSheet('create')} />
          <ListRow icon="🔎" label="Chercher en ligne" value="Des icônes libres de droits, en plus du catalogue" onClick={() => onSheet('online')} />
        </ListGroup>
      )
    default: return null
  }
}
