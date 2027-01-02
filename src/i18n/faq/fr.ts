// FAQ — French items. First-pass translation; review by a fluent speaker before authoritative.
import type { FaqItem } from '../faq';

export const items: FaqItem[] = [
  {
    id: "faq-project",
    q: "En savoir plus sur le projet",
    a: `<p>
          Almstins existe parce que les portefeuilles crypto sont véritablement difficiles à comprendre. Les pièces se déplacent entre les wallets et les exchanges, sont échangées, mises en staking, offertes ou perdues — et la plupart des gens n'ont pas un seul endroit qui présente le tableau complet clairement.
        </p>

        <p>
          L'objectif est simple : ouvrir votre portefeuille et savoir exactement ce que vous possédez, d'où cela vient, combien de temps vous le détenez, et ce que cela vaut. Ces informations sont affichées sur trois pages :
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Vault</strong> : valeurs de marché en temps réel pour tous vos wallets et comptes d'exchange connectés. Chaque pièce affiche son ticker, sa quantité, sa valeur actuelle en dollars, son profit/perte et le nombre de jours depuis son entrée dans votre écosystème. Le Vault affiche également les positions DeFi Aave (santé du prêt, répartition du collatéral).</li>
          <li><strong>Bookkeeping</strong> : votre historique complet des transactions en un seul endroit, avec ce que vous avez payé pour chaque pièce (cost basis), la date à laquelle vous l'avez obtenue et le suivi des lots FIFO. Vos registres, organisés pour vous et votre professionnel fiscal.</li>
          <li><strong>Research</strong> : un outil d'investigation dédié pour trouver d'où viennent les pièces, où elles sont allées, et résoudre toute lacune dans votre historique. Le moteur de rapprochement des transferts lie automatiquement les retraits aux dépôts entre les sources, et tout ce qu'il ne peut pas résoudre automatiquement apparaît dans le panneau Needs Attention pour que vous puissiez l'examiner.</li>
        </ul>

        <p>
          Vous pouvez supprimer n'importe quel tin dont vous n'avez plus besoin à tout moment. Vos données de transactions brutes ne sont jamais modifiées — tout est stocké tel qu'importé.
        </p>`,
  },
  {
    id: "faq-getting-started",
    q: "Je viens de m'inscrire. Par où commencer ?",
    a: `<p>
          Tant que votre compte ne contient rien, le coffre s'ouvre sur un court message de bienvenue. Il montre les deux façons de commencer : collez l'adresse publique d'un wallet que vous détenez vous-même dans le champ Ajouter un actif, et Almstins trouve sur quelle chaîne il se trouve ; ou importez le fichier CSV que votre exchange vous permet de télécharger, depuis Coinbase, Kraken ou l'un des autres exchanges listés sur la page.
        </p>

        <p>
          Le message propose aussi une visite de la page en quatre étapes : le champ Ajouter un actif, la zone où déposer un CSV, les cartes des exchanges et la tuile Portefeuille. La visite se termine avec le curseur dans le champ de l'adresse. Quel que soit votre choix, le message reste fermé dans ce navigateur, et seul votre navigateur garde ce choix. Il ne s'affiche plus du tout dès que vous avez ajouté votre premier wallet ou votre premier CSV.
        </p>

        <p>
          Vous pouvez aussi appuyer sur le bouton de la caméra à côté du champ de l'adresse et pointer la caméra vers le code QR affiché sous Recevoir dans votre wallet, ou importer une image de ce code. L'adresse est placée dans le champ et rien n'est enregistré tant que vous n'appuyez pas sur Ajouter un wallet : comparez-la d'abord avec votre wallet. Le code est lu sur votre appareil, et aucune image n'est enregistrée ni envoyée. Ne scannez jamais une phrase de récupération ou une clé privée : Almstins n'en a jamais besoin. Si un code y ressemble, il n'est pas mis dans le champ et un message vous le dit.
        </p>

        <p>
          Quand vous ajoutez un wallet, la page se recharge, indique quel wallet a été ajouté et défile jusqu'à lui. Tant que vous ne le renommez pas, un wallet porte les cinq derniers caractères de son adresse.
        </p>`,
  },
  {
    id: "faq-exchanges",
    q: "Qu'en est-il des exchanges",
    a: `<p>
          Vous pouvez ajouter des exchanges. Les wallets en self-custody récupèrent les données depuis des APIs,
          les exchanges utilisent des fichiers CSV. Vous pouvez simplement téléverser le fichier dans
          le projet. Il n'existe pas de format standard dans l'industrie pour les fichiers CSV, donc un
          fichier peut avoir un tableau à cinq colonnes commençant par les frais de gas, tandis qu'un
          autre peut avoir dix colonnes commençant par un identifiant utilisateur unique que
          personne ne comprend à part les personnes qui travaillent avec des bases de données. Ainsi, chaque
          exchange possède un import unique. Ces tins afficheront les tokens de
          votre compte et enverront vos transactions à la page de bookkeeping pour
          leur stockage.
        </p>`,
  },
  {
    id: "faq-transactions",
    q: "Qu'en est-il des transactions",
    a: `<p>
          Chaque pièce a une histoire de vie. Elle a été achetée, échangée, mise en staking, offerte ou envoyée depuis quelque part — et finalement elle a été vendue, déplacée ou se trouve encore dans un wallet. Almstins suit tout ce parcours.
        </p>

        <p>
          Les transactions sont importées depuis vos exchanges via des téléversements CSV et depuis les wallets en self-custody via l'API blockchain. Une fois importées, chaque transaction est stockée exactement telle que reçue et n'est jamais modifiée. Les notes et étiquettes de cession que vous ajoutez sont stockées séparément, à côté des données brutes.
        </p>

        <p>
          La page Bookkeeping regroupe les transactions par pièce et calcule le cost basis en utilisant FIFO (first-in, first-out). Lorsque vous vendez ou échangez une pièce, le lot le plus ancien est consommé en premier. Chaque lot conserve la date à laquelle vous l'avez obtenu et ce que vous avez payé, pour que vous et votre professionnel fiscal puissiez voir combien de temps vous avez détenu chaque pièce.
        </p>

        <p>
          La page Research gère la question plus difficile : qu'en est-il des transactions qui n'ont pas de contrepartie évidente ? Lorsque vous retirez de Coinbase et déposez sur Kraken, chaque plateforme n'enregistre que sa moitié. Le moteur de rapprochement des transferts trouve automatiquement ces paires dans toutes vos sources. Tout ce qu'il ne peut pas rapprocher avec confiance apparaît dans le panneau Needs Attention, où vous pouvez l'examiner, le confirmer ou l'annoter vous-même.
        </p>`,
  },
  {
    id: "faq-bookkeeping",
    q: "Page Bookkeeping",
    a: `<p>
          La page Bookkeeping est l'endroit où tout se rassemble. Chaque transaction importée depuis chaque exchange et wallet apparaît dans un historique unifié — trié, consultable et organisé par actif.
        </p>

        <p>
          Pour chaque pièce que vous détenez, la page affiche votre historique complet de lots : quand vous l'avez acquis, ce que vous avez payé (cost basis), et si une partie a été cédée. Les ventes sont rapprochées des achats selon la méthode FIFO (first-in, first-out), en regroupant les lots de chaque pièce de tous vos wallets et comptes. Pour les ventes à compter du 1er janvier 2025, les règles américaines appliquent FIFO au sein de chaque wallet ou compte, ce qu'Almstins ne calcule pas encore ; vérifiez donc les chiffres de 2025 et des années suivantes avec votre professionnel fiscal. Chaque lot conserve ses propres dates, pour que vous et votre professionnel fiscal puissiez voir combien de temps vous l'avez détenu.
        </p>

        <p>
          Avec tous les forfaits, vous pouvez télécharger vos transactions dans un fichier CSV. Avec le forfait Free, le bouton <strong>Télécharger mes transactions (CSV)</strong> de la page Wallets ou Bookkeeping vous donne un CSV simple de vos transactions. Avec tout forfait payant, le bouton <strong>Télécharger l'historique par portefeuille</strong> des mêmes pages vous donne votre historique, classé par portefeuille : un ZIP avec un CSV par portefeuille et par compte d'exchange, un CSV combiné et un index de vos portefeuilles. Vous pouvez également ajouter des notes à des transactions individuelles, ce qui est utile pour annoter des dons, des cadeaux, des pièces perdues, ou tout ce dont votre comptable aura besoin de contexte.
        </p>

        <p>
          En bas de la page, la <strong>vue Reconciliation</strong> compare les soldes calculés par le pipeline avec ce que vos wallets et exchanges en direct affichent réellement — afin que vous puissiez repérer les données manquantes avant qu'elles ne deviennent un problème à la période fiscale.
        </p>

        <p>
          En haut de la page, une barre montre jusqu'où Almstins a lu vos portefeuilles. Elle n'atteint 100 % que lorsque chaque portefeuille est lu jusqu'à aujourd'hui ; un portefeuille synchronisé pour la dernière fois il y a six mois apparaît avec six mois de retard, avec un bouton Synchroniser à côté. Ce que vous seul pouvez trancher, dans Nécessite attention, est compté à côté de la barre et ne la fait jamais baisser. Les <strong>Détails</strong> de chaque portefeuille, sur la page Adresses, indiquent jusqu'à quelle date il a été lu. Une fois un portefeuille Bitcoin, Litecoin, Tron ou XPR lu jusqu'à aujourd'hui, ses Détails vérifient aussi que l'historique correspond au solde sur la chaîne, ou indiquent ce qui reste non expliqué. Sur Tron, les frais de réseau brûlés par chaque envoi sont lus comme un enregistrement à part : le TRX d'un portefeuille Tron correspond donc aussi, sauf s'il a reçu du TRX d'un contrat intelligent ou réclamé des récompenses de staking, qui ne sont pas encore lus. Les transferts de TRX valant moins d'un centime sont traités comme de la poussière et restent hors de Nécessite attention. Juste sous la barre, un petit bloc par mois montre où vous avez des enregistrements : les mois remplis en ont, un mois ambre est un mois vide au milieu de votre historique, et les mois avant votre premier enregistrement ou encore à venir restent neutres. Survolez un mois pour voir combien d'enregistrements il contient. Une année qui se termine avant votre premier enregistrement n'est pas comptée comme un manque. La page s'ouvre sur l'année dernière si vous y avez des enregistrements, et sur l'année en cours sinon.
        </p>`,
  },
  {
    id: "faq-share-file",
    q: "Comment envoyer un fichier à quelqu'un depuis Almstins ?",
    a: `<p>
          Avec n'importe quel forfait payant, ouvrez la page <a href="/dashboard/shares">Shared files</a>, choisissez un fichier et cliquez sur <strong>Create link</strong>. Elle accepte les fichiers CSV, PDF, JSON, texte brut et Markdown jusqu'à 5 Mo. Nous n'affichons le lien qu'une seule fois : copiez-le tout de suite. Si vous saisissez une adresse e-mail, nous l'y envoyons aussi.
        </p>

        <p>
          L'autre personne n'a pas besoin de compte. Toute personne disposant du lien peut télécharger le fichier : ne l'envoyez qu'à quelqu'un à qui vous le confieriez. Le lien cesse de fonctionner après 7 jours ou 3 téléchargements, selon la première échéance, et vous pouvez avoir jusqu'à 20 liens actifs à la fois.
        </p>

        <p>
          <strong>Turn off</strong> désactive un lien avant la fin et supprime notre copie du fichier. Si le lien cesse de fonctionner de lui-même, notre copie reste dans votre compte : désactivez-le dès que l'autre personne a le fichier.
        </p>`,
  },
  {
    id: "faq-privacy",
    q: "Est-ce privé",
    a: `<p>
          En grande partie, oui. Ce que vous enregistrez dans Almstins reste
          dans votre compte et n'est pas montré aux autres utilisateurs, sauf ce
          que vous choisissez de partager, comme une adresse de wallet que vous
          prouvez avec Verify ou une créance dont vous donnez l'identifiant. Les
          données de la blockchain elles-mêmes sont publiques : n'importe qui
          peut consulter l'historique d'une adresse.
        </p>

        <p>
          Nous mesurons l'utilisation du site avec Google Analytics, et nous
          comptons les vérifications de sécurité à l'aide de hachages à sens
          unique plutôt que des adresses et des adresses IP elles-mêmes. La
          Politique de Confidentialité, accessible en bas de page, indique
          exactement ce que nous collectons, qui le reçoit et comment le
          supprimer.
        </p>`,
  },
  {
    id: "faq-support",
    q: "Que prend en charge le projet actuellement ?",
    a: `<p><strong>Wallets en self-custody (données blockchain en direct)</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Chaînes EVM : Ethereum, Polygon, Avalanche et autres</li>
          <li>Arbitrum : soldes uniquement, sans historique des transactions ni cost basis</li>
          <li>Sui (SUI) — soldes de wallet natifs et synchronisation des transactions</li>
          <li>Solana (SOL) — soldes de wallet natifs</li>
          <li>Bitcoin (BTC) et Litecoin (LTC) — suivi d'adresses</li>
          <li>XPR Network (XPR) — soldes du compte (la monnaie et chaque jeton) et historique des transferts ; un compte s'ajoute par son nom</li>
          <li>Tron (TRX) : soldes de TRX (TRX en staking compris), de l'USDT de Tether et de tout autre jeton TRC-20, et historique de leurs transferts. Seul le contrat de Tether compte comme USDT ; tout autre jeton est listé avec son nom et son contrat, sans prix, si bien qu'un faux USDT n'est jamais compté comme USDT. Les transferts de valeur nulle sont gardés dans l'historique pour que les alertes d'empoisonnement d'adresse les voient. Les frais de réseau brûlés par chaque transaction envoyée par le portefeuille sont lus comme un enregistrement à part. Les jetons TRC-10, le TRX envoyé au portefeuille par un contrat intelligent et les récompenses de staking réclamées ne sont pas encore lus</li>
          <li>Soldes de pièces, ancienneté des avoirs, ticker, quantité, valeur actuelle, profit/perte</li>
          <li>Positions DeFi Aave — santé du prêt, répartition du collatéral, suivi de la dette</li>
        </ul>

        <p><strong>Imports CSV d'exchanges</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Coinbase</li>
          <li>Crypto.com</li>
          <li>Gemini (lignes Buy, Debit et Credit incluant staking, airdrops et récompenses d'apprentissage)</li>
          <li>Kraken (export Ledgers)</li>
          <li>Exodus</li>
          <li>Cash App</li>
          <li>Robinhood</li>
          <li>Venmo</li>
        </ul>

        <p><strong>Bookkeeping</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Historique complet des transactions de toutes les sources en une seule vue</li>
          <li>Historique d'achat de chaque pièce : date d'obtention et prix payé (cost basis)</li>
          <li>PDF de récapitulatif annuel avec le forfait Unlimited, pour vos registres et votre professionnel fiscal</li>
          <li>Vue Reconciliation — compare les soldes calculés avec les données de wallet en direct</li>
          <li>Liste de transactions téléchargeable en CSV simple (tous les forfaits)</li>
          <li>Historique téléchargeable, classé par portefeuille (forfaits payants)</li>
        </ul>

        <p><strong>Page Research</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Moteur de rapprochement des transferts — lie automatiquement les retraits aux dépôts entre les sources en utilisant le hash de transaction, l'adresse, le montant et les signaux temporels</li>
          <li>Panneau Needs Attention — présente les transactions non résolues et les rapprochements suggérés</li>
          <li>Recherche en texte intégral dans toutes les transactions par hash, symbole, plage de dates ou mot-clé</li>
          <li>Puces de symboles pour un audit par actif en un clic</li>
          <li>Annotations de cession — étiquetez n'importe quelle transaction comme vente, échange, cadeau, don ou perte directement depuis la page Research</li>
          <li>Étiquettes d'adresses — adresses de wallet connues étiquetées automatiquement ; étiquettes personnalisées stockables par hash de transaction ou ID</li>
          <li>Tin des résolues — rapprochements confirmés archivés en bas du panneau</li>
        </ul>`,
  },
  {
    id: "faq-now",
    q: "Sur quoi travaillez-vous en ce moment ?",
    a: `<p>Le tracker de portefeuille principal, le moteur de bookkeeping et la page Research sont en ligne. Voici ce qui est activement développé ou planifié ensuite :</p>

        <ol style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>Plus d'importateurs d'exchanges.</strong> Les huit exchanges actuellement pris en charge couvrent la majorité des utilisateurs américains, mais il y en a d'autres à ajouter. Bybit, OKX et Kraken Pro sont sur la liste. Si votre exchange n'est pas pris en charge, utilisez l'option Flag for Support et il sera priorisé.
          </li>
          <li>
            <strong>Remplissage des prix historiques pour les transactions plus anciennes.</strong> L'API gratuite de CoinGecko ne remonte que 365 jours en arrière. Une clé API payante débloque l'historique complet pour les transactions de 2021 et antérieures. Cela sera ajouté comme une mise à niveau optionnelle pour les utilisateurs avec des données historiques profondes.
          </li>
          <li>
            <strong>Page Research — annotation en lot.</strong> Actuellement vous annotez une transaction à la fois. Le plan est de permettre la sélection de plusieurs transactions et d'appliquer un type de cession ou une note à toutes en une seule étape.
          </li>
          <li>
            <strong>Récapitulatif annuel.</strong> Le pipeline classe chaque transaction en utilisant le rapprochement de lots FIFO et organise vos plus-values, moins-values et revenus par année. Avec le forfait Unlimited, vous pouvez télécharger un PDF de récapitulatif annuel signé pour vos registres et votre professionnel fiscal. Ce n'est pas un formulaire fiscal, et Almstins ne prépare ni ne dépose de déclarations.
          </li>
          <li>
            <strong>Prise en charge de chaînes supplémentaires.</strong> Les wallets Solana et Sui sont maintenant en ligne. Cardano est le suivant sur la liste. La synchronisation de l'historique des transactions Solana (au-delà du solde) est en cours.
          </li>
          <li>
            <strong>Page Events.</strong> Une vue calendrier des événements importants du portefeuille — grands dépôts, cessions, jalons de récompenses de staking. Actuellement désactivée dans la navigation ; bientôt disponible.
          </li>
        </ol>`,
  },
  {
    id: "faq-tax",
    q: "Ce logiciel sert-il à déposer des déclarations ?",
    a: `<p>
          Almstins n'est pas un service de préparation fiscale et ne dépose pas de déclarations en votre nom. Ce qu'il fait, c'est organiser les données sous-jacentes dont votre comptable ou votre logiciel fiscal a besoin — et pour la crypto, ces données sont véritablement difficiles à assembler seul.
        </p>

        <p>
          Le pipeline classe chaque transaction dans tous vos exchanges et wallets connectés, exécute le rapprochement de lots FIFO (en regroupant les lots de tous vos wallets et comptes) pour calculer le cost basis, et signale tout ce qui nécessite votre attention (prix manquants, transferts non rapprochés, actifs empruntés). Avec le forfait Unlimited, vous pouvez télécharger un <strong>PDF de récapitulatif annuel</strong> signé, un registre organisé pour vous et votre professionnel fiscal. Ce n'est pas un formulaire fiscal ; votre professionnel fiscal décide de ce qui figure dans votre déclaration.
        </p>

        <p>
          Plus vos données importées sont complètes, plus la sortie est précise. Chaque CSV que vous téléversez et chaque wallet que vous connectez améliore le tableau. Le pipeline devient plus intelligent au fil du temps à mesure que vous résolvez les éléments signalés.
        </p>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>⚠️ Il ne s'agit pas d'un conseil fiscal.</strong> Vérifiez toujours le résultat avec un professionnel fiscal qualifié avant de déposer. Le traitement fiscal de la crypto varie selon la juridiction et les circonstances individuelles.
        </p>`,
  },
  {
    id: "faq-wallet-vs-bookkeeping",
    q: "Pourquoi \"Still in Wallet\" est-il différent de mon solde dans le Vault ?",
    a: `<p>
          Ces deux chiffres mesurent les mêmes actifs de manières complètement différentes — et les deux sont corrects. Voici la différence :
        </p>

        <p>
          <strong>Vault — Valeur de marché</strong><br />
          Le Vault récupère les données en direct directement depuis la blockchain en ce moment. La valeur en dollars affichée correspond à ce que valent vos pièces <em>aujourd'hui</em> aux prix actuels du marché. Si vous avez acheté Bitcoin en 2018 pour $6 000 et qu'il vaut maintenant $90 000, le Vault affiche $90 000.
        </p>

        <p>
          <strong>Bookkeeping — Cost Basis</strong><br />
          "Still in Wallet" sur la page Bookkeeping affiche ce que vous avez <em>payé à l'origine</em> pour les pièces que vous n'avez pas encore vendues — votre cost basis. En utilisant le même exemple, il afficherait $6 000 pour ce Bitcoin. Ce chiffre est important pour les impôts : lorsque vous vendez enfin, votre gain imposable est la différence entre ce pour quoi vous le vendez et ce que vous avez payé (le cost basis).
        </p>

        <p>
          <strong>En bref :</strong> Vault = valeur de marché actuelle de votre portefeuille. Bookkeeping = ce que vous avez payé pour le construire. L'écart entre les deux est votre profit (ou perte) non réalisé(e).
        </p>`,
  },
  {
    id: "faq-erc20-zero",
    q: "Une transaction affiche $0 sur le block explorer — mais mon tracker affiche $1 000 ?",
    a: `<p>
          Vous ne devenez pas fou, et le tracker non plus. C'est l'un des points de confusion les plus
          courants dans le bookkeeping crypto, et cela vient de la façon dont
          les block explorers affichent les transferts de tokens.
        </p>

        <p>
          <strong>Pourquoi Polyscan (ou Etherscan) affiche-t-il $0 ?</strong><br />
          Chaque transaction sur une blockchain possède un champ "Value" — mais ce champ ne suit que
          la <em>pièce native</em> (MATIC, ETH, etc.). Lorsque vous envoyez un token comme
          USDC ou USDT, la valeur de la pièce native est littéralement zéro car vous ne déplacez pas
          MATIC ou ETH. Le transfert réel du token est enregistré séparément dans les logs
          de la transaction. Pour le voir, cliquez sur l'onglet <strong>"ERC-20 Token Txns"</strong> sur la
          page de la transaction — c'est là que vos 1 000 USDC apparaîtront.
        </p>

        <p>
          <strong>Donc le tracker a raison ?</strong><br />
          Oui. Le tracker lit directement les logs de transfert de tokens, il enregistre donc correctement
          la quantité de USDC et sa valeur en dollars au moment du transfert. Les $1 000 que
          vous voyez sont réels — le block explorer vous montre simplement le mauvais champ.
        </p>

        <p>
          <strong>Comment le retirer de "Needs Attention" ?</strong><br />
          Cliquez sur <strong>Details →</strong> sur l'élément. Vous verrez un
          bouton rapide <strong>💵 Stablecoin · $1.00</strong> — appuyez dessus et cliquez sur Save.
          Puisque vous avez payé $1,00 par USDC et reçu $1,00 par USDC, le gain
          est effectivement $0. L'élément disparaît de la liste et rien ne change dans
          votre Year Summary.
        </p>

        <p>
          <strong>Que faire si le wallet de destination est signalé comme arnaque ?</strong><br />
          C'est un problème distinct — cela signifie que votre USDC a peut-être été envoyé à un escroc
          (une astuce courante appelée "address poisoning"). Le transfert a quand même eu lieu et
          le tracker est toujours correct. Malheureusement, les tokens ont probablement disparu. À des
          fins fiscales, fixez le cost basis à $1,00 comme ci-dessus — la perte des fonds
          peut être déductible comme perte par vol selon votre juridiction, alors notez-le
          et parlez-en à votre comptable.
        </p>`,
  },
  {
    id: "faq-borrowed-money",
    q: "J'ai emprunté de l'argent via Aave — comment cela fonctionne-t-il dans le bookkeeping ?",
    a: `<p>
          Excellente question, et elle déroute les gens tout le temps. La réponse courte :
          <strong>l'argent emprunté n'est pas un revenu</strong>, et le tracker le sait déjà.
        </p>

        <p>
          <strong>Lorsque vous empruntez à Aave :</strong><br />
          Vous déposez du collatéral (disons, ETH) et le protocole vous prête USDC contre celui-ci.
          Ce USDC arrive dans votre wallet comme un transfert entrant — mais c'est un
          <em>prêt</em>, pas un achat ou un cadeau. Le tracker classe cela comme une
          <strong>augmentation de passif</strong> et l'ignore entièrement lors de la construction de votre
          cost basis. Il n'apparaîtra jamais comme un lot d'achat dans "Still in Wallet" car
          vous ne l'avez pas acheté — vous devez le rembourser.
        </p>

        <p>
          <strong>Où apparaît-il ?</strong><br />
          Sur la page Bookkeeping, faites défiler vers le bas jusqu'à la section <strong>🔷 DeFi Positions</strong>.
          Votre collatéral (le ETH ou USDC que vous avez déposé) apparaît en couleur teal marqué
          <em>AAVE</em>. Votre prêt en cours apparaît en rouge marqué <em>DEBT</em>. Ceux-ci
          sont séparés de vos avoirs réguliers de wallet intentionnellement — ils suivent
          des règles comptables différentes.
        </p>

        <p>
          <strong>Lorsque vous remboursez le prêt :</strong><br />
          Le USDC que vous renvoyez à Aave est également géré automatiquement — il est classé
          comme un <strong>remboursement de passif</strong>. Le tracker consomme le lot de coût de
          ce USDC (vous restituez quelque chose que vous avez emprunté) mais n'enregistre aucun gain
          ou perte imposable, car rembourser un prêt n'est pas une vente.
        </p>

        <p>
          <strong>Qu'en est-il des intérêts que je paie ?</strong><br />
          Aave facture des intérêts en augmentant lentement le montant que vous devez — le solde de votre token de dette
          augmente au fil du temps. Le tracker suit cela, et les intérêts cumulés apparaissent
          dans votre tin DeFi Positions. Que les intérêts Aave soient déductibles fiscalement dépend de
          la façon dont vous avez utilisé le prêt (investissement vs. usage personnel) et de votre droit fiscal local — parlez-en
          à votre comptable.
        </p>

        <p>
          <strong>Que se passe-t-il si je suis liquidé ?</strong><br />
          Si la valeur de votre collatéral chute trop et qu'Aave liquide votre position, une
          partie de votre collatéral est saisie pour rembourser une partie de la dette. Almstins
          ajoute chaque liquidation à vos registres, avec le collatéral saisi et sa valeur à ce
          moment-là, pour vous et votre professionnel fiscal. La vérification a lieu une fois par
          jour et, si l'interrupteur d'e-mail de liquidation sous la boîte Aave est activé, vous
          recevez le jour même un e-mail indiquant la chaîne, le collatéral saisi, sa valeur, la
          dette remboursée et la pénalité. L'e-mail est envoyé à votre adresse d'alerte si vous en
          avez défini une, sinon à l'adresse avec laquelle vous vous connectez. Sous la liquidation
          dans le Vault, vous voyez quand l'e-mail a été envoyé et à quelle adresse, et s'il n'a
          pas pu être envoyé, nous réessayons le jour suivant.
        </p>`,
  },
  {
    id: "faq-messages",
    q: "Où puis-je voir les e-mails qu'Almstins m'a envoyés ?",
    a: `<p>
          Sous <strong>Messages</strong>, la pastille en bas à droite de chaque page connectée, à
          côté de l'Aide. Elle garde une copie de chaque e-mail qu'Almstins vous envoie de sa
          propre initiative : alertes de prix, avertissements de health factor Aave, avis de
          liquidation et les autres avis de votre compte. Chacun montre l'objet,
          l'adresse à laquelle il est parti et l'heure dans votre propre fuseau horaire, et
          s'ouvre dans sa propre fenêtre avec le texte tel qu'il a été envoyé. Un cercle rouge sur
          la pastille compte les messages que vous n'avez pas encore ouverts.
        </p>

        <p>
          « Envoyé » signifie que le serveur de messagerie a accepté l'e-mail d'Almstins. Cela ne
          veut pas dire qu'il a atteint votre boîte de réception : un fournisseur peut encore le
          rejeter ou le classer comme indésirable, et c'est pour cela que la copie est ici. Si un
          e-mail n'a pas pu être envoyé du tout, le message le dit et il est affiché ici à la
          place, pour que vous gardiez ce qu'il disait. Les liens de connexion et les codes de
          vérification ne sont jamais conservés.
        </p>`,
  },
  {
    id: "faq-reconciliation",
    q: "Qu'est-ce que la vue Reconciliation ?",
    a: `<p>
          La vue Reconciliation est un outil d'audit intégré situé en bas de votre
          page Bookkeeping. Elle compare deux vues indépendantes de votre portefeuille côte à côte :
        </p>

        <ul>
          <li><strong>Ce que le tin pense que vous avez</strong> — les pièces restant dans vos lots FIFO "Still in Wallet", calculées à partir de chaque transaction que vous avez importée.</li>
          <li><strong>Ce que vos wallets et exchanges affichent réellement</strong> — les soldes en direct récupérés directement depuis vos wallets connectés et les téléversements CSV d'exchanges.</li>
        </ul>

        <p>
          Pour chaque pièce, elle affiche la différence en quantité et en valeur estimée en dollars,
          et signale la gravité par une couleur :
        </p>

        <ul>
          <li>✅ <strong>Balanced</strong> — dans 1%. Vous êtes en ordre.</li>
          <li>⚠️ <strong>Over</strong> — votre solde en direct est supérieur à ce que le tin attend. Cela signifie généralement qu'il y a un flux entrant que le tracker ne connaît pas encore.</li>
          <li>🔴 <strong>Under</strong> — votre solde en direct est inférieur à ce qui est attendu. Cela signifie généralement qu'un CSV n'a pas été téléversé, ou que des pièces ont été déplacées vers un endroit non encore connecté.</li>
          <li>🔴 <strong>Missing</strong> — le tin affiche des pièces que vous devriez avoir, mais le wallet affiche zéro. Cela vaut la peine d'être investigué.</li>
          <li>⬜ <strong>Untracked</strong> — des pièces apparaissant dans votre wallet qui n'ont aucun historique de transaction dans le système.</li>
        </ul>

        <p>
          <strong>Que faire si je ne peux pas expliquer une divergence ?</strong><br />
          Cliquez sur n'importe quelle ligne pour la développer. Vous verrez la dernière date de transaction connue, une répartition
          des wallets et exchanges contribuant au solde en direct, et deux options :
        </p>

        <ul>
          <li><strong>Add a note</strong> — notez ce que vous pensez s'être passé afin de vous en souvenir plus tard.</li>
          <li><strong>Flag for support</strong> — cochez cette case et Donnie sera notifié directement. Il examinera vos données et fera un suivi personnellement.</li>
        </ul>

        <p>
          Les causes les plus fréquentes d'une divergence sont un fichier CSV manquant, un exchange
          qui n'a pas encore été connecté, ou un hardware wallet qui n'est pas suivi. Dans la plupart
          des cas, le téléversement des données manquantes résout le problème immédiatement.
        </p>

        <p>
          <em>Remarque : la colonne estimée Δ USD utilise votre cost basis moyen comme estimation de
          prix, et non le prix de marché actuel. C'est un guide approximatif, pas une évaluation en direct.</em>
        </p>`,
  },
  {
    id: "faq-kraken-export",
    q: "Comment exporter mon historique Kraken ?",
    a: `<p>
          Kraken propose deux exports CSV — assurez-vous de prendre le bon :
        </p>
        <ol style="margin: 0.75rem 0 0.75rem 1.25rem; line-height: 1.8;">
          <li>Connectez-vous à votre compte Kraken</li>
          <li>Allez dans <strong>Account</strong> → <strong>History</strong></li>
          <li>Cliquez sur <strong>Ledgers</strong> (pas Trades)</li>
          <li>Définissez votre plage de dates et cliquez sur <strong>Export</strong></li>
          <li>Téléversez le CSV téléchargé dans votre tin Kraken ici</li>
        </ol>
        <p>
          L'export <em>Ledgers</em> contient chaque dépôt, retrait, échange et récompense de staking
          en un seul fichier. L'export <em>Trades</em> ne couvre que les transactions spot et ne
          s'importera pas correctement.
        </p>
        <p>
          Une opération payée en euros, en livres ou dans une autre devise garde cette devise et
          ce montant. Almstins la valorise en dollars américains au taux de référence de la
          Banque centrale européenne du jour de l'opération ; un week-end ou un jour férié
          bancaire utilise le taux du dernier jour ouvré. Jusqu'en décembre 2026, l'import
          enregistrait ces opérations avec le montant étranger comme s'il s'agissait de dollars.
          Si votre fichier Kraken contient des opérations payées dans une autre devise et que
          vous l'avez importé pour la première fois en 2026 ou avant, envoyez de nouveau le même
          fichier. Les lignes déjà enregistrées sont ignorées et ces opérations sont corrigées.
          Une valeur que vous avez modifiée vous-même reste telle quelle.
        </p>
        <p>
          Kraken inscrit des frais sur de nombreuses lignes du fichier. Almstins garde chaque
          frais comme un enregistrement à part, dans la devise ou la cryptomonnaie dans laquelle
          Kraken l'a prélevé, et laisse le montant et la valeur du mouvement tels que le fichier
          les a écrits. Des frais en dollars ou dans une autre devise s'ajoutent à ce qu'un achat
          a coûté et se retranchent de ce qu'une vente a rapporté. Des frais dans une
          cryptomonnaie comptent comme cette cryptomonnaie quittant votre compte Kraken, et le
          solde du tin baisse d'autant. Les téléchargements de vos transactions montrent chaque
          frais dans les colonnes Frais et Actif des frais, et des frais qui ne se rattachent à
          aucun mouvement enregistré (un report de position sur marge, par exemple) ont leur
          propre ligne. Des frais dans une cryptomonnaie n'ont une valeur en dollars que si
          l'opération elle-même a été payée en argent ; sinon le fichier ne leur donne aucun prix
          et Almstins les enregistre sans valeur. Jusqu'en décembre 2026, l'import lisait la
          colonne des frais et l'écartait. Si vous avez importé votre fichier Kraken avant,
          envoyez de nouveau le même fichier : les frais sont ajoutés et rien n'est enregistré
          deux fois.
        </p>`,
  },
  {
    id: "faq-coinbase-currency",
    q: "Mon compte Coinbase n'est pas en dollars américains. Comment mes transactions sont-elles valorisées ?",
    a: `<p>
          Un fichier Coinbase donne chaque valeur dans la devise de votre compte : euros, livres,
          etc. Almstins garde cette devise et ce montant sur chaque ligne et le valorise en
          dollars américains au taux de référence de la Banque centrale européenne du jour ; un
          week-end ou un jour férié bancaire utilise le taux du dernier jour ouvré. Lorsque la
          banque ne publie pas de taux pour la devise, ou que le montant ne peut pas être lu avec
          certitude, la ligne est enregistrée sans valeur en dollars et apparaît comme un prix
          manquant.
        </p>
        <p>
          Jusqu'en décembre 2026, l'import lisait tous les fichiers Coinbase comme s'ils étaient
          en dollars américains. Un montant écrit comme un simple nombre était enregistré comme
          autant de dollars, et un montant écrit avec le signe d'une devise était enregistré sans
          valeur. Si vous avez importé un fichier Coinbase d'un compte dans une autre devise en
          2026 ou avant, envoyez de nouveau le même fichier. Les lignes déjà enregistrées sont
          ignorées et leurs valeurs sont corrigées. Une valeur que vous avez modifiée vous-même
          reste telle quelle.
        </p>`,
  },
  {
    id: "faq-pnl",
    q: "Qu'est-ce que le chiffre P&L à côté de Market Value ?",
    a: `<p>
          Le chiffre affiché en vert ou en rouge à côté de votre Market Value sur le tile Portfolio est votre <strong>profit ou perte non réalisé(e)</strong> — combien vous êtes en hausse ou en baisse sur les pièces que vous détenez actuellement.
        </p>

        <p>
          <strong>Comment il est calculé :</strong><br />
          C'est la différence entre deux chiffres :
        </p>

        <ul>
          <li><strong>Market Value</strong> — ce que valent vos pièces en ce moment aux prix actuels (récupéré en direct depuis la blockchain et les soldes d'exchange).</li>
          <li><strong>Cost Basis</strong> — ce que vous avez payé à l'origine pour les pièces que vous détenez encore, calculé en utilisant le rapprochement FIFO (first in, first out), en regroupant les lots de chaque pièce de tous vos wallets et comptes. Depuis 2025, les règles fiscales américaines suivent le cost basis wallet par wallet ; ce chiffre peut donc différer des registres par wallet.</li>
        </ul>

        <p>
          <strong>P&amp;L = Market Value − Cost Basis</strong>
        </p>

        <p>
          S'il est en <span style="color: #86efac; font-weight: 600;">vert</span>, votre portefeuille vaut plus que ce que vous avez payé — vous avez des gains non réalisés. S'il est en <span style="color: #fca5a5; font-weight: 600;">rouge</span>, votre valeur de marché actuelle est inférieure à ce que vous avez payé — vous détenez à perte.
        </p>

        <p>
          <strong>"Non réalisé" signifie que vous n'avez pas encore vendu.</strong> Aucun événement fiscal n'a eu lieu. Le gain ou la perte ne devient réel (et potentiellement imposable) que lorsque vous vendez, échangez ou disposez autrement des pièces.
        </p>

        <p>
          Il s'agit de la même méthodologie de cost basis utilisée sur la page Bookkeeping sous "Still in Wallet". Plus votre historique de transactions est complet (téléversements CSV, wallets connectés), plus ce chiffre sera précis.
        </p>`,
  },
  {
    id: "faq-sync",
    q: "À quelle fréquence dois-je synchroniser mon portefeuille ?",
    a: `<p>
          Cela dépend de la fraîcheur que vous souhaitez pour vos chiffres. Voici un guide pratique :
        </p>

        <ul>
          <li>
            <strong>Après chaque téléversement CSV</strong> — chaque fois que vous importez un nouveau fichier d'exchange, appuyez sur Sync juste après. Cela garantit que le tile Portfolio reflète immédiatement vos derniers soldes calculés.
          </li>
          <li>
            <strong>Avant de prendre des décisions</strong> — si vous êtes sur le point d'échanger, de rééquilibrer, ou souhaitez simplement voir où vous en êtes, synchronisez d'abord pour que les chiffres soient à jour.
          </li>
          <li>
            <strong>Une fois par semaine suffit pour la plupart des gens</strong> — le tile portfolio est conçu pour vous donner une image générale, pas un suivi tick par tick. Une fois par semaine maintient les choses raisonnablement à jour sans effort supplémentaire.
          </li>
        </ul>

        <p>
          <strong>Ce que le bouton Sync fait réellement :</strong><br />
          Il exécute trois choses en séquence :
        </p>
        <ol style="line-height: 1.9; margin: 0.5rem 0 1rem 1.25rem;">
          <li><strong>Recalcule les soldes d'exchange</strong> — écrit un snapshot frais à partir de toutes vos transactions CSV importées afin que le tile Portfolio affiche des chiffres actuels.</li>
          <li><strong>Actualise les valeurs des wallets on-chain</strong> — récupère les derniers soldes de vos wallets EVM connectés (Ethereum, Polygon, Avalanche, Arbitrum) et de vos wallets Sui, Solana, Bitcoin, Litecoin, Tron et XPR Network.</li>
          <li><strong>Reconstruit le moteur de bookkeeping</strong> — réexécute le calcul du cost basis FIFO sur chaque transaction que vous avez importée, depuis chaque source. C'est ce qui maintient la page Bookkeeping précise après un nouveau téléversement CSV. Si une pièce apparaissait dans "Needs Attention" parce qu'un enregistrement d'achat manquait, synchroniser après avoir téléversé le bon CSV le résoudra.</li>
        </ol>

        <p>
          <strong>Ce qu'il ne fait pas :</strong><br />
          La synchronisation ne récupère pas de nouvelles données depuis votre exchange. Elle recalcule uniquement sur la base de ce que vous avez déjà importé. Si vous avez effectué de nouveaux échanges ou dépôts, téléversez d'abord un CSV frais, puis synchronisez.
        </p>

        <p>
          <strong>Synchroniser, sur la page Bookkeeping :</strong><br />
          Le bouton récupère l'historique des transactions de chaque wallet avec la synchronisation propre à sa chaîne : Ethereum, Polygon, Avalanche, Bitcoin, Litecoin, Solana, Tron et XPR Network. Il recalcule ensuite votre cost basis. Si vous avez beaucoup de wallets, il peut manquer de temps avant les derniers ; il indique combien il en reste, et un nouvel appui sur Synchroniser les reprend.
        </p>

        <p>
          <strong>Synchroniser les adresses maintenant, sur la page Adresses :</strong><br />
          Le bouton fait la même lecture et le même recalcul, puis vous dit si une nouvelle imitation est apparue. La réponse sur l'Address Book, plus bas, explique ce qu'il indique.
        </p>

        <p>
          <strong>Ce qu'Almstins met à jour de lui-même :</strong><br />
          Si vous avez utilisé Almstins au cours des 30 derniers jours, il lit les nouvelles transactions de chacun de ces wallets environ une fois par jour, puis met à jour votre cost basis. Si vous êtes resté absent plus longtemps, il les lit environ une fois par semaine et rattrape le retard à votre retour : une ligne en haut des pages Coffre, Adresses et Comptabilité indique où il en est. Les <strong>Détails</strong> de chaque wallet, sur la page Adresses, indiquent la date jusqu'à laquelle il a été lu. Si un wallet n'a pas pu être lu, cette date ne bouge pas et Almstins réessaie quelques heures plus tard. Les wallets Sui et Rootstock, ainsi que les transactions sur Arbitrum, n'en font pas partie. Les données des exchanges viennent toujours des fichiers que vous téléversez.
        </p>`,
  },
  {
    id: "faq-unauthorized",
    q: "Pourquoi mon import CSV indique-t-il \"Unauthorized\" ?",
    a: `<p>
          Cette erreur signifie que l'application n'a pas pu vérifier votre identité lorsque vous avez essayé de téléverser le fichier. C'est presque jamais un problème avec le CSV lui-même. Voici toutes les causes connues :
        </p>

        <ol style="line-height: 2; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>Votre session a expiré.</strong> La cause la plus fréquente. Si vous avez laissé l'onglet ouvert un moment sans activité, votre session de connexion a expiré. Déconnectez-vous, reconnectez-vous et réessayez le téléversement.
          </li>
          <li>
            <strong>Vous êtes connecté au mauvais compte.</strong> Si vous avez plusieurs comptes (un personnel et un professionnel par exemple), assurez-vous d'être connecté au bon avant de téléverser.
          </li>
          <li>
            <strong>Interférence du mode démo.</strong> Si vous naviguiez en mode démo puis vous êtes connecté, la session peut parfois se confondre. Déconnectez-vous complètement, effacez les cookies de votre navigateur pour ce site, et reconnectez-vous à nouveau.
          </li>
          <li>
            <strong>Le navigateur a bloqué le cookie.</strong> Certains navigateurs en mode de confidentialité strict ou avec certaines extensions bloquent les cookies de session. Essayez un navigateur différent ou désactivez la protection contre le suivi pour ce site.
          </li>
          <li>
            <strong>Vous avez ouvert la page de téléversement dans un nouvel onglet.</strong> Les cookies de session peuvent se comporter différemment selon les onglets si vous avez ouvert un nouvel onglet plutôt que de naviguer dans l'application. Revenez à l'application principale et naviguez jusqu'au téléversement depuis là.
          </li>
          <li>
            <strong>Le serveur a redémarré en cours de session.</strong> Occasionnellement, un déploiement ou un redémarrage du serveur invalidera les sessions actives. Déconnectez-vous et reconnectez-vous pour obtenir une session fraîche.
          </li>
        </ol>

        <p>
          <strong>La solution dans presque tous les cas :</strong> déconnectez-vous, reconnectez-vous et réessayez. Si l'erreur persiste après cela, utilisez l'option Flag for Support sur la page Reconciliation et Donnie l'examinera directement.
        </p>`,
  },
  {
    id: "faq-earned-symbols",
    q: "Que signifient les symboles ⚡ 🪂 🎓 ∞ à côté de l'ancienneté de ma pièce ?",
    a: `<p>
          La colonne <strong>Days</strong> sur votre tin d'exchange indique depuis combien de temps vous avez dernièrement acquis une pièce — ce qui compte pour déterminer si une vente future serait imposée comme une plus-value à court ou à long terme.
        </p>

        <p>
          Lorsqu'une pièce a été <em>gagnée ou reçue</em> plutôt qu'achetée directement, un symbole apparaît à côté de l'ancienneté (ou à sa place) pour vous indiquer comment elle est entrée :
        </p>

        <ul style="line-height: 2; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>⚡ Récompense de staking</strong> — la pièce a été gagnée par staking, pas achetée. L'ancienneté affichée est la date de votre dernier vrai achat ; le revenu de staking ne réinitialise pas le compteur.</li>
          <li><strong>🪂 Airdrop</strong> — la pièce a été reçue comme un airdrop. L'ancienneté reflète quand l'airdrop a été reçu.</li>
          <li><strong>🎓 Récompense d'apprentissage</strong> — gagnée via un programme learn-and-earn tel que Coinbase Earn.</li>
          <li><strong>∞ Origine inconnue</strong> — aucun enregistrement d'achat n'a été trouvé. La pièce a probablement été gagnée, offerte ou transférée depuis une source que le tracker n'a pas encore vue.</li>
        </ul>

        <p>
          <strong>Pourquoi le staking ne réinitialise-t-il pas le compteur ?</strong><br />
          Le revenu de staking arrive sous forme de minuscules micro-dépôts de manière régulière. Si chacun réinitialisait votre minuteur de période de détention, une pièce achetée il y a des années pourrait sembler n'avoir que quelques jours parce qu'elle a gagné une fraction de centime du jour au lendemain. Cela la disqualifierait injustement du traitement des plus-values à long terme. Le tracker ignore intentionnellement le revenu de staking lors du calcul de la valeur Days afin de préserver votre date d'achat originale.
        </p>

        <p>
          <strong>Gagner une pièce change-t-il ma situation fiscale ?</strong><br />
          Oui — les pièces reçues par staking, airdrops ou programmes learn-and-earn sont généralement traitées comme un <em>revenu ordinaire</em> au moment de la réception (basé sur leur juste valeur marchande ce jour-là), pas comme un achat. Parlez à votre comptable de la manière de les déclarer correctement.
        </p>`,
  },
  {
    id: "faq-staked-coins",
    q: "Pourquoi mon tin d'exchange affiche-t-il plus de pièces que mon solde disponible ?",
    a: `<p>
          La colonne <strong>Coins</strong> sur votre tin d'exchange affiche vos avoirs <em>totaux</em> — le solde liquide plus toutes les pièces que vous avez bloquées en staking. Votre exchange peut n'afficher que votre solde "disponible", qui exclut les pièces en staking.
        </p>

        <p>
          Par exemple : si vous avez 0,11 ETH disponible et 0,208 ETH en staking, le tracker affiche 0,318 ETH car tout cela vous appartient — il est simplement temporairement bloqué à gagner des récompenses.
        </p>

        <p>
          La ligne <strong>🔒 Staked</strong> directement sous la quantité de pièces affiche la portion bloquée séparément afin que vous puissiez voir exactement combien est liquide par rapport à ce qui est en staking en un coup d'œil.
        </p>

        <p>
          <strong>Pourquoi cela est-il important pour les impôts ?</strong><br />
          Les pièces en staking sont toujours votre propriété — vous ne pouvez simplement pas les dépenser jusqu'à la fin de la période de déblocage. Leur cost basis et leur période de détention se transmettent depuis quand vous les avez achetées à l'origine, donc le tracker les conserve dans votre total plutôt que de les traiter comme disparues.
        </p>`,
  },
  {
    id: "faq-account-identity",
    q: "Comment mon compte est-il lié à mon adresse e-mail ?",
    a: `<p>
          Votre compte Almstins a une seule identité véritable : un ID permanent et unique qui ne change jamais. Votre adresse e-mail est la clé qui le déverrouille. Peu importe comment vous vous connectez — e-mail et mot de passe, Google ou GitHub — tant que la méthode de connexion peut confirmer la même adresse e-mail, vous arrivez dans le même compte à chaque fois.
        </p>

        <p>
          <strong>Comment cela fonctionne étape par étape :</strong>
        </p>

        <ol style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>La première connexion crée votre compte.</strong> Au moment où vous vous connectez pour la première fois, le système crée un ID permanent lié à votre adresse e-mail et provisionne un coffre-fort de données privé (votre "tenant") uniquement pour vous.
          </li>
          <li>
            <strong>Couche 1 — correspondance par e-mail.</strong> Chaque connexion ultérieure vérifie si cet e-mail existe déjà. Si vous vous êtes inscrit avec Google et essayez ensuite GitHub, et que les deux fournisseurs confirment le même e-mail, le système vous reconnaît et vous amène directement dans votre coffre-fort existant. Aucun compte en double n'est créé.
          </li>
          <li>
            <strong>Couche 2 — repli sur l'ID du fournisseur.</strong> Dans de rares cas, un fournisseur ne retourne aucun e-mail du tout (par exemple, un utilisateur GitHub avec un e-mail privé avant la configuration correcte des scopes). Dans ce cas, le système se rabat sur la correspondance de l'ID numérique de votre compte fournisseur avec nos enregistrements. Si nous avons déjà vu cet ID GitHub, vous êtes automatiquement réuni avec votre compte. C'est le filet de sécurité — il est sûr car votre ID GitHub numérique est unique et vous seul pouvez vous y connecter.
          </li>
        </ol>

        <p>
          <strong>Ce que cela signifie en pratique :</strong> vous pouvez vous connecter depuis un nouveau navigateur, un nouvel appareil ou un nouveau fournisseur OAuth et vos wallets, transactions et historique fiscal vous attendent tous — car votre adresse e-mail est ce qui lie tout ensemble.
        </p>`,
  },
  {
    id: "faq-password-signin-failed",
    q: "Ma connexion par mot de passe a échoué. Que faire ?",
    a: `<p>
          Le formulaire de mot de passe ne fonctionne que pour un compte créé avec un mot de passe sur la page d'inscription. Si vous vous connectez d'habitude avec Google, GitHub ou un lien envoyé par email, votre compte n'a peut-être aucun mot de passe, et le formulaire refusera tout mot de passe saisi. Connectez-vous comme d'habitude.
        </p>

        <p>
          Le message est le même si l'adresse n'a pas de compte, si le compte n'a pas de mot de passe ou si le mot de passe est faux. C'est voulu : personne ne peut ainsi savoir comment une adresse donnée se connecte.
        </p>

        <p>
          Nouveau sur Almstins et vous voulez un mot de passe ? <a href="/signup/fr">Créez un compte</a>, puis ouvrez le lien de vérification que nous vous envoyons par email avant de vous connecter.
        </p>`,
  },
  {
    id: "faq-research-page",
    q: "Qu'est-ce que la page Research ?",
    a: `<p>
          La page Research est un outil d'investigation dédié pour comprendre l'intégralité de votre historique de transactions sur chaque exchange et wallet que vous avez connecté. Considérez-la comme un centre de commandement — vous pouvez rechercher, identifier et résoudre des questions sur la provenance et la destination de vos pièces.
        </p>

        <p>
          <strong>La page comporte deux panneaux :</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>Needs Attention (gauche).</strong> Ce panneau fait remonter automatiquement les transactions non résolues — les transferts sortants sans dépôt correspondant trouvé dans votre historique, et les dépôts entrants dont la source est inconnue. Il affiche également tous les paires de transferts que le moteur de rapprochement a signalées pour votre examen. Rien ici ne nécessite d'agir immédiatement, mais travailler dessus vous donne un tableau plus propre et plus complet de vos avoirs.
          </li>
          <li>
            <strong>Search Results (droite).</strong> Un panneau de recherche flexible vous permet de rechercher des transactions par mot-clé, symbole de pièce, plage de dates ou note. Vous pouvez également cliquer sur n'importe quelle ligne du panneau Needs Attention et le système pré-remplit la recherche pour vous — ainsi, investiguer un dépôt mystérieux n'est qu'à un clic.
          </li>
        </ul>

        <p>
          Les <strong>puces de symboles</strong> s'étendent en haut de la carte de recherche. Cliquer sur une pièce charge instantanément chaque transaction pour ce symbole — un moyen rapide d'auditer un seul actif sur toutes vos sources à la fois.
        </p>

        <p>
          Le bouton <strong>Re-run Matching</strong> en haut vous permet de déclencher manuellement le moteur de rapprochement des transferts à tout moment. C'est utile après l'import de nouveaux fichiers CSV afin que toutes les transactions nouvellement téléversées soient immédiatement vérifiées par rapport à votre historique existant.
        </p>

        <p>
          <strong>Recherche d'adresses.</strong> Collez n'importe quelle adresse blockchain dans le champ de recherche et la page l'identifiera — indiquant si elle appartient à l'un de vos wallets suivis, à un exchange connu, ou à une adresse que vous avez vous-même étiquetée. Si elle n'est pas encore dans votre compte, vous pouvez l'ajouter comme wallet suivi et lui donner une étiquette directement. Vous pouvez également marquer une adresse comme appartenant à un exchange spécifique, de sorte que chaque fois qu'elle apparaît dans des transactions futures, elle soit immédiatement reconnue plutôt qu'affichée comme inconnue.
        </p>

        <p>
          La page Research ne modifie aucune de vos données de transactions brutes — elle ne fait que présenter des informations et vous permet d'étiqueter ou de confirmer les relations entre les enregistrements.
        </p>`,
  },
  {
    id: "faq-transfer-matching",
    q: "Comment fonctionne le rapprochement des transferts ?",
    a: `<p>
          Lorsque vous déplacez des pièces entre deux comptes que vous possédez — par exemple, en retirant de Coinbase et en déposant sur Kraken — chaque plateforme n'enregistre que sa moitié du mouvement. Vos imports CSV afficheront une transaction sortante d'un côté et une transaction entrante de l'autre, sans lien évident entre elles.
        </p>

        <p>
          Le moteur de rapprochement des transferts trouve automatiquement ces paires et les relie, afin que votre portefeuille ne soit pas compté en double et que votre historique raconte une histoire cohérente.
        </p>

        <p>
          <strong>Comment il évalue une correspondance potentielle :</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Hash de transaction (100 pts) —</strong> si le retrait et le dépôt partagent le même hash on-chain, c'est une correspondance certaine. Aucun autre signal n'est nécessaire.</li>
          <li><strong>Adresse connue (50 pts) —</strong> si l'adresse de destination du retrait est déjà enregistrée comme appartenant à l'exchange destinataire, le moteur accorde un crédit fort.</li>
          <li><strong>Correspondance de montant (jusqu'à 40 pts) —</strong> le montant reçu est comparé au montant envoyé moins des frais de réseau raisonnables. Les montants dans 1% l'un de l'autre obtiennent le maximum. Les montants dans 2% obtiennent encore un crédit partiel.</li>
          <li><strong>Timing (jusqu'à 30 pts) —</strong> le dépôt doit arriver après le retrait. Les paires dans l'heure obtiennent le maximum ; les paires dans 72 heures obtiennent un crédit partiel. Un dépôt arrivant avant le retrait est automatiquement disqualifié.</li>
          <li><strong>Bonus de montant exact (10 pts) —</strong> accordé lorsque les montants envoyé et reçu sont identiques à la pièce près, courant dans les transferts sur le même réseau sans frais.</li>
        </ul>

        <p>
          <strong>Ce qui se passe avec le score :</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>90 pts ou plus —</strong> la paire est rapprochée automatiquement et silencieusement. Aucune action requise.</li>
          <li><strong>60–89 pts —</strong> la paire est rapprochée automatiquement mais signalée pour que vous puissiez l'examiner sur la page Research.</li>
          <li><strong>35–59 pts —</strong> la paire apparaît comme une suggestion dans le panneau Needs Attention. Vous pouvez la confirmer ou la rejeter en un clic.</li>
          <li><strong>En dessous de 35 pts —</strong> la paire n'est pas enregistrée. Les deux transactions restent dans le pool non résolu.</li>
        </ul>

        <p>
          <strong>Vos données brutes ne sont jamais modifiées.</strong> Chaque ligne CSV que vous téléversez est stockée exactement telle qu'importée et ne change jamais. Les correspondances sont stockées séparément comme annotations reliant deux IDs de transaction. Si vous rejetez une correspondance ou si le moteur a commis une erreur, vous pouvez la rejeter et les enregistrements originaux sont intacts.
        </p>

        <p>
          <strong>Les étiquettes d'adresses sont construites automatiquement.</strong> Lorsqu'une correspondance de confiance moyenne ou supérieure est établie, le moteur enregistre la connexion entre les deux comptes. Les imports futurs de ces mêmes sources en bénéficient immédiatement — l'adresse est déjà connue, donc les correspondances obtiennent un score plus élevé et se résolvent plus rapidement.
        </p>

        <p>
          Le moteur s'exécute automatiquement chaque fois que vous importez un nouveau CSV, et vous pouvez également le déclencher manuellement depuis la page Research en utilisant le bouton Re-run Matching.
        </p>`,
  },
  {
    id: "faq-cost-basis-history",
    q: "Pourquoi le cost basis ne remonte-t-il qu'à un an ?",
    a: `<p>
          Pour vous montrer ce que valait une transaction en dollars américains le jour où elle s'est produite, Almstins recherche le prix historique de cet actif sur CoinGecko — l'une des sources de données de prix les plus fiables de l'industrie. Cette recherche est ce qui remplit les chiffres en dollars que vous voyez à côté de vos transactions.
        </p>

        <p>
          <strong>Le niveau gratuit a une limite de 365 jours.</strong> L'API publique de CoinGecko ne permet des requêtes de prix historiques que sur un an en arrière. Demander un prix d'il y a deux ans sur le plan gratuit et la requête est rejetée. C'est une restriction délibérée — CoinGecko facture pour un accès plus profond car maintenir des années de données de prix propres et horodatées sur des milliers d'actifs est véritablement coûteux.
        </p>

        <p>
          <strong>Ce que cela signifie en pratique :</strong> si vous avez importé des transactions de 2021 ou 2022, Almstins peut toujours suivre les montants et les mouvements correctement — il peut simplement ne pas être en mesure d'attacher une valeur historique en dollars à ces lignes plus anciennes automatiquement. Tout exchange qui incluait une valeur USD dans son export CSV (Crypto.com et Coinbase le font tous les deux) aura déjà le bon chiffre stocké indépendamment de l'ancienneté.
        </p>

        <p>
          <strong>Comment débloquer l'historique complet :</strong> passer à une clé API CoinGecko Pro supprime entièrement la restriction de 365 jours et permet à Almstins de tarifer chaque transaction jusqu'au début de l'historique de trading de chaque actif. Si vous gérez un grand portefeuille avec une activité significative antérieure à 2024, c'est le chemin recommandé. Contactez votre administrateur de compte ou ajoutez <code>COINGECKO_API_KEY</code> à votre environnement pour l'activer.
        </p>

        <p>
          <strong>Qu'en est-il de la liste Needs Attention ?</strong> Pour les dépôts antérieurs à 2024 qui provenaient d'exchanges qui ont depuis quitté le marché américain — comme Binance.US ou Bittrex — il peut n'y avoir aucune transaction de contrepartie correspondante disponible du tout. Pour ces cas, Almstins vous permet d'étiqueter la transaction manuellement pour expliquer son origine. Une fois étiquetée, elle est automatiquement retirée de la liste Needs Attention. La limite de 2024 est intentionnelle : elle couvre la période où la plupart des départs d'exchanges motivés par la réglementation ont eu lieu, tout en gardant visibles les dépôts récents inexpliqués afin que rien ne passe inaperçu.
        </p>`,
  },
  {
    id: "faq-annotate",
    q: "Comment étiqueter une cession — cadeau, vente ou pièce perdue ?",
    a: `<p>
          Toute transaction sortante n'est pas une vente. La crypto peut quitter votre wallet en tant que cadeau, don caritatif, échange ou perte — et chacun est traité différemment à des fins fiscales. Almstins vous permet d'étiqueter n'importe quelle transaction avec son type de cession afin que vos enregistrements soient précis et que votre préparateur fiscal ait tout ce dont il a besoin.
        </p>

        <p><strong>Comment annoter une transaction :</strong></p>
        <ol style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>Allez sur la page <strong>Research</strong>.</li>
          <li>Trouvez la transaction dans le panneau <strong>Needs Attention</strong> ou cherchez-la dans le panneau de droite.</li>
          <li>Cliquez sur le bouton <strong>📝 Add note</strong> en bas de la carte de transaction.</li>
          <li>Choisissez un type de cession dans le menu déroulant et ajoutez optionnellement une note en texte libre.</li>
          <li>Cliquez sur <strong>Save</strong>.</li>
        </ol>

        <p>La note et la catégorie sont écrites directement sur l'enregistrement de la transaction, elles suivent donc la transaction partout où elle apparaît — Bookkeeping, Research et tout export futur.</p>

        <p><strong>Types de cession disponibles :</strong></p>
        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Sell</strong> — une vente directe contre fiat ou stablecoin. Une plus-value ou moins-value s'applique.</li>
          <li><strong>Trade (crypto → crypto)</strong> — échanger une cryptomonnaie contre une autre. Également une cession imposable aux États-Unis — le gain ou la perte est calculé au moment de l'échange.</li>
          <li><strong>Gift out</strong> — crypto envoyée à une autre personne en cadeau. Pas un événement imposable pour l'expéditeur au moment du cadeau, mais le destinataire hérite de votre cost basis. Les cadeaux dépassant la limite d'exclusion annuelle ($18 000 en 2024) peuvent nécessiter une déclaration de taxe sur les dons.</li>
          <li><strong>Gift in</strong> — crypto reçue en cadeau. Pas un revenu imposable. Votre cost basis est le cost basis original du donateur.</li>
          <li><strong>Lost / stolen</strong> — pièces définitivement inaccessibles. Que cela soit déductible comme perte dépend de votre juridiction et de quand cela s'est produit. Consultez un professionnel fiscal.</li>
          <li><strong>Donation</strong> — crypto envoyée à une organisation caritative enregistrée. Si détenue depuis plus d'un an, vous pouvez déduire la juste valeur marchande au moment du don sans reconnaître une plus-value. Si détenue moins d'un an, la déduction est limitée à votre cost basis.</li>
          <li><strong>Other / explained</strong> — pour tout ce qui ne rentre pas dans les catégories ci-dessus. Utilisez la note en texte libre pour le décrire.</li>
        </ul>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>⚠️ Il ne s'agit pas d'un conseil fiscal.</strong> Almstins vous aide à organiser et étiqueter votre historique de transactions — il ne dépose pas de déclarations et ne fournit pas de conseils juridiques ou fiscaux. Le traitement fiscal de la crypto varie selon la juridiction et les circonstances individuelles. Consultez toujours un professionnel fiscal qualifié avant de prendre des décisions basées sur ces données.
        </p>`,
  },
  {
    id: "faq-custodial-address",
    q: "Si un exchange envoie de la crypto depuis une adresse, cette adresse m'appartient-elle ?",
    a: `<p>
          Pas nécessairement. Lorsqu'un exchange comme Venmo, Coinbase ou Kraken vous envoie de la crypto, la transaction provient de <em>leur</em> wallet — pas du vôtre. Les exchanges regroupent les fonds de milliers d'utilisateurs dans des hot wallets partagés. L'adresse dans le champ "From" appartient à l'infrastructure de l'exchange, pas à votre compte personnel.
        </p>

        <p>
          Il y a deux façons fondamentalement différentes de détenir de la crypto :
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Custodial (comptes d'exchange)</strong> — l'exchange détient vos clés privées. Vous avez un solde dans leur système et ils déplacent les fonds en votre nom. Les adresses on-chain leur appartiennent. Venmo, Coinbase, Kraken et Gemini fonctionnent tous de cette façon.</li>
          <li><strong>Self-custody (votre propre wallet)</strong> — vous détenez les clés privées. L'adresse est la vôtre et uniquement la vôtre. Personne d'autre ne peut envoyer depuis elle. MetaMask, les hardware wallets (Ledger, Trezor) et outils similaires fonctionnent de cette façon.</li>
        </ul>

        <p>
          Cela est important lors de l'utilisation de la recherche d'adresses de la page Research. Si vous collez une adresse provenant d'une transaction d'exchange, vous verrez l'activité de <em>cet exchange</em> — tous les transferts entrants et sortants de leur pool partagé — pas seulement votre historique personnel. Pour suivre précisément vos propres fonds, utilisez les adresses des wallets que vous contrôlez personnellement.
        </p>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>Conseil :</strong> Si vous avez reçu de la crypto via Venmo et l'avez ensuite vendue, votre transaction est enregistrée dans le registre interne de Venmo. L'adresse on-chain n'est que leur backend — la suivre n'affichera pas votre solde personnel.
        </p>`,
  },
  {
    id: "faq-address-labels",
    q: "Comment fonctionne l'Address Book ?",
    a: `<p>
          Lorsque de l'argent se déplace sur une blockchain, il se déplace entre des adresses — de longues chaînes de lettres et de chiffres comme <code style="font-size: 0.82em; background: rgba(255,255,255,0.08); padding: 0.1rem 0.35rem; border-radius: 4px;">0x794a61…</code>. Par elles-mêmes, ces adresses ne signifient rien. L'Address Book est la façon dont vous les transformez en noms comme <strong>"Aave V3 Pool · Ethereum"</strong> ou <strong>"Crypto.com Deposit"</strong> — afin que partout où une adresse apparaît dans votre historique, vous voyiez un nom à la place.
        </p>

        <p>
          L'Address Book est la page <strong>Adresses</strong>. Il réunit vos propres portefeuilles et tous ceux avec qui vous traitez : personnes, exchanges, applications et bridges. Y nommer une adresse ne l'ajoute pas à votre Coffre.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Comment la page est organisée</h2>

        <p>
          Toutes les adresses de votre historique y figurent, les plus utilisées en premier dans chaque section. De haut en bas :
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Vos portefeuilles :</strong> vos propres portefeuilles, chacun avec son nom, son adresse courte, sa dernière utilisation et trois boutons : <strong>Copier</strong>, <strong>QR</strong> et <strong>Détails</strong>. Sur un téléphone, ils viennent en premier : vous pouvez copier une adresse ou montrer son code QR tout de suite. <strong>Ajouter un portefeuille</strong> est en haut ; collez-y l'adresse ou appuyez sur le bouton de la caméra pour scanner son code QR.</li>
          <li><strong>Exchanges et comptes importés :</strong> à côté de vos portefeuilles sur un ordinateur, au-dessous sur un téléphone. Les adresses qui appartiennent à un exchange sont sous son nom, bordées de rouge, car ce que vous y envoyez est entre les mains de l'exchange. Une adresse qui vous a seulement payé indique <em>N'envoyez jamais rien ici</em>. Les exchanges changent leurs adresses de dépôt : demandez l'adresse actuelle à l'exchange avant d'envoyer. Chaque exchange montre l'adresse utilisée le plus récemment ; le bouton <em>Afficher plus</em> ouvre les autres, avec celles qu'Almstins vous demande de confirmer.</li>
          <li><strong>Personnes et portefeuilles nommés :</strong> tous les autres auxquels vous avez donné un nom, avec Copier et QR. Chaque carte indique le nombre de transferts que vous avez avec l'adresse, et avec lesquels de vos portefeuilles et de vos adresses nommées elle est en relation.</li>
          <li><strong>Pas encore nommées</strong> (fermée jusqu'à ce que vous l'ouvriez) : des adresses que vous avez payées ou qui vous ont payé, et que vous n'avez jamais enregistrées. Appuyez sur <strong>Donner un nom</strong> pour celles que vous connaissez, et elles rejoignent les adresses nommées.</li>
          <li><strong>Applications et contrats</strong> (fermée jusqu'à ce que vous l'ouvriez) : n'y envoyez pas de cryptos directement. Passez par l'application elle-même.</li>
          <li><strong>Zone de danger :</strong> toujours en bas de la page, bordée de rouge. Des adresses faites pour ressembler à celles que vous avez enregistrées ou auxquelles vous avez envoyé de l'argent, celles que vous avez mises en quarantaine et celles que vous avez marquées Ne pas envoyer. Une imitation est affichée en entier, avec en rouge les caractères copiés sur la vraie adresse. Rien ici n'a de bouton Copier ni de code QR.</li>
        </ul>

        <p>
          <strong>Détails</strong>, ou un clic sur le nom d'un portefeuille, ouvre tout ce qui le concerne : à qui est le compte, tout avertissement de sécurité, jusqu'où son historique a été lu, ses autorisations ou ses autres adresses, sa quarantaine, et les boutons pour le renommer ou le supprimer. Un portefeuille avec un avertissement de sécurité rouge n'a que le bouton Détails, pour que vous lisiez l'avertissement avant de copier l'adresse.
        </p>

        <p>
          Pour toute autre adresse, cliquez sur son nom, sur l'adresse ou sur <strong>QR</strong> pour ouvrir sa fenêtre. Le code QR, l'adresse complète et <strong>Copier</strong> sont en haut ; dessous, vous pouvez changer son nom et ses notes, la marquer Ne pas envoyer, la mettre en quarantaine ou la supprimer. Les adresses qui appartiennent à un exchange, les applications et contrats, et tout ce qui est dans la Zone de danger n'ont pas de code QR.
        </p>

        <p>
          Les adresses des autres pages mènent aussi ici. Cliquez sur l'une d'elles dans vos Transactions, dans le détail d'une transaction sur la page de comptabilité (Bookkeeping) ou dans une recherche d'adresse de Research : sa fenêtre s'ouvre, et vous pouvez lui donner un nom. Dans Bookkeeping, la petite flèche à côté d'une adresse mène toujours à l'explorateur de blocs. Une adresse de la Zone de danger s'ouvre là-bas, avec l'avertissement et sans code QR.
        </p>

        <p>
          Almstins trouve l'adresse d'un exchange quand votre portefeuille et le fichier de l'exchange contiennent la même transaction. Quand seuls la crypto, le montant et l'heure concordent, il demande <em>Est-ce votre adresse Coinbase ?</em> et n'enregistre rien avant votre oui. Tout vient de vos propres enregistrements. Almstins ne cherche jamais qui se trouve derrière une adresse ; les noms sont ceux que vous donnez. Si votre historique dépasse 20 000 lignes, les adresses enregistrées sont listées sans dates, nombres ni liens, et la page l'indique.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Synchroniser les adresses maintenant</h2>

        <p>
          Le bouton en haut de la page lit tout de suite les nouvelles transactions de vos portefeuilles, sans attendre la mise à jour quotidienne, puis recharge la page avec le résultat. Cela peut prendre jusqu'à une minute.
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>À jour. Aucune nouvelle imitation :</strong> tous les portefeuilles ont été lus, et rien dans l'historique ne ressemble à une adresse que vous avez enregistrée ou à laquelle vous avez envoyé de l'argent, à part les imitations que la page vous montrait déjà.</li>
          <li><strong>1 nouvelle imitation trouvée :</strong> le lien à côté vous mène à la Zone de danger, où l'adresse est affichée en entier.</li>
          <li><strong>Tout autre message :</strong> il dit ce qui manque, comme un portefeuille qui n'a pas pu être lu, un autre qu'il n'a pas eu le temps de terminer ou un réseau qu'il ne lit pas. Appuyez de nouveau sur le bouton pour continuer avec les portefeuilles non terminés.</li>
        </ul>

        <p>
          Il ne peut trouver que ce qui est déjà dans votre historique : une imitation qui arrive après votre appui apparaît à la mise à jour suivante. Il ne lit pas les portefeuilles Sui et Rootstock, ni les transactions sur Arbitrum. Si votre historique dépasse 20 000 lignes, il ne peut pas y chercher d'imitations, et il l'indique.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Comment une adresse reçoit un nom</h2>

        <p>Il y a quatre façons dont une adresse se retrouve étiquetée :</p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Contrats pré-chargés</strong> — les adresses de protocoles DeFi bien connus (Aave V3 sur Ethereum, Polygon et Avalanche) sont pré-étiquetées. Vous n'avez pas besoin de les ajouter vous-même.</li>
          <li><strong>Depuis votre historique</strong> — appuyez sur <strong>Donner un nom</strong> sur une adresse de <em>Pas encore nommées</em>.</li>
          <li><strong>Saisie manuelle</strong> — appuyez sur <strong>Ajouter une adresse</strong>, tapez ou collez une adresse, donnez-lui un nom, choisissez une catégorie (Exchange, DeFi Protocol, Personal Wallet, Bridge, etc.) et optionnellement une chaîne. Appuyez sur Save.</li>
          <li><strong>📷 Scan Screenshot</strong> — certains exchanges (comme Crypto.com) ne vous laissent pas copier les adresses de wallet. Prenez une capture d'écran de l'adresse sur votre téléphone ou ordinateur, téléversez-la avec le bouton Scan Screenshot, et Claude Vision lit l'adresse depuis l'image et pré-remplit le formulaire pour vous automatiquement.</li>
        </ul>

        <p>Almstins peut aussi étiqueter une adresse automatiquement lorsqu'elle correspond à un transfert entre vos propres comptes.</p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Comment cela se connecte aux transactions mystérieuses</h2>

        <p>
          Chaque transaction dans votre historique a une <strong>adresse d'origine</strong> et une <strong>adresse de destination</strong>. Lorsque l'une de ces adresses est dans votre Address Book, Almstins affiche le nom à la place du hexadécimal brut — dans le tiroir de transaction, dans le panneau Needs Attention et partout où des adresses apparaissent dans votre historique.
        </p>

        <p>
          C'est particulièrement utile pour les éléments <strong>Needs Attention</strong> — transactions qui n'ont pas pu être classifiées automatiquement. Si l'adresse de la contrepartie est étiquetée "Aave V3 Pool · Polygon", vous savez immédiatement qu'il s'agissait d'un dépôt ou retrait DeFi plutôt que d'un transfert inconnu mystérieux. Ce contexte vous aide à décider rapidement de la bonne classification.
        </p>

        <p style="background: rgba(167,139,250,0.08); border: 1px solid rgba(167,139,250,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 0.5rem;">
          <strong>Conseil :</strong> Plus vous étiquetez d'adresses, moins vous aurez de transactions mystérieuses. Commencez par vos adresses de dépôt d'exchange — ce sont la source la plus fréquente de transferts non résolus.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Alertes d'empoisonnement d'adresse possible</h2>

        <p>
          L'empoisonnement d'adresse est une ruse : quelqu'un vous envoie un montant infime depuis une adresse qui commence et finit comme une adresse que vous utilisez vraiment, en espérant que vous la copiiez depuis votre historique la prochaine fois. Dans le volet de la transaction et sur la page Transactions, Almstins signale deux schémas :
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Orange :</strong> une adresse qui ne vous a jamais envoyé que des montants infimes (moins de 1 $, un transfert de valeur nulle, un jeton de spam ou un jeton sans prix) et que vous n'avez jamais payée. Un paiement ne compte que si la monnaie est la vraie ou si votre propre portefeuille a envoyé la transaction : n'importe qui peut créer un jeton nommé « USDC » et lui faire écrire dans votre historique un paiement de votre part, et cette ligne n'enlève pas l'alerte. Les contrats de jetons connus et les protocoles qu’Almstins étiquette (comme le pool Aave) ne comptent pas, car les airdrops frauduleux les font passer pour l’expéditeur.</li>
          <li><strong>Rouge :</strong> une adresse dont les 4 premiers et les 4 derniers caractères correspondent à une adresse enregistrée dans votre Address Book, ou à une adresse à laquelle vous avez envoyé de l'argent, mais qui est une autre adresse. Si elle ne vous a aussi jamais envoyé que des montants infimes, le volet ne propose pas de l'ajouter à votre Address Book.</li>
        </ul>

        <p>
          Quand vous enregistrez une nouvelle adresse qui commence et finit comme une adresse déjà présente dans votre Address Book, Almstins demande d’abord <em>Vouliez-vous dire … ?</em> et affiche les deux adresses l’une au-dessus de l’autre, avec les caractères différents surlignés. Vous pouvez quand même l’enregistrer.
        </p>

        <p>
          Dans Almstins Agentics, quand un agent demande une adresse absente de sa liste mais qui ressemble à une adresse des listes de vos agents, la réponse est flagged et vous recevez un e-mail.
        </p>

        <p>
          Quand vous êtes connecté, le vérificateur gratuit signale aussi une adresse vérifiée qui ressemble à une adresse de votre Address Book. La comparaison se fait dans votre navigateur ; la vérification n’envoie toujours que l’adresse, jamais votre identité.
        </p>

        <p>
          Les adresses signalées sont aussi tenues à l’écart de votre Address Book, en <strong>Quarantaine</strong>. La fenêtre <strong>Détails</strong> de chaque portefeuille, sur la page Adresses, a un bouton discret <strong>Quarantaine</strong> : il reste gris quand il n’y a rien, et n’affiche un chiffre en rouge que lorsqu’une adresse ressemble à une adresse enregistrée ou à laquelle vous avez envoyé de l’argent. Il ouvre la liste de ce portefeuille, les imitations d’abord et les caractères qu’elles ont copiés en rouge, avec la raison et la date de première apparition de chaque adresse, et un lien vers la liste de tous vos portefeuilles. Pour en remettre une dans votre Address Book, utilisez <strong>Remettre dans l’Address Book</strong> : on vous demandera si vous êtes sûr, les différences vous seront montrées et vous devrez lui donner un nom, et l’entrée est marquée comme sortie de quarantaine. Vous pouvez aussi mettre vous-même une adresse en quarantaine avec <strong>En quarantaine</strong>, dans sa fenêtre de l’Address Book, sur la page Transactions ou dans les détails d’une transaction sur la page Bookkeeping. Une petite fenêtre vous demande pourquoi : choisissez une raison, ajoutez une note, ou passez les deux. Votre réponse reste dans votre compte. Ces adresses portent ☠ partout où elles apparaissent dans votre historique, et Quarantaine affiche votre raison, votre note, la date et le nom que l’adresse avait dans votre Address Book. Si vous en remettez une, ce nom est déjà rempli, et ses notes ainsi que la marque <em>Ne pas envoyer</em>, si elle l’avait, reviennent avec elle. Vos propres portefeuilles ne peuvent pas être mis en quarantaine. Sur la page Bookkeeping, « Nécessite attention » met de côté ce qui n’a envoyé rien, ou moins de 1 $, à une adresse en quarantaine, derrière une ligne <em>Afficher</em> où chaque élément reste signalé ; un vrai paiement vers une adresse en quarantaine est toujours listé.
        </p>

        <p>
          Quand une nouvelle imitation apparaît dans l'historique d'un portefeuille, vous recevez un e-mail. Il dit lequel de vos contacts l'adresse imite, dans quel portefeuille et quand elle est arrivée, et il dit d'abord si vous lui avez envoyé de l'argent. L'adresse n'est jamais dans l'e-mail, pour que personne ne la copie de là ; vous la voyez dans la Zone de danger. Les portefeuilles sont lus environ une fois par jour, cela peut donc prendre ce temps ; <strong>Synchroniser les adresses maintenant</strong>, sur la page Adresses, cherche tout de suite. Chaque imitation donne un seul e-mail, et celles qui sont déjà dans l'historique quand vous ajoutez un portefeuille n'en donnent aucun. Vous pouvez désactiver ces e-mails sur la <a href="/dashboard/alerts">page Alertes</a>. Chaque changement de ce réglage y est listé avec la connexion qui l'a fait, et vous est envoyé par e-mail. Dans Almstins Agentics, l'e-mail a son propre réglage, avec les e-mails de rapports.
        </p>

        <p>
          Ce sont des alertes, pas des verdicts : un airdrop ordinaire peut se présenter de la même façon, et rien n'est masqué, bloqué ni supprimé. La comparaison se fait avec les adresses que vous avez enregistrées vous-même et avec celles auxquelles vous avez vraiment envoyé de l'argent, et une adresse que vous avez enregistrée n'est jamais signalée. Le réflexe le plus sûr : copier une adresse depuis votre Address Book, pas depuis votre historique.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Marquer une adresse Ne pas envoyer</h2>

        <p>
          Si une adresse ne doit jamais recevoir votre argent, comme le portefeuille de paiement d'une plateforme d'échange qui vous a envoyé des cryptos mais n'est pas votre compte, cochez <strong>Ne pas envoyer ici</strong> en l'enregistrant, ou ouvrez-la et appuyez sur <strong>Marquer ne pas envoyer</strong>. Elle passe dans la Zone de danger avec une pastille Ne pas envoyer, sa fenêtre s'ouvre avec un bandeau rouge et sans code QR, et une fois connecté, le vérificateur de portefeuilles et de sites affiche un rappel rouge si vous vérifiez cette adresse exacte. La catégorie reste celle que vous avez choisie : une plateforme d'échange reste une plateforme d'échange. <strong>Retirer la marque</strong> l'enlève.
        </p>

        <p>
          La marque n'est qu'un rappel pour vous. Almstins n'envoie jamais d'argent : elle ne peut donc pas arrêter un envoi depuis votre portefeuille ou votre plateforme d'échange. Vérifiez l'adresse là-bas avant d'envoyer.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Vos étiquettes restent privées</h2>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>Une étiquette que vous sauvegardez reste uniquement dans votre compte. Les autres utilisateurs ne la voient jamais, et elle n'est jamais combinée avec les étiquettes d'autres personnes.</li>
          <li>Les noms qu'Almstins affiche pour les contrats et exchanges connus proviennent de sa propre liste, pas des étiquettes d'autres utilisateurs.</li>
        </ul>`,
  },
  {
    id: "faq-find-my-addresses",
    q: "Mon portefeuille Bitcoin utilise beaucoup d'adresses. Comment trouver les autres ?",
    a: `<p>
          La plupart des portefeuilles Bitcoin et Litecoin (Exodus, portefeuilles matériels, presque tous ceux de téléphone) créent une nouvelle adresse pour chaque réception et pour la monnaie de chaque paiement. Si vous n'avez ajouté que l'adresse partagée en premier, Almstins ne voit que celle-là : la monnaie d'un paiement se lit comme de l'argent parti, et quand une adresse de monnaie dépense plus tard, cela se lit comme de l'argent venu de nulle part. C'est de là que viennent souvent une réception orpheline dans Needs Attention ou un avoir sans historique d'acquisition dans le Dataset Health Check.
        </p>

        <p>
          <strong>Les trouver :</strong> sur la page Adresses, ouvrez les <strong>Détails</strong> d'un portefeuille. Chaque portefeuille Bitcoin ou Litecoin a une section <strong>Autres adresses</strong>. Appuyez sur <strong>Trouver mes autres adresses</strong>. Almstins lit depuis l'explorateur public, par adresse et sans connexion de portefeuille, les transactions signées par ce portefeuille, et applique deux règles :
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Dépensées ensemble (sûre)</strong> : quand votre portefeuille était une entrée d'une transaction, les mêmes clés ont signé toutes les entrées, donc les autres adresses d'entrée sont aussi les vôtres. Un CoinJoin, qui mélange des inconnus à dessein, est ignoré.</li>
          <li><strong>Ressemble à de la monnaie (probable)</strong> : une sortie d'un paiement que vous avez fait, vers une toute nouvelle adresse du même type que vos entrées, et qui n'est pas le montant rond, est probablement votre monnaie.</li>
        </ul>

        <p>
          Chaque adresse trouvée est lue de la même façon, jusqu'à quatre étapes, 60 adresses et 150 appels à l'explorateur par recherche ; un long historique peut demander Continuer la recherche. La liste montre chaque adresse avec la règle et la transaction qui l'a trouvée, pour que vous la vérifiiez sur un explorateur. <strong>Rien n'est ajouté tant que vous n'appuyez pas sur Ajouter comme mon portefeuille.</strong> Une adresse ajoutée devient un tin du Vault, avec son propre historique, et le rapprochement des transferts et Needs Attention la prennent en compte. Pas à moi empêche une suggestion de revenir.
        </p>

        <p>
          <strong>La limite de tins tient.</strong> Chercher est gratuit dans tous les forfaits. Ajouter passe par la même limite que la boîte Add Asset du Vault : à la limite de votre forfait l'adresse n'est pas ajoutée, une fenêtre le dit, et le Vault garde un rappel jusqu'à ce que vous l'ajoutiez après un changement de forfait, l'écartiez ou fermiez le rappel.
        </p>

        <p>
          <strong>Ce qu'elle ne peut pas trouver :</strong> une adresse de réception qui n'a jamais dépensé ni reçu de monnaie. Ajoutez-les à la main. Une adresse étiquetée comme exchange arrête la recherche. La recherche ne lit que des transactions signées par vos propres portefeuilles, et ne le dit qu'à vous.
        </p>`,
  },
  {
    id: "faq-recognized-tokens",
    q: "Quels tokens sont automatiquement tarifés et reconnus ?",
    a: `<p>
          Almstins maintient une liste de tokens connus et vérifiés. Les tokens sur cette liste obtiennent un prix en direct, apparaissent correctement dans vos pages Vault et Bookkeeping, et ne sont jamais signalés comme spam potentiel — quelle que soit la wallet dans laquelle ils apparaissent.
        </p>

        <p><strong>Tokens actuellement reconnus :</strong></p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem; columns: 2;">
          <li><strong>BTC</strong> — Bitcoin</li>
          <li><strong>ETH</strong> — Ethereum</li>
          <li><strong>WETH</strong> — Wrapped Ether</li>
          <li><strong>WBTC</strong> — Wrapped Bitcoin</li>
          <li><strong>USDC</strong> — USD Coin</li>
          <li><strong>USDT</strong> — Tether</li>
          <li><strong>SOL</strong> — Solana</li>
          <li><strong>BNB</strong> — BNB</li>
          <li><strong>XRP</strong> — XRP</li>
          <li><strong>ADA</strong> — Cardano</li>
          <li><strong>LINK</strong> — Chainlink</li>
          <li><strong>XLM</strong> — Stellar</li>
          <li><strong>ZEC</strong> — Zcash</li>
          <li><strong>SUI</strong> — Sui</li>
          <li><strong>AVAX</strong> — Avalanche</li>
          <li><strong>WAVAX</strong> — Wrapped AVAX</li>
          <li><strong>SAVAX</strong> — Staked AVAX</li>
          <li><strong>POL / MATIC</strong> — Polygon</li>
          <li><strong>AAVE</strong> — Aave</li>
          <li><strong>ARB</strong> — Arbitrum</li>
          <li><strong>STETH</strong> — Lido Staked ETH</li>
          <li><strong>WSTETH</strong> — Wrapped stETH</li>
          <li><strong>QUICK</strong> — QuickSwap</li>
        </ul>

        <p>
          Les variantes wrapped et bridged (WETH, WBTC, WAVAX, etc.) sont automatiquement mappées à leur actif sous-jacent pour la tarification — vos tokens wrapped affichent donc la valeur de marché correcte sans aucune configuration manuelle.
        </p>

        <p style="background: rgba(167,139,250,0.08); border: 1px solid rgba(167,139,250,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 0.5rem;">
          <strong>Vous ne voyez pas votre token ?</strong> Tout token ne figurant pas sur cette liste apparaîtra sans prix dans votre Vault. C'est intentionnel — les contrats non vérifiés sont un vecteur courant pour les airdrops de spam. Si vous détenez un token légitime manquant, utilisez l'option <em>Flag for Support</em> et il sera examiné pour ajout.
        </p>`,
  },
  {
    id: "faq-wallet-total-aave",
    q: "Pourquoi mon application de wallet affiche-t-elle un total différent de celui du coffre ?",
    a: `<p>
          C'est souvent à cause d'Aave. Quand vous déposez une crypto sur Aave, votre wallet reçoit un jeton qui représente ce dépôt, et beaucoup d'applications le comptent comme s'il s'agissait de la crypto elle-même. Si vous avez aussi emprunté contre ce dépôt, l'application ne soustrait pas toujours la dette : son total paraît alors plus élevé que ce qui vous resterait après remboursement.
        </p>

        <p>
          Le coffre sépare les deux. Le tin du wallet compte les cryptos que l'adresse détient directement. Le tin voisin montre vos dépôts Aave, votre prêt et votre health factor. Pour un wallet qui a de l'argent sur Aave, une ligne au-dessus des deux fait le compte : les cryptos du wallet, plus les dépôts Aave, moins le prêt.
        </p>

        <p>
          Si un montant Aave n'a pas de prix, la ligne indique que le total est incomplet. Ce total concerne un seul wallet ; la tuile Portefeuille les additionne tous.
        </p>`,
  },
  {
    id: "faq-health-alerts",
    q: "Comment fonctionnent les alertes de health factor Aave ?",
    a: `<p>
          Si vous avez un prêt Aave actif, votre <strong>health factor</strong> est le chiffre le plus important à surveiller. Il mesure à quel point votre collatéral couvre votre dette en toute sécurité. Lorsqu'il descend trop près de 1,0, Aave peut liquider votre collatéral pour rembourser le prêt — ce qui se produit généralement à un mauvais prix pour vous.
        </p>

        <p>
          Almstins vérifie votre health factor toutes les 15 minutes, chaque minute lorsqu'il est à 0,2 ou moins du seuil que vous définissez, et toutes les 30 minutes tant qu'il est à 2,0 ou plus. Il vous envoie un e-mail lorsqu'il franchit ce seuil, au plus un toutes les 4 heures par portefeuille. Vous choisissez :
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Direction</strong> — alerte lorsque le health factor tombe <em>en dessous</em> de votre seuil (le plus courant) ou monte <em>au-dessus</em> de celui-ci.</li>
          <li><strong>Seuil</strong> — le chiffre qui déclenche l'alerte. Une valeur de 1,5 est un niveau d'alerte précoce raisonnable ; beaucoup de personnes fixent une seconde alerte à 1,2 comme avertissement final.</li>
        </ul>

        <p>
          Pour définir une alerte, ouvrez n'importe quelle position DeFi Aave sur votre page Vault et cliquez sur la pastille <strong>🔔 Set Alert</strong> à côté de votre health factor. Une fois active, la pastille devient jaune et affiche votre paramètre actuel — par exemple, <strong>🔔 HF &lt; 1.5</strong>.
        </p>

        <p>
          Les alertes sont envoyées à votre <strong>e-mail d'alerte</strong>, qui peut être différent de l'e-mail de connexion de votre compte. Vous pouvez le définir ou le modifier dans le menu <strong>Account</strong> en haut de n'importe quelle page. Si aucun e-mail d'alerte n'est défini, la pastille vous invitera à en ajouter un avant que l'alerte puisse se déclencher.
        </p>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>Limite de fréquence :</strong> Pour éviter de saturer votre boîte de réception, les alertes sont envoyées au maximum une fois toutes les 4 heures par wallet, même si votre health factor reste en dessous du seuil pendant tout ce temps. Une fois la situation résolue et le health factor rétabli, le compteur se réinitialise.
        </p>`,
  },
  {
    id: "faq-reconciliation-delta",
    q: "Pourquoi ma réconciliation mensuelle affiche-t-elle un delta même quand rien n'a mal tourné ?",
    a: `<p>
          Le livre de comptes mensuel fonctionne en <strong>montants en dollars</strong> — le solde d'ouverture, les entrées, les sorties et le solde de clôture sont tous en USD. Cela signifie que même un mois parfaitement propre avec zéro transaction manquante affichera un delta, car la valeur en dollars de vos pièces change avec le marché chaque jour.
        </p>

        <p>
          <strong>Exemple :</strong> Vous ouvrez janvier avec $10 000 en Bitcoin. Vous n'achetez rien, ne vendez rien et ne déplacez rien. Mais Bitcoin monte de 20% pendant le mois. Votre solde de clôture est $12 000. La formule du livre de comptes dit :
        </p>

        <blockquote style="background: rgba(255,255,255,0.05); border-left: 3px solid #e8a020; padding: 0.75rem 1rem; margin: 0.75rem 0; border-radius: 0 8px 8px 0;">
          Clôture attendue = $10 000 + $0 − $0 = $10 000<br />
          Clôture réelle = $12 000<br />
          Delta = +$2 000
        </blockquote>

        <p>
          Ce delta de $2 000 n'est pas un problème. C'est une appréciation non réalisée — exactement ce que vous souhaitez voir. Le livre de comptes basé en dollars ne peut pas faire la distinction entre "des pièces sont apparues de nulle part" et "les pièces que vous aviez déjà ont pris de la valeur."
        </p>

        <p>
          <strong>La bonne façon de vérifier les données manquantes est de compter les pièces, pas les dollars.</strong>
        </p>

        <p>
          Si vous déteniez 0,10 BTC au début du mois, n'avez rien acheté, rien vendu, et détenez toujours 0,10 BTC à la fin — les livres s'équilibrent parfaitement quel que soit le prix. Une réconciliation en quantité de pièces est immunisée contre les mouvements du marché car le prix n'affecte pas le nombre de pièces que vous possédez.
        </p>

        <p>
          <strong>Comment utiliser cela en pratique :</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>Un <strong>delta en dollars</strong> lors d'un mois calme est presque toujours une appréciation ou dépréciation de prix. Normal.</li>
          <li>Une <strong>divergence du comptage de pièces</strong> — où votre quantité attendue et votre quantité réelle ne correspondent pas — signifie toujours que quelque chose manque : une transaction n'a pas été importée, un transfert a perdu un côté, ou un exchange n'est pas encore connecté.</li>
          <li>La <strong>vue Reconciliation</strong> sur la page Bookkeeping fonctionne en quantités de pièces exactement pour cette raison. Utilisez-la pour trouver les lacunes de données. Utilisez le livre de comptes mensuel pour voir les tendances de flux de trésorerie dans le temps.</li>
          <li>Si votre delta en dollars est important et <em>négatif</em> lors d'un mois où les prix étaient stables ou en hausse, cela vaut la peine d'être investigué — cela suggère que des pièces ont quitté votre portefeuille sans enregistrement de transaction correspondant.</li>
        </ul>

        <p>
          Le livre de comptes mensuel suit également séparément les <strong>moitiés de transferts non rapprochées</strong> — des transactions classifiées comme transferts qui n'ont pas de contrepartie correspondante dans vos données. Celles-ci sont signalées avec un avertissement et décomposées par actif afin que vous puissiez retracer exactement quelle transaction a disparu.
        </p>`,
  },
  {
    id: "faq-wallet-error",
    q: "Un tin de wallet affiche une erreur et un ref code — qu'est-ce que cela signifie ?",
    a: `<p>
          L'application n'a pas pu récupérer les données de solde pour ce wallet — généralement un problème réseau ou de service temporaire. Nous ne pouvons pas confirmer votre solde actuel jusqu'à ce que la connexion soit rétablie. Utilisez Try again, ou consultez directement un block explorer pour une confirmation en temps réel.
        </p>

        <p>
          <strong>Ce qu'est le ref code :</strong><br />
          Le code court que vous voyez (par exemple <code style="font-size: 0.85em; background: rgba(255,255,255,0.08); padding: 0.1rem 0.4rem; border-radius: 4px;">FA5B-1K2M9</code>) est un ID d'incident unique généré au moment où l'erreur s'est produite. Il encode quel wallet a échoué et quand, de sorte que si vous contactez le support, nous pouvons trouver l'échec exact dans les logs sans avoir à vous poser une douzaine de questions.
        </p>

        <p>
          <strong>Que faire en premier — réessayez :</strong><br />
          Cliquez sur le bouton <strong>Try again</strong> directement dans le tin. La plupart des erreurs sont transitoires (l'API en amont était brièvement inaccessible) et se résolvent à la prochaine tentative. Si le solde se charge avec succès, vous avez terminé.
        </p>

        <p>
          <strong>Si l'erreur persiste :</strong><br />
          Une alerte a déjà été envoyée automatiquement — vous n'avez pas besoin de la signaler manuellement. Si vous souhaitez faire un suivi, envoyez un e-mail à <a href="mailto:hello@almstins.com">hello@almstins.com</a> et incluez le ref code. Ce code est le moyen le plus rapide de retracer exactement ce qui a échoué.
        </p>

        <p style="background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>Remarque :</strong> Le ref code est sélectionnable en un clic — appuyez dessus ou cliquez une fois pour surligner l'intégralité du code, puis copiez-le avant de nous contacter.
        </p>`,
  },
  {
    id: "faq-standing-approvals",
    q: "Que sont les autorisations en vigueur, et comment les vérifier ?",
    a: `<p>
          Une autorisation est une permission que vous avez donnée à un contrat de déplacer vos tokens ou vos NFTs, en général la première fois que vous avez utilisé un site : un swap, une mise en vente sur une marketplace, une application de prêt. La plupart des autorisations n'ont pas de date de fin. Elles continuent de fonctionner après que vous avez cessé d'utiliser le site, et si ce contrat est piraté plus tard, l'attaquant peut utiliser votre autorisation pour prendre ce qu'elle couvre sans nouvelle signature de votre part.
        </p>

        <p>
          <strong>Vérifier :</strong> sur la page Adresses, ouvrez les <strong>Détails</strong> d'un portefeuille. Chaque portefeuille Ethereum, Polygon, Avalanche ou Arbitrum a une section <strong>Autorisations</strong>. Appuyez sur <strong>Vérifier les autorisations</strong>. Almstins lit les autorisations inscrites sur la chaîne pour cette adresse, puis demande à chaque contrat de token si l'autorisation tient toujours. Aucune connexion de portefeuille, rien à signer. Un portefeuille très actif peut prendre un moment ; la liste se complète à mesure que chaque réseau se termine.
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>À révoquer d’abord</strong> : un montant illimité ou toute une collection de NFTs, un contrat sans transaction depuis 12 mois ou plus, ou un contrat signalé par les sources du vérificateur de portefeuille.</li>
          <li><strong>Toujours un risque</strong> : aucun de ces signalements ne s'applique. Chacune permet toujours au contrat de prendre ce qu'elle couvre jusqu'à ce que vous l'annuliez.</li>
          <li><strong>Vérification impossible</strong> : une autorisation trouvée par Almstins dont l'état actuel n'a pas pu être lu. Consultez-la sur revoke.cash.</li>
        </ul>

        <p>Aucune autorisation n'est jamais présentée comme sûre.</p>

        <p>
          <strong>Annuler :</strong> chaque autorisation renvoie vers revoke.cash pour ce portefeuille sur ce réseau, et vers le Token Approval Checker de l'explorateur. L'annulation demande une signature dans votre propre portefeuille et de petits frais de réseau. Almstins ne vous demande jamais de signer quoi que ce soit.
        </p>

        <p>
          <strong>Ce qu'aucun outil ne peut voir :</strong> un permit, une signature Permit2 ou une mise en vente de NFT que vous avez signé et que personne n'a encore utilisé. Il n'est pas sur la chaîne avant d'être utilisé, donc ni Almstins ni revoke.cash ne peuvent le lister. La liste correspond à l'heure affichée en haut ; l'onglet <strong>Comment ça marche</strong> donne les détails.
        </p>`,
  },
  {
    id: "faq-delegation",
    q: "Qu'est-ce qu'une délégation (EIP-7702), et comment vérifier si j'en ai une ?",
    a: `<p>
          Une délégation fait exécuter à un portefeuille le code d'un contrat. Depuis la mise à jour d'Ethereum de 2025, un portefeuille peut signer une seule autorisation qui fait pointer son adresse vers un contrat ; dès lors, un appel ou un paiement vers le portefeuille exécute le code de ce contrat. Les applications de portefeuille s'en servent pour transformer un portefeuille ordinaire en compte intelligent. Les drainers s'en servent aussi : un portefeuille délégué à un contrat balayeur perd tout ce qui lui arrive. Une autorisation couvre un token, alors qu'une délégation atteint tout ce que le portefeuille détient sur ce réseau.
        </p>

        <p>
          <strong>Sur vos propres portefeuilles :</strong> la section <strong>Autorisations</strong> de chaque portefeuille Ethereum, Polygon, Avalanche ou Arbitrum la lit dans la même vérification. Une délégation trouvée est listée au-dessus des autorisations, avec le contrat vers lequel elle pointe. Elle va dans <strong>À révoquer d’abord</strong> quand les sources du vérificateur de portefeuille signalent ce contrat, et elle est présentée comme un risque dans tous les cas. Aucune délégation n'est jamais présentée comme sûre.
        </p>

        <p>
          <strong>Sur n'importe quelle adresse :</strong> le vérificateur de portefeuilles et de sites affiche un avis quand l'adresse que vous vérifiez a une délégation. L'avis nomme le contrat et dit si les sources du vérificateur le signalent, et l'onglet Activité liste les réseaux qui ont été lus. C'est un fait sur l'adresse, pas une partie du résultat.
        </p>

        <p>
          <strong>La retirer :</strong> utilisez l'application de portefeuille qui l'a mise en place et revenez à un compte standard. Cela demande une signature dans votre propre portefeuille ; Almstins ne vous demande jamais de signer quoi que ce soit. Si vous ne l'avez pas mise en place, considérez la clé du portefeuille comme exposée. Retirer la délégation n'y change rien : déplacez ce que vous pouvez vers un nouveau portefeuille créé par vous et cessez d'utiliser l'ancien.
        </p>

        <p>
          <strong>Ce qu'aucun outil ne peut voir :</strong> une autorisation que vous avez signée et que personne n'a encore soumise. Elle n'est pas sur la chaîne avant d'être utilisée. Une délégation se fixe par réseau, et Almstins lit Ethereum, Polygon, Arbitrum et Avalanche. Quand un réseau ne peut pas être lu, la page le dit et ne l'affiche jamais comme « aucune ».
        </p>`,
  },
  {
    id: "faq-wallet-warnings",
    q: "Pourquoi un de mes portefeuilles me dit-il de ne pas encore y envoyer de fonds ?",
    a: `<p>
          Parce qu'Almstins a trouvé un risque de sécurité sur ce portefeuille, et que les fonds que vous y envoyez pourraient être perdus. L'avertissement dit quel est le risque et quoi faire. Sur la page Adresses, le portefeuille est bordé de rouge, et sa fenêtre <strong>Détails</strong> s'ouvre sur l'avertissement, au-dessus de l'adresse. Une fois connecté, vous le voyez aussi dans le vérificateur de portefeuilles et de sites quand vous vérifiez un de vos propres portefeuilles. Si le portefeuille contient des fonds en ce moment, l'avertissement est aussi en haut de votre Coffre, avec le montant, jusqu'à ce que le risque disparaisse.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Rouge : à corriger en premier</h2>

        <p>
          <strong>Le portefeuille exécute le code d'un contrat signalé.</strong> Les fonds que vous y envoyez pourraient être pris dès leur arrivée. Retirez d'abord la délégation dans votre propre application de portefeuille, ou utilisez un autre portefeuille. <strong>Un contrat signalé a une autorisation.</strong> Il peut encore prendre les jetons autorisés. Annulez-la sur revoke.cash. <strong>Vous nous avez dit qu'un ancien portefeuille Bitcoin ou Litecoin a été créé sur un site web ou dans un navigateur.</strong> Une partie de ces logiciels créait des clés qu'on peut deviner. Créez un nouveau portefeuille et transférez-y les fonds.
        </p>

        <p>
          Tant qu'un portefeuille a un avertissement rouge, son code QR et le bouton Copier restent masqués dans l'Address Book jusqu'à ce que vous appuyiez sur <strong>Afficher quand même</strong>.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Orange : à corriger quand cela vous convient</h2>

        <p>
          Les autorisations à annuler en premier dont personne n'a signalé le contrat, et les adresses Bitcoin ou Litecoin dont la clé publique est déjà sur la chaîne alors qu'elles contiennent encore des fonds. Une clé publique apparaît une fois que vous avez dépensé depuis une adresse, et dès le départ pour celles qui commencent par bc1p ou ltc1p. Aucune méthode publique ne permet de s'en servir pour prendre des fonds. Si l'on en trouve une un jour, les adresses comme celles-ci seraient exposées en premier. L'orange ne masque jamais le code QR : quand vous appuyez sur <strong>QR</strong>, le code vient en premier et l'avertissement est en dessous, avec sa liste fermée jusqu'à ce que vous appuyiez sur <strong>Afficher la liste</strong>. L'étiquette orange sur la carte du portefeuille dit de quoi il s'agit, par exemple <strong>3 autorisations à annuler</strong> ou <strong>Clé publique visible</strong>. Survolez-la pour voir qui détient chaque autorisation, ou ouvrez les <strong>Détails</strong> pour la liste complète : le nom public du contrat (ou son adresse s'il n'en a pas), ce qu'il peut prendre et sur quel réseau, pourquoi l'annuler en premier et quand elle a été donnée. Le nom est celui du contrat, jamais celui d'une personne.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">La question sur les anciens portefeuilles</h2>

        <p>
          Si un portefeuille Bitcoin ou Litecoin a été utilisé pour la première fois avant 2016, Almstins demande s'il a été créé sur un site web ou dans un navigateur. L'adresse ne montre pas comment il a été créé, vous seul pouvez donc le dire. Tant que vous n'avez pas répondu, le portefeuille indique que personne ne l'a vérifié. Vous pouvez changer votre réponse plus tard.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">La fréquence des vérifications</h2>

        <p>
          Sur Ethereum, Polygon, Arbitrum et Avalanche, Almstins cherche une délégation environ une fois par jour et lit vos autorisations environ une fois par semaine. Si vous n'avez pas utilisé Almstins depuis 30 jours, les deux deviennent hebdomadaires. Le bouton de vérification des autorisations reste immédiat. Les avertissements Bitcoin et Litecoin viennent du solde et de l'historique qu'Almstins lit déjà. Solana, Sui, Tron et XPR Network n'ont pas de vérification de ce type, et le portefeuille l'indique. Si un réseau ne répond pas, le portefeuille dit lequel, et un avertissement antérieur reste jusqu'à ce qu'une vérification complète le retire.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">L'e-mail</h2>

        <p>
          Vous recevez un e-mail pour chaque contrat signalé sur un portefeuille qui contient des fonds. Votre propre réponse sur un ancien portefeuille n'en envoie aucun. Désactivez les e-mails sur la page <strong>Alertes</strong>, sous <em>Avertissements de sécurité sur vos portefeuilles</em>. Les avertissements sur les pages restent.
        </p>

        <p>
          L'absence d'avertissement ne veut pas dire qu'il n'y a aucun risque : ces vérifications cherchent quelques risques connus. Almstins lit seulement des données publiques et ce que vous lui dites. Il ne peut pas arrêter un transfert, et il ne vous demande jamais vos clés, vos mots de récupération ni une signature.
        </p>`,
  },
  {
    id: "faq-bitcoin-address-format",
    q: "Almstins repère-t-il une adresse Bitcoin mal saisie ?",
    a: `<p>
          Les adresses Bitcoin et Litecoin qui commencent par bc1 ou ltc1 portent une somme de contrôle : presque toute faute de frappe fait échouer l'adresse. Partout où vous saisissez une de ces adresses, Almstins lit sa somme de contrôle, sa version et sa longueur.
        </p>

        <p>
          <strong>Dans le vérificateur de portefeuilles et de sites et sur Scannez avant de payer :</strong> un avertissement rouge apparaît au-dessus du résultat quand l'adresse contient une faute de frappe, quand ce n'est pas une adresse valide même si elle en a l'air, ou quand son format permet à n'importe qui de prendre les fonds envoyés, sans clé. Ce dernier cas est une adresse bc1p dont les données ne font pas les 32 octets qu'exige Taproot ; les règles de Bitcoin laissent une telle sortie ouverte à tous. Une version que Bitcoin n'utilise pas encore reçoit plutôt un avis orange. L'avertissement vient de l'adresse seule et ne change pas le score d'arnaque.
        </p>

        <p>
          <strong>Dans Verify :</strong> une entreprise ne peut pas enregistrer une adresse qui présente l'un de ces trois problèmes, et le formulaire affiche l'avertissement pendant que vous collez. La vérification « Vérifier une affiche » du tableau de bord affiche le même avertissement quand vous scannez ou collez une adresse tirée de l'une de vos propres affiches. Un agent de paiement qui appelle l'API de vérification reçoit le résultat dans un champ <code>addressFormat</code>.
        </p>

        <p>
          <strong>En ajoutant un portefeuille :</strong> les trois mêmes cas sont refusés, ainsi qu'une version que Bitcoin n'utilise pas encore, puisqu'aucun portefeuille ne crée ces adresses aujourd'hui.
        </p>

        <p>
          Une adresse valide qui appartient à quelqu'un d'autre passe quand même : la somme de contrôle montre que l'adresse est bien formée, pas que c'est la bonne. Comparez-la avec la source avant d'envoyer. Les adresses qui commencent par 1 ou 3 ont leur propre somme de contrôle, qu'Almstins vérifiait déjà.
        </p>`,
  },
  {
    id: "faq-agent-list-changes",
    q: "Comment changer une adresse que mon agent IA peut payer, et qu'est-ce qui est consigné ?",
    a: `<p>
          Dans Almstins Agentics, ouvrez la page de l'agent, trouvez l'adresse dans sa liste et appuyez sur <strong>Change address</strong> (Agentics est en anglais). Collez la nouvelle adresse, dites comment vous l'avez confirmée et écrivez une courte raison. L'ancienne adresse sort de la liste et la nouvelle y entre en une seule étape. Le réseau et l'étiquette restent, et le changement n'utilise pas une autre place de votre forfait. Nous vérifions la nouvelle adresse comme une adresse que vous ajoutez. Si une vérification la signale, le changement se fait quand même et la nouvelle adresse est marquée flagged, pour qu'une personne la regarde avant tout envoi.
        </p>

        <p>
          <strong>Confirmez-la d'abord.</strong> Un message qui dit « nous avons un nouveau portefeuille » est une façon courante de voler un paiement. Appelez un numéro que vous aviez déjà, ou demandez en personne. N'utilisez pas les coordonnées du message. Si vous ne l'avez pas confirmée, choisissez <strong>Not confirmed</strong> et le registre le dira.
        </p>

        <p>
          <strong>Ce qui est consigné.</strong> Le registre de l'agent reçoit une ligne avec les deux adresses, l'heure en UTC, l'e-mail de la connexion qui a fait le changement, la façon dont la nouvelle adresse a été confirmée, la raison et ce que nos vérifications ont dit. L'ajout et le retrait d'une adresse donnent aussi une ligne, de même qu'une adresse que nos vérifications signalent. Personne ne peut modifier ni supprimer une ligne tant que le compte existe ; ne mettez donc pas de détails privés dans la raison. En cas d'erreur, corrigez-la par un autre changement.
        </p>

        <p>
          <strong>Ce que cela ne montre pas.</strong> Une ligne nomme la connexion, pas la personne qui l'a utilisée, et elle ne prouve pas que le changement était juste. Les adresses ajoutées ou retirées avant le début de ce registre, en décembre 2026, n'ont que leurs dates. Ces lignes sont sur la page de l'agent et ne sont pas encore dans le fichier signé, le CSV ni les rapports.
        </p>`,
  },
  {
    id: "faq-tron-checks",
    q: "Que vérifiez-vous sur une adresse Tron, et mon agent IA peut-il en payer une ?",
    a: `<p>
          <strong>Dans le vérificateur de portefeuilles et de sites</strong>, une adresse Tron est comparée à la liste des sanctions et à la liste des adresses gelées par Tether, la société qui émet l'USDT. Si Tether a gelé une adresse, les USDT qui s'y trouvent ne peuvent plus bouger, et cela inclurait tout USDT que vous enverriez. Le contrat de Tether ne dit pas pourquoi il l'a gelée.
        </p>

        <p>
          <strong>Dans Almstins Agentics</strong>, une adresse Tron peut figurer sur la liste approuvée d'un agent. Elle reçoit ces deux vérifications, et nous cherchons dans Almstins Verify si un site web répond d'elle. Si l'une des trois ne peut pas se faire, le résultat est <strong>Limited</strong>. Si les trois ont eu lieu sans rien trouver, il affiche <strong>Pass, fewer checks</strong> (passe, avec moins de vérifications), car aucun service anti-arnaque que nous utilisons ne couvre Tron. La requête de votre agent dit la même chose. Agentics est en anglais.
        </p>

        <p>
          <strong>Ce qui peut passer au travers.</strong> La liste de Tether ne contient que les adresses sur lesquelles il a déjà agi. Une adresse d'arnaque toute neuve n'y sera pas, et nous ne la repérerons que si elle ressemble à une adresse des listes de vos agents. Confirmez l'adresse avec la personne que vous payez, par un contact que vous aviez déjà.
        </p>

        <p>
          <strong>Copiez-la telle quelle.</strong> Une adresse Tron commence par T et ses majuscules en font partie. Si elle contient une erreur ou a été passée en minuscules, elle est refusée. Le portefeuille Tron d'un agent ne peut pas être ajouté, car Agentics ne surveille pas encore les portefeuilles Tron.
        </p>`,
  },
  {
    id: "faq-website-check-colors",
    q: "Que signifient le rouge, le jaune et le vert quand je vérifie un site web ?",
    a: `<p>
          <strong>Rouge</strong> signifie qu’au moins une des sources consultées a signalé le site. <strong>Vert</strong> signifie qu’aucune ne l’a encore fait. Cela ne veut pas dire que le site est sûr : les listes couvrent surtout le phishing, c’est-à-dire les fausses copies de vrais sites, et une arnaque à l’investissement qui a son propre nom et son propre site en est souvent absente.
        </p>

        <p>
          <strong>Jaune</strong> signifie que nous ne pouvons pas valider le site, et le titre dit pourquoi. Une source a émis un avertissement, le site a moins de six mois, une source n’a pas répondu, ou personne ne l’a encore analysé. Si seules une ou deux sociétés de sécurité l’ont signalé, c’est peut-être une erreur, mais prenez-le comme un avertissement. Ne connectez pas de portefeuille et n’envoyez pas d’argent avant d’avoir vérifié le site autrement.
        </p>

        <p>
          <strong>L’âge.</strong> Chaque réponse indique quand le nom du site a été enregistré, si son registre publie la date. Un nom plus ancien n’écarte rien, car les noms se revendent et se réutilisent.
        </p>

        <p>
          <strong>Les régulateurs.</strong> Chaque réponse comporte un lien vers I-SCAN, la liste publique où les régulateurs financiers partagent leurs alertes, avec le nom du site déjà saisi. Nous ne lisons pas cette liste nous-mêmes : ouvrez-la avant d’investir. Une alerte peut signaler une arnaque, ou seulement une société sans licence dans ce pays.
        </p>`,
  },
];
