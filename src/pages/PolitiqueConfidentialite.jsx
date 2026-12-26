import LegalPage, { Section, List, Strong, Info, ContactLink } from '../components/shared/LegalPage'
import { COMPANY } from '../lib/company'

// Cette page décrit ce que le site fait réellement : la mettre à jour dès qu'un service ou un traceur change
export default function PolitiqueConfidentialite() {
  return (
    <LegalPage title="Politique de confidentialité" subtitle="Dernière mise à jour : 23 décembre 2026">
      <Section title="1. Responsable du traitement">
        <p>
          <Info name="owner" />, <Info name="address" />, éditeur de {COMPANY.site}. Pour toute question sur vos
          données : <ContactLink />.
        </p>
      </Section>

      <Section title="2. Données utilisées, et pourquoi">
        <List>
          <li>
            <Strong>Commande</Strong> : nom, email, adresse, téléphone si vous le donnez, panneaux commandés (texte et
            dessin compris) et montant. Elles servent à fabriquer, livrer, vous tenir informé et répondre à vos demandes.
            Base légale : l’exécution du contrat.
          </li>
          <li>
            <Strong>Factures et pièces comptables</Strong>. Base légale : une obligation légale.
          </li>
          <li>
            <Strong>Paiement</Strong> : vos données de carte sont saisies chez Stripe. Nous ne les voyons pas et ne les
            enregistrons pas.
          </li>
          <li>
            <Strong>Rétractation</Strong> : nom, email, panneaux concernés, date et heure de votre déclaration, gardés avec
            la commande. Base légale : une obligation légale.
          </li>
          <li>
            <Strong>Demande d’avis</Strong> : un email après la livraison. Base légale : notre intérêt légitime à améliorer
            nos produits. Vous pouvez vous y opposer à tout moment par email.
          </li>
          <li>
            <Strong>Conseiller du studio</Strong> : les messages que vous lui écrivez, pour y répondre. Il s’agit d’une
            intelligence artificielle. Nous n’enregistrons pas la conversation ; évitez d’y écrire des informations
            personnelles. Base légale : notre intérêt légitime à vous aider dans votre choix.
          </li>
          <li>
            <Strong>Protection contre les abus</Strong> : une empreinte de votre adresse IP, pour limiter le nombre de
            demandes. L’adresse elle-même n’est pas enregistrée dans notre base. Base légale : notre intérêt légitime à
            protéger le site.
          </li>
        </List>
        <p>Vos données ne sont jamais vendues et ne servent pas à de la publicité.</p>
      </Section>

      <Section title="3. Qui y a accès">
        <p>Nous, et les prestataires suivants, chacun pour sa tâche :</p>
        <List>
          <li><Strong>Netlify</Strong> : hébergement du site (reçoit votre adresse IP) ;</li>
          <li><Strong>Supabase</Strong> : base de données des commandes et fonctions du serveur ;</li>
          <li><Strong>Stripe</Strong> : paiement et lutte contre la fraude ;</li>
          <li><Strong>Resend</Strong> : envoi des emails de commande ;</li>
          <li><Strong>Anthropic</Strong> : réponses du conseiller, si vous l’utilisez ;</li>
          <li>
            <Strong>Iconify</Strong> : recherche de motifs « En ligne », si vous l’utilisez (reçoit les mots recherchés et
            votre adresse IP) ;
          </li>
          <li><Strong>L’atelier de découpe</Strong> : le dessin de votre panneau, et vos nom et adresse s’il vous l’expédie directement ;</li>
          <li><Strong>Le transporteur</Strong> : nom, adresse, et coordonnées utiles à la livraison.</li>
        </List>
        <p>
          Certains de ces prestataires peuvent traiter des données hors de l’Union européenne, notamment aux États-Unis.
          Ces transferts doivent reposer sur une décision d’adéquation ou sur les clauses contractuelles types de la
          Commission européenne. Vous pouvez nous demander des précisions.
        </p>
      </Section>

      <Section title="4. Combien de temps">
        <List>
          <li><Strong>Commandes et pièces comptables</Strong> : 10 ans, durée imposée pour la comptabilité.</li>
          <li><Strong>Commandes jamais payées</Strong> : 30 jours.</li>
          <li><Strong>Empreintes anti-abus</Strong> : quelques jours.</li>
          <li><Strong>Échanges par email</Strong> : 3 ans après le dernier contact.</li>
        </List>
      </Section>

      <Section title="5. Cookies et mémoire du navigateur">
        <p>Le site n’utilise ni mesure d’audience, ni publicité. Il n’y a donc pas de bandeau à accepter.</p>
        <List>
          <li>
            <Strong>Mémoire de votre navigateur</Strong> : panier, design en cours, motifs favoris et designs sauvegardés, motifs en ligne
            déjà vus, commande en cours et coordonnées saisies (jusqu’au paiement ou à la fermeture de l’onglet). Ces données restent sur votre appareil ; vous pouvez les effacer dans les réglages
            du navigateur.
          </li>
          <li>
            <Strong>Cookies de Stripe</Strong> : seulement sur les pages de paiement et de confirmation, pour sécuriser le
            paiement et détecter la fraude.
          </li>
        </List>
      </Section>

      <Section title="6. Vos droits">
        <p>
          Vous pouvez demander l’accès à vos données, leur rectification, leur effacement, la limitation de leur
          utilisation ou leur portabilité, vous opposer aux utilisations fondées sur notre intérêt légitime, et donner des
          directives sur leur sort après votre décès. Écrivez à <ContactLink /> : nous répondons dans un délai d’un mois.
        </p>
        <p>
          Vous pouvez aussi adresser une réclamation à la CNIL (cnil.fr). Les données que la loi nous oblige à garder,
          comme les factures, ne peuvent pas être effacées avant la fin de leur durée.
        </p>
      </Section>
    </LegalPage>
  )
}
