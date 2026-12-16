# Suivi des référencements en apprentissage — widget Grist

Vue « accordéon » du document Grist *Suivi_formations_apprentissage* (SAIO Bordeaux) :
une ligne par formation demandée, regroupées par établissement, avec les 6 étapes
(mail reçu → lien envoyé → fiche reçue → UAI → RNCP → publiée) et la prochaine action à faire.

Adresse du widget : https://brunomauneau-dev.github.io/suivi-apprentissage/

Dans Grist : Ajouter → Ajouter une page → Widget personnalisé → URL personnalisée → coller l'adresse,
données : table *Fiches*, accès : **accès complet au document**.

Hors de Grist, la page s'affiche en mode démonstration (données fictives).

## Manuel

Manuel d'utilisation et guide de portage vers une autre académie : [`docs/manuel.pdf`](docs/manuel.pdf)
(captures du mode démonstration, données fictives).

## Export PDF

Le bouton « ⤓ PDF » (à côté de la recherche) télécharge le tableau de l'onglet affiché en A4 paysage,
avec le filtre et la recherche en cours, regroupé par établissement :
- *Nouvelles demandes* : les 7 étapes, la prochaine action et la dernière note ;
- *Formations déjà ouvertes* : formation retrouvée dans l'export, diplôme, session de rentrée, statut, dernière note ;
- *Contrôle d'affichage* : état, date du contrôle, critères, mail envoyé, commentaire.

Dans les trois onglets, un bandeau « Vigilance » sous l'établissement liste ses formations fermées sur Parcoursup
(rouge si une formation suivie est elle-même fermée, orange sinon), et la formation fermée porte la mention « FERMÉE SUR PARCOURSUP ».

Bibliothèques jsPDF et jsPDF-AutoTable dans `lib/` (licence MIT), chargées au premier export seulement.

## Demande d'une formation déjà ouverte

Une nouvelle demande dont l'intitulé correspond à une formation du même établissement dans l'onglet « Formations déjà ouvertes »
(tous les mots utiles de l'intitulé demandé s'y retrouvent ; « BTS », « Titre professionnel », « Bac +2 »… sont ignorés)
passe en « À faire au SAIO — Vérifier : déjà ouverte en 2025-2026 » (année scolaire de la campagne d'ouverture : d'après la date
de publication, sinon la campagne précédente), tant que la fiche n'est pas reçue.
Sous son nom : le n° Parcoursup de la formation ouverte et « voir » ; le menu ⋯ de la ligne propose « Ce n'est pas la formation
déjà ouverte » (colonne Suivi.Deja_ouverte = NON, créée automatiquement) et « Supprimer la formation ».
Le bouton « ✓ Vérifiée » (prochaine action) confirme que c'est bien la formation déjà ouverte : la demande sort des « à faire »
(Deja_ouverte = OUI, « annuler » pour revenir en arrière) et reste visible avec le filtre « Tous », pastille « déjà ouverte ». La fiche n'est pas proposée à l'envoi par mail pour ces demandes.
La fenêtre « + Nouvelle demande » le signale aussi pendant la saisie.
Une demande dont la formation de l'export (retrouvée depuis la fiche ou choisie) est déjà rattachée à une formation déjà ouverte
est signalée de la même façon, « même formation de l'export » : c'est une preuve plus sûre qu'un intitulé proche.
Partout (fiche, « Retrouver », rapprochement par établissement), une formation de l'export rattachée à plusieurs lignes du suivi
est signalée avec ces lignes et la conduite à tenir.

## Retrouver les formations dans l'export

Dans la fenêtre « Retrouver dans l'export », la proposition dont l'intitulé contient tous les mots utiles de la formation est marquée
« le plus probable » (en tête, mots concordants en gras). Les abréviations courantes (MCO, NDRC, GPME, GTLA, SAM, CG, SIO, CI…) sont
comprises partout où les intitulés sont comparés. Onglet « Formations déjà ouvertes » : « Rapprocher les N formations » sur un
établissement ouvre un seul écran, une ligne par formation à retrouver, la proposition la plus probable présélectionnée (★) ;
on corrige ce qui est faux, puis on valide tout d'un coup.
Site et type de diplôme : quand le site de la formation (champ Lieu, ou précision finale de l'intitulé) cite une ville de l'export
différente, ou que le type de diplôme diffère (BTS, titre pro, ingénieur, bachelor…), la proposition est écartée : fin de liste,
jamais « le plus probable » ni rapprochée automatiquement. Les listes commencent par la ville et regroupent « même site »,
« autres propositions » et « écartées ». Pour des intitulés très différents (écoles d'ingénieurs…), les formations du même
organisme et du même type de diplôme sont aussi proposées. Les rapprochements déjà enregistrés qui posent question (site
différent, diplôme différent, même formation de l'export qu'une autre formation déjà ouverte) sont signalés « à revoir »,
avec un filtre « Rapprochements à revoir » et la mention dans le PDF.
Indices : sous chaque proposition, des pastilles ✓ / ≈ / ✗ disent ce qui concorde ou non (type de diplôme, site, mots de
l'intitulé, « même organisme (UAI / SIRET) que l'établissement » quand cet UAI ou ce SIRET figure sur la fiche d'une nouvelle
demande du même établissement ou sur une de ses formations déjà rattachées à l'export (bon organisme, l'intitulé reste à
vérifier), session à la rentrée ; « même RNCP qu'une demande » et
« autre organisme » sont de simples informations). Les SIRET / UAI des fiches reçues pour les nouvelles demandes du même
établissement servent d'indice pour ses formations déjà ouvertes : leurs formations de l'export sont proposées en premier.
Les propositions sont classées par indices concordants. Un organisme au nom proche (« THETA FORMATION CONTINUE » pour
« ECOLE THETA ») n'est proposé que si tout l'intitulé concorde, et jamais rapproché automatiquement. Dans l'écran par
établissement, « comparer les propositions ▸ » déplie toutes les propositions d'une ligne avec leurs indices et un bouton « choisir ».

## Lexique

Mêmes mots partout (pastilles, tuiles, filtres, panneaux, PDF) :
- **À faire au SAIO** : une action du SAIO est attendue (nouvelles demandes) ;
- **En attente** : l'établissement doit agir (fiche à remplir, UAI / RNCP ou Carif-Oref à corriger) ;
- **Publiable** : tous les contrôles sont bons. Nouvelle demande : il reste à publier au catalogue national.
  Formation déjà ouverte : publiée automatiquement si les informations sont à jour dans Rafael (Cap Métiers) ;
- **Publiée** : case Catalogue cochée ;
- **Non publiable** : décision du SAIO, avec son motif (nouvelle demande ou formation déjà ouverte) ;
- **Bloquée · Rafael** : formation déjà ouverte absente de l'export ou à mettre à jour dans Rafael (dates, diplôme) ;
- **À retrouver** : formation déjà ouverte pas encore rapprochée de l'export ; le bouton est toujours « Retrouver ».

Même code couleur partout : vert à contour = publiable, vert plein = publiée. L'année d'ouverture s'écrit toujours en année
scolaire de campagne (« Ouverte en 2025-2026 sur Parcoursup »).

## Écran

- Chiffres clés sous les onglets ; « + Nouvelle demande », « Fermetures » et « PDF » dans l'en-tête ; légende des couleurs sous les filtres.
- Nouvelles demandes : une frise de 7 points par formation (vert fait, orange en cours, rouge à corriger, gris à venir ; un clic ouvre
  l'étape) et l'étape en cours en toutes lettres ; un seul bouton principal dans « Prochaine action », le reste dans le menu « ⋯ » de la ligne.
- Panneaux « En attente » et « À faire au SAIO » repliables (mémorisé) ; les établissements sont repliés par défaut (le chiffre « à faire au SAIO » reste visible dans leur en-tête).
- Fenêtres au centre sur fond assombri, fermées par leur bouton, ✕ ou Échap (un clic à côté ne fait plus perdre une saisie) ;
  questions (renommer, supprimer, campagne des fermetures) dans des fenêtres de l'outil (`ui.js`), pictogrammes dessinés.
- « Retrouver » : une carte par proposition, indices d'abord, « C'est celle-ci » à droite.
- Largeur réduite (Grist avec le panneau latéral ouvert) : mise en page compacte automatique ; sur grand écran, contenu limité à environ 1 800 px et centré. Un panneau replié (« En attente des établissements », « À faire au SAIO ») se réduit à son titre et l'autre prend toute la largeur.
- Chaque ligne de demande commence par l'action à faire, en gras ; la catégorie est en petit dessous et un bord coloré à gauche
  donne l'état (orange à faire au SAIO, gris en attente, vert publiable, vert pâle publiée, gris foncé non publiable).
  Une formation publiée n'affiche que « Publiée » et sa date (la fiche est dans le menu ⋯).
- Tuile « non publiables » quand il y en a ; « + Nouvelle demande » visible dans tous les onglets ; adresses mail affichées
  et enregistrées sans chevrons (« Nom <adresse> » devient « adresse »).
- Formations déjà ouvertes : « Non publiable… », « Changer la formation de l'export » et « Annuler la décision » dans le menu ⋯
  de la ligne ; pastille « N rapprochements à revoir » (contour pointillé) ; « Rapprocher les N formations » en bouton secondaire.
- Fiche : date de réception sans l'heure, champs vides masqués.

## Nouvelle campagne (septembre)

Une nouvelle demande publiée lors d'une campagne précédente (publiée avant le 1er septembre de la campagne en cours) passe
d'elle-même dans « Formations déjà ouvertes » pour y être revérifiée avec l'export (mention « demande d'une campagne précédente »).
C'est calculé à l'affichage : rien n'est modifié dans Grist.

## Décision « Non publiable »

Après expertise, « Non publiable… » (menu ⋯ de la ligne, ou case Catalogue) enregistre la décision avec un motif choisi dans une liste
et une précision libre (colonnes Suivi.Decision, Motif_decision, Decision_le, créées automatiquement). La demande sort des « à faire » :
pastille « non publiable » dans l'en-tête, filtre « Non publiables », étapes neutres, plus d'envoi de fiche ni de contrôle d'affichage ;
« annuler la décision » revient en arrière. Une demande ultérieure de la même formation (même établissement, intitulé correspondant)
le rappelle : « ⚠ Jugée non publiable en 2026 : motif », aussi dans « + Nouvelle demande » et le module Thunderbird (1.7.2).
Pour une formation déjà ouverte (fermeture ou retrait demandé, plus en apprentissage…), la décision prime sur la vérification
de l'export. Une demande jugée non publiable n'est plus signalée « Fait l'objet d'une demande » sur la formation déjà ouverte.

## Lignes de l'export

Dans la fenêtre « Retrouver dans l'export Carif-Oref », le lien « Lignes de l'export ▸ » sous chaque formation affiche
toutes ses lignes du fichier Excel (une par session, toutes les colonnes non vides) ; les colonnes qui changent d'une ligne
à l'autre sont surlignées. Le bouton « ⤓ Lignes de l'export (.xlsx) » télécharge les lignes de toutes les formations proposées.

Ces lignes sont enregistrées à chaque import dans la table Grist `Export_lignes` (créée automatiquement, une ligne par formation),
lue seulement à la demande : le chargement du widget n'est pas ralenti. Elles ne sont disponibles qu'après un premier import
fait avec cette version.

## Mail d'envoi des fiches (validation interne)

« ✉ Envoyer les fiches par mail » prépare le mail pour validation interne : il est adressé à saio@ac-bordeaux.fr
(modifiable), avec des agents en copie, objet « Référencement Parcoursup en apprentissage - fiche de renseignement -
établissement » ; il est transmis à l'établissement une fois validé (adresse gardée dans le contact de l'établissement). Les adresses de validation et de copie sont enregistrées dans la table
Grist « Parametres » (colonnes Mail_validation et Mail_copie, créées automatiquement) depuis la fenêtre d'envoi :
elles ne figurent pas dans le code, le dépôt étant public.
« Lien envoyé » est coché à la préparation du mail ; si l'établissement le reçoit plus tard (après validation),
un clic sur la case permet de corriger la date (le délai « fiche à remplir » part de cette date).
Le mail du contrôle d'affichage (« ✉ Préparer le mail à l'établissement ») suit le même circuit (validation, copie)
et porte la même signature du SRAIO.

## Contrôle d'affichage

« À contrôler » ne compte que les formations en ligne sur Parcoursup ou sur le point de l'être : déjà ouvertes, demandes
publiées ou publiables. Les autres demandes restent contrôlables par anticipation (« demande en cours », point vide),
sans compter. Les fermetures sont signalées sur l'établissement et sur la formation, comme dans les autres onglets.

## Aller d'un onglet à l'autre

« voir » (d'une demande vers la formation déjà ouverte, ou l'inverse) change d'onglet et pose la recherche ;
« ← revenir à … » restaure l'onglet, le filtre et la recherche d'avant.

## Fermetures sur Parcoursup (vigilance)

Le bouton « ⚠ Fermetures » liste les formations fermées sur Parcoursup (table Grist `Fermetures`, créée au premier import)
et permet d'importer le fichier Excel des fermetures (colonnes UAI, Etablissement, formation, code formation, remarques) ;
ce fichier est aussi reconnu par « importer le nouvel export » et par le glisser-déposer. Seules les lignes nouvelles
sont ajoutées : la table peut aussi être complétée à la main dans Grist.
À l'import, l'outil demande la campagne Parcoursup des fermetures (par défaut l'année précédant la rentrée visée),
sauf si le fichier a une colonne « Campagne » ou « Année » ; un réimport complète la campagne des lignes qui n'en ont pas.
Toutes les campagnes enregistrées sont prises en compte ; la campagne est indiquée dans chaque signalement.

Signalement, pour surveiller les établissements avant d'ouvrir de nouvelles formations :
- pastille « ⚠ N fermetures » sur l'établissement (même UAI ou même nom d'organisme), rouge si une de ses formations est elle-même dans la liste ;
- mention « ⚠ Fermée sur Parcoursup » sur la ligne de la formation dont le n° Parcoursup est dans la liste ;
- dans la fenêtre « + Nouvelle demande » : une ligne d'avertissement dès que le nom saisi correspond à une fermeture ;
- dans la fiche : contrôle « Aucune formation de cet organisme fermée sur Parcoursup » et tableau des fermetures concernées ;
- dans l'export PDF : bandeau « Vigilance » sous l'établissement et mention sur la formation fermée.

## Module Thunderbird « Ajouter au suivi »

Dossier `thunderbird/` (paquet prêt à installer : `suivi-apprentissage-thunderbird.xpi`).
Sur un mail ouvert, le bouton « Ajouter au suivi » lit l'expéditeur, la date, la signature et les formations citées,
puis ajoute les formations dans la table `Suivi` du document Grist (API, clé personnelle saisie dans les réglages du module).
Le formulaire s'ouvre dans une petite fenêtre séparée (version 1.4) : elle reste ouverte quand on clique dans le mail pour y chercher
un téléphone ou une adresse ; un nouveau clic sur le bouton la remplace par celle du mail affiché.
Comme la fenêtre « + Nouvelle demande » de l'outil, il signale (version 1.7) les fermetures passées de l'organisme et les
formations déjà ouvertes pour cet établissement, et n'ajoute pas une formation déjà suivie sous le même intitulé.
Installation : Thunderbird → Modules et thèmes → roue dentée → « Installer un module depuis un fichier… » → le fichier .xpi.
Règles communes : la comparaison des intitulés (mots ignorés, abréviations, « déjà ouverte », noms collés, année de campagne)
est écrite une seule fois, dans `regles.js` à la racine, chargé par le widget et copié dans le module. Pour refaire le paquet
après une modification : `thunderbird/construire.sh` (copie `regles.js` puis crée le .xpi ; version 1.7.3).

### REOSUP IUT : accusés de réception et référents (version 1.6.1)

Le module surveille aussi le document Grist *REOSUP-IUT* (réglages du module → section « REOSUP IUT »), toutes les N minutes tant que Thunderbird est ouvert.
Pour chaque nouveau candidat ayant choisi un BUT, à partir de la « première ligne à traiter » (numéro affiché à gauche dans Grist ;
le module retient le dossier correspondant, si bien que supprimer ou trier des lignes ensuite ne relance aucun envoi) :
- **accusé de réception** envoyé au candidat → colonne `Accuse_envoye_le` ;
- **référent du BUT** (table REOSUP UTILISATEURS) : invitation Grist en éditeur s'il n'a pas encore accès (colonne `Invite_le`),
  puis un mail « nouveau(x) dossier(s) » regroupant ses candidats → colonne `Referent_prevenu_le`.

Les colonnes sont créées au premier envoi. Les mails partent de l'identité Thunderbird choisie et restent dans « Envoyés ».
« Aperçu » liste ce qui serait envoyé sans rien envoyer ni écrire. Textes des mails : `mailAccuse` et `mailReferent` dans `thunderbird/reosup.js`.
Un BUT sans référent reste en attente (signalé dans le bilan).

## À faire

- Formulaire de fiche : ajouter dans le libellé de la case « Je certifie avoir pris connaissance de la charte Parcoursup » un lien vers la charte 2027, dès sa publication.
