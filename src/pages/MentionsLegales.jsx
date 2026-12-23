import { Link } from 'react-router-dom'
import LegalPage, { Section, Strong, Info, ContactLink } from '../components/shared/LegalPage'
import { COMPANY } from '../lib/company'

export default function MentionsLegales() {
  return (
    <LegalPage title="Mentions légales" subtitle="Loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie numérique">
      <Section title="Éditeur du site">
        <p>Le site {COMPANY.site} est édité, sous la marque {COMPANY.brand}, par :</p>
        <p><Strong>Nom :</Strong> <Info name="owner" /></p>
        <p><Strong>Forme juridique :</Strong> <Info name="legalForm" /></p>
        <p><Strong>Siège :</Strong> <Info name="address" /></p>
        <p><Strong>Téléphone :</Strong> <Info name="phone" /></p>
        <p><Strong>Email :</Strong> <ContactLink /></p>
        <p><Strong>SIRET :</Strong> <Info name="siret" /></p>
        <p><Strong>Immatriculation :</Strong> <Info name="register" /></p>
        <p><Strong>TVA intracommunautaire :</Strong> <Info name="vatNumber" /></p>
        <p><Strong>Identifiant unique REP (emballages, équipements électriques) :</Strong> <Info name="repId" /></p>
      </Section>

      <Section title="Directeur de la publication">
        <p><Info name="director" /></p>
      </Section>

      <Section title="Hébergement">
        <p><Strong>Site :</Strong> Netlify, Inc., 101 2nd Street, San Francisco, CA 94105, États-Unis — netlify.com</p>
        <p><Strong>Base de données des commandes :</Strong> Supabase — supabase.com</p>
      </Section>

      <Section title="Propriété intellectuelle">
        <p>
          Les textes, visuels et logos du site sont protégés par le droit d’auteur et ne peuvent pas être reproduits
          sans autorisation écrite.
        </p>
        <p>
          Certains motifs viennent d’auteurs tiers, sous licence libre ou dans le domaine public : ils sont cités dans
          les <Link to="/credits" className="text-amber-400 hover:text-amber-300">crédits des motifs</Link>.
        </p>
      </Section>

      <Section title="Médiation de la consommation">
        <p>
          <Info name="mediatorName" />, <Info name="mediatorAddress" />, <Info name="mediatorSite" />. Les conditions
          de saisine sont dans les <Link to="/cgv" className="text-amber-400 hover:text-amber-300">CGV</Link>.
        </p>
      </Section>

      <Section title="Données personnelles">
        <p>
          Voir la <Link to="/politique-confidentialite" className="text-amber-400 hover:text-amber-300">politique de confidentialité</Link>.
        </p>
      </Section>
    </LegalPage>
  )
}
