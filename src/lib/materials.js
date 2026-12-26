// Matériaux proposés (libellé affiché au client, nom court pour les pastilles sur téléphone, couleur de pastille, supplément en euros)
export const MATERIALS = [
  { id: 'acrylic-black',  label: 'Acrylique noir mat',   shortLabel: 'Noir mat',  color: '#111',    surcharge: 0, popular: true },
  { id: 'acrylic-white',  label: 'Acrylique blanc',      shortLabel: 'Blanc',    color: '#f0f0f0', surcharge: 0 },
  { id: 'acrylic-smoked', label: 'Acrylique fumé',       shortLabel: 'Fumé',     color: '#1a1a3a', surcharge: 10 },
  { id: 'birch-plywood',  label: 'Contreplaqué bouleau', shortLabel: 'Bouleau', color: '#c8a97a', surcharge: 5 },
  { id: 'mdf-black',      label: 'MDF peint noir',       shortLabel: 'MDF noir',    color: '#1a1a1a', surcharge: 5 },
]

// Libellé d'un matériau à partir de son identifiant (jamais l'identifiant technique au client)
export function materialLabel(id) {
  return MATERIALS.find(m => m.id === id)?.label ?? (id ? String(id).replace(/-/g, ' ') : '')
}
