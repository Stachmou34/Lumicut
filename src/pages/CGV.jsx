import { Link } from 'react-router-dom'
import LegalPage, { Section, List, Strong, Info, ContactLink } from '../components/shared/LegalPage'
import { COMPANY } from '../lib/company'
import { WITHDRAWAL_DAYS } from '../lib/withdrawal'
import { FREE_SHIPPING_FR } from '../lib/shippingCalc'

// Encadré imposé par l'annexe de l'article D211-2 du Code de la consommation : texte officiel, à ne pas reformuler.
// Le passage sur les contenus numériques fournis pendant plus de deux ans est omis (sans objet pour un panneau).
function LegalGuaranteeBox() {
  return (
    <div className="border border-slate-500 rounded-xl p-5 my-4 space-y-2 text-slate-300">
      <p>
        Le consommateur dispose d’un délai de deux ans à compter de la délivrance du bien pour obtenir la mise en œuvre
        de la garantie légale de conformité en cas d’apparition d’un défaut de conformité. Durant ce délai, le
        consommateur n’est tenu d’établir que l’existence du défaut de conformité et non la date d’apparition de celui-ci.
      </p>
      <p>
        La garantie légale de conformité emporte obligation pour le professionnel, le cas échéant, de fournir toutes les
        mises à jour nécessaires au maintien de la conformité du bien.
      </p>
      <p>
        La garantie légale de conformité donne au consommateur droit à la réparation ou au remplacement du bien dans un
        délai de trente jours suivant sa demande, sans frais et sans inconvénient majeur pour lui.
      </p>
      <p>
        Si le bien est réparé dans le cadre de la garantie légale de conformité, le consommateur bénéficie d’une
        extension de six mois de la garantie initiale.
      </p>
      <p>
        Si le consommateur demande la réparation du bien, mais que le vendeur impose le remplacement, la garantie légale
        de conformité est renouvelée pour une période de deux ans à compter de la date de remplacement du bien.
      </p>
      <p>
        Le consommateur peut obtenir une réduction du prix d’achat en conservant le bien ou mettre fin au contrat en se
        faisant rembourser intégralement contre restitution du bien, si :
      </p>
      <p>1° Le professionnel refuse de réparer ou de remplacer le bien ;</p>
      <p>2° La réparation ou le remplacement du bien intervient après un délai de trente jours ;</p>
      <p>
        3° La réparation ou le remplacement du bien occasionne un inconvénient majeur pour le consommateur, notamment
        lorsque le consommateur supporte définitivement les frais de reprise ou d’enlèvement du bien non conforme, ou
        s’il supporte les frais d’installation du bien réparé ou de remplacement ;
      </p>
      <p>
        4° La non-conformité du bien persiste en dépit de la tentative de mise en conformité du vendeur restée
        infructueuse.
      </p>
      <p>
        Le consommateur a également droit à une réduction du prix du bien ou à la résolution du contrat lorsque le défaut
        de conformité est si grave qu’il justifie que la réduction du prix ou la résolution du contrat soit immédiate. Le
        consommateur n’est alors pas tenu de demander la réparation ou le remplacement du bien au préalable.
      </p>
      <p>Le consommateur n’a pas droit à la résolution de la vente si le défaut de conformité est mineur.</p>
      <p>
        Toute période d’immobilisation du bien en vue de sa réparation ou de son remplacement suspend la garantie qui
        restait à courir jusqu’à la délivrance du bien remis en état.
      </p>
      <p>
        Les droits mentionnés ci-dessus résultent de l’application des articles L. 217-1 à L. 217-32 du code de la
        consommation.
      </p>
      <p>
        Le vendeur qui fait obstacle de mauvaise foi à la mise en œuvre de la garantie légale de conformité encourt une
        amende civile d’un montant maximal de 300 000 euros, qui peut être porté jusqu’à 10 % du chiffre d’affaires moyen
        annuel (article L. 241-5 du code de la consommation).
      </p>
      <p>
        Le consommateur bénéficie également de la garantie légale des vices cachés en application des articles 1641 à 1649
        du code civil, pendant une durée de deux ans à compter de la découverte du défaut. Cette garantie donne droit à
        une réduction de prix si le bien est conservé ou à un remboursement intégral contre restitution du bien.
      </p>
    </div>
  )
}

export default function CGV() {
  return (
    <LegalPage title="Conditions générales de vente" subtitle="En vigueur à compter du 23 décembre 2026">
      <Section title="1. Vendeur et objet">
        <p>
          Ces conditions s’appliquent à toute commande passée sur {COMPANY.site} par un consommateur (« le Client »)
          auprès de <Info name="owner" />, <Info name="legalForm" />, <Info name="address" />, SIRET <Info name="siret" />,
          vendant sous la marque {COMPANY.brand} (« le Vendeur »).
        </p>
        <p>Contact : <ContactLink />, téléphone <Info name="phone" />.</p>
      </Section>

      <Section title="2. Produits">
        <p>
          Le Vendeur propose des panneaux décoratifs rétroéclairés découpés au laser. Le motif, le format, la matière,
          l’éclairage et les options sont choisis par le Client dans le studio, puis rappelés avant le paiement. Chaque
          panneau est fabriqué à la commande.
        </p>
        <p>
          Le ruban LED est livré dans le colis, non posé : le Client le colle au dos du panneau en suivant
          le <Link to="/pose" className="text-amber-400 hover:text-amber-300">guide de pose</Link>.
        </p>
        <p>
          Les images du studio sont des simulations. Les dimensions peuvent varier de ± 2 mm, et la teinte de la matière
          ou de la lumière peut différer légèrement de l’écran. Ces tolérances ne limitent pas les garanties légales.
        </p>
      </Section>

      <Section title="3. Prix et frais de livraison">
        <p>Les prix sont en euros, toutes taxes comprises. Le prix applicable est celui affiché au moment de la commande.</p>
        <p>
          Les frais de livraison dépendent du pays et du format ; ils sont affichés avant le paiement. La livraison est
          offerte en France dès {FREE_SHIPPING_FR} € d’achat. Hors de l’Union européenne, les droits de douane et taxes
          d’importation éventuels sont à la charge du Client.
        </p>
      </Section>

      <Section title="4. Commande et paiement">
        <p>
          Le Client compose son panneau, vérifie son panier, indique son adresse, contrôle le récapitulatif, accepte ces
          conditions, puis paie. Il peut corriger sa commande à chaque étape avant le paiement.
        </p>
        <p>
          Le paiement est encaissé en ligne par Stripe au moment de la commande. Le contrat est conclu quand le paiement
          est accepté ; un email de confirmation est alors envoyé. Si le paiement échoue, la commande n’est pas prise en
          compte.
        </p>
      </Section>

      <Section title="5. Fabrication et livraison">
        <p>
          La livraison est estimée à 7 jours ouvrables après la confirmation : 3 à 5 jours de fabrication, puis 2 à 3
          jours de transport en France. Elle a lieu au plus tard 30 jours après la commande.
        </p>
        <p>
          En cas de retard, le Client peut demander la livraison dans un délai supplémentaire raisonnable, puis, si elle
          n’a toujours pas lieu, annuler la commande et être remboursé dans les 14 jours.
        </p>
        <p>
          Le Vendeur est responsable du panneau jusqu’à sa remise au Client. Si le colis est abîmé, il est conseillé de le
          signaler au transporteur et de nous écrire rapidement, avec des photos : cela accélère le remplacement, sans
          conditionner les droits du Client.
        </p>
      </Section>

      <Section title="6. Droit de rétractation">
        <p>
          <Strong>Panneaux non personnalisés.</Strong> Pour un motif du catalogue, dans un format S, M, L ou XL, sans texte
          ni gravure, le Client dispose de {WITHDRAWAL_DAYS} jours après la réception pour changer d’avis, sans donner de
          raison. Le choix de la matière, de l’éclairage ou du style de découpe n’enlève pas ce droit.
        </p>
        <p>
          <Strong>Panneaux personnalisés.</Strong> Le droit de rétractation ne s’applique pas aux biens confectionnés selon
          les spécifications du consommateur ou nettement personnalisés (article L221-28, 3° du Code de la consommation).
          C’est le cas d’un panneau :
        </p>
        <List>
          <li>au format sur mesure ;</li>
          <li>avec un texte ou une gravure ;</li>
          <li>dont le motif a été importé, choisi dans la recherche en ligne ou créé avec les réglages du Client.</li>
        </List>
        <p>Le récapitulatif de commande indique, pour chaque panneau, si la rétractation est possible.</p>
        <p>
          <Strong>Comment faire.</Strong> Il suffit d’une déclaration claire avant la fin du délai, par exemple avec
          la page <Link to="/retractation" className="text-amber-400 hover:text-amber-300">Renoncer au contrat ici</Link>,
          accessible en bas de chaque page du site, ou par email à <ContactLink />. Le Vendeur en accuse réception par
          email, sans délai.
        </p>
        <p>
          Le Client renvoie le panneau complet dans les 14 jours suivant sa déclaration, bien protégé, à l’adresse
          indiquée par le Vendeur. <Strong>Les frais de renvoi sont à sa charge.</Strong> Il n’est responsable que de la
          dépréciation due à des manipulations autres que celles nécessaires pour vérifier le panneau et son
          fonctionnement.
        </p>
        <p>
          Le Vendeur rembourse le prix et la livraison standard dans les 14 jours suivant la déclaration, par le même moyen
          de paiement. Il peut attendre d’avoir reçu le panneau ou une preuve de son expédition.
        </p>
      </Section>

      <Section title="7. Garanties légales">
        <p>
          Tous les panneaux, personnalisés ou non, bénéficient des garanties légales, dues par le Vendeur identifié à
          l’article 1. Pour les faire jouer : <ContactLink />, avec le numéro de commande et, si possible, des photos.
          Le renvoi d’un panneau non conforme est à la charge du Vendeur.
        </p>
        <LegalGuaranteeBox />
      </Section>

      <Section title="8. Contenus fournis par le Client">
        <p>
          Le Client garantit qu’il a le droit d’utiliser les textes et les dessins qu’il importe. Le Vendeur peut refuser
          et rembourser une commande dont le contenu serait illicite.
        </p>
      </Section>

      <Section title="9. Recyclage">
        <p>
          Le ruban LED et son alimentation sont des équipements électriques : ils ne se jettent pas avec les ordures
          ménagères et se déposent dans un point de collecte. Identifiant unique REP du Vendeur : <Info name="repId" />.
        </p>
      </Section>

      <Section title="10. Réclamations et médiation">
        <p>
          Toute réclamation peut être adressée à <ContactLink />. Si la réponse ne convient pas au Client, il peut saisir
          gratuitement le médiateur de la consommation dont dépend le Vendeur, dans l’année qui suit sa réclamation écrite :
        </p>
        <p><Info name="mediatorName" />, <Info name="mediatorAddress" />, <Info name="mediatorSite" />.</p>
      </Section>

      <Section title="11. Droit applicable">
        <p>
          Ces conditions sont soumises au droit français. Le Client qui réside dans un autre pays garde la protection des
          règles impératives de ce pays. En cas de litige, il peut saisir le tribunal de son domicile.
        </p>
      </Section>

      <Section title="12. Données personnelles">
        <p>
          Voir la <Link to="/politique-confidentialite" className="text-amber-400 hover:text-amber-300">politique de confidentialité</Link>.
        </p>
      </Section>
    </LegalPage>
  )
}
