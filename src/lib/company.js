// Identité du vendeur, affichée dans les mentions légales, les CGV, la confidentialité et la rétractation.
// null : information pas encore fournie. Les pages l'affichent alors « à compléter » et l'admin le signale.
// Ne jamais remplir au hasard : ces informations engagent le vendeur.
export const COMPANY = {
  brand: 'LumiCut',
  site: 'lumicut.fr',
  email: 'contact@lumicut.fr',
  owner: null,          // nom et prénom suivis de « EI » (entreprise individuelle), ou dénomination de la société
  legalForm: null,      // ex. « Entrepreneur individuel », « SAS au capital de 1 000 € »
  address: null,        // adresse du siège
  returnAddress: null,  // adresse où renvoyer un panneau (facultatif : sinon, celle du siège)
  phone: null,
  siret: null,
  register: null,       // ex. « RCS Montpellier 123 456 789 » ou « RNE 123 456 789 »
  vatNumber: null,      // TVA intracommunautaire (« FR… »)
  director: null,       // directeur de la publication : une personne, pas une fonction
  repId: null,          // identifiant unique REP (« FR… ») : emballages et équipements électriques
  mediatorName: null,   // médiateur de la consommation choisi par le vendeur
  mediatorAddress: null,
  mediatorSite: null,
}

export const COMPANY_LABELS = {
  owner: 'nom de l’entrepreneur ou de la société',
  legalForm: 'forme juridique',
  address: 'adresse du siège',
  phone: 'téléphone',
  siret: 'SIRET',
  register: 'immatriculation (RCS ou RNE)',
  vatNumber: 'numéro de TVA',
  director: 'directeur de la publication',
  repId: 'identifiant unique REP',
  mediatorName: 'médiateur de la consommation',
  mediatorAddress: 'adresse du médiateur',
  mediatorSite: 'site du médiateur',
}

// Libellés des informations qui manquent encore
export function missingCompanyInfo(company = COMPANY) {
  return Object.keys(COMPANY_LABELS).filter(key => !company[key]).map(key => COMPANY_LABELS[key])
}
