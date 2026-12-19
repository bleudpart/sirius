# Pipeline de reception fournisseur HACCP

## Perimetre et limites sanitaires

Une capture **Reception** alimente quatre tables distinctes dans `haccp.sqlite3`.
Le stock est un registre de **lots recus a controler**, independant de THEMIS :
FEFO (echeance la plus proche), puis FIFO a echeance egale, alerte **48 heures**
avant l'echeance. Une date inconnue impose une verification immediate.
Une DLC depassee bloque l'etiquette d'utilisation ; une DDM n'est pas assimilee
a une DLC. Aucun jour, pays d'origine ou poids manquant n'est invente.

La photo ne mesure ni la temperature, ni les quantites effectivement livrees,
ni l'etat physique ou la chaine du froid. Le poids net lu est celui de
l'etiquette, pas une quantite disponible en magasin. Les receptions physiques,
quantites, mouvements de sortie et rapprochements comptables ne sont pas
automatiquement valides par ce pipeline.

Les allergenes sont des **observations fournisseurs**, pas une certification
d'absence ni une mise a jour de la carte. La matrice historique des plats
et le stock THEMIS restent inchanges. Le drapeau `conforme_reception` porte
sur la lecture : il ne constitue pas un avis de conformite DDPP. Les mentions
obligatoires, dont les origines selon le produit, restent a verifier par un
operateur competent dans le cadre du PMS.

## Architecture

### Cuisine par QR : ouverture automatique et documents fournisseurs

#### Partage depuis la galerie Android

Selectionner jusqu'a 20 photos JPEG, PNG ou WebP (20 Mio maximum chacune),
puis **Partager > ΣIRIUS HACCP**. Dans l'application Android, choisir
**Cuisine QR** ou **Compte ΣIRIUS**. En Cuisine, le QR du chef doit avoir
ete scanne dans cette application ; sinon le scanner avant de continuer.
Dans l'acces Cuisine du navigateur, installer Cuisine sur l'ecran d'accueil :
le menu de partage depend du navigateur Android et de sa prise en charge de
Web Share Target. Cette fonction n'est pas garantie sur iPhone.

Verifier l'etablissement affiche, choisir pour chaque image **Etiquette de
reception** ou **Document de reception**, puis lancer son analyse. Il n'y a
pas d'envoi automatique. Les photos en attente restent dans le stockage prive
de l'application ou du navigateur, y compris si la connexion ou le QR manque ;
elles ne sont pas partagees entre les deux. Apres un premier envoi, une reprise
utilise le meme compte ou jeton, l'etablissement, le type et l'identifiant de
capture pour eviter les doublons. La photo d'origine dans la galerie n'est pas
supprimee. Les copies locales peuvent etre retirees de la liste ; vider les
donnees de l'application ou du navigateur les supprime aussi.

Dans l'espace Cuisine, seule la preparation/fabrication demande un formulaire.
L'ouverture photographie l'etiquette, puis lit une consigne fabricant explicite
apres ouverture, y compris ses conditions. Une duree numerique unique en heures
ou jours permet le calcul automatique ; un jour vaut 24 heures ecoulees.
La DLC secondaire ne depasse jamais la DLC d'origine. Le cuisinier ne saisit
pas de duree et ne consulte pas le chef. Le texte fabricant lu et la duree
calculee sont conserves dans les champs de regle du registre.

Consigne absente, tronquee, conditionnelle ou non interpretable, stockage absent,
lecture non conforme ou date d'origine inconnue : la photo est archivee, mais
la DLC est non calculable et aucune etiquette d'utilisation n'est imprimable.
L'IA ne choisit aucune duree a partir de connaissances generales. Le calcul
ne mesure ni la temperature ni le respect des conditions. Le parcours manuel
fabricant/PMS du mode chef reste disponible.

Pour les factures et bons de livraison, choisir **Facture / Bon de livraison**
puis photographier chaque page (JPEG/PNG/WebP). La route
`POST /api/haccp/receptions/documents` classe l'original dans le dossier
`uploads/<etablissement>/<scope-hache>/`, avec son SHA-256 et une lecture
structuree (fournisseur, reference, date complete, produits et lots lisibles).
Chaque ligne est classee separement dans les categories HACCP existantes :
Viandes (boucherie/charcuterie), Poissons (poissonnerie), Produits Laitiers
(cremerie), Fruits & Legumes et Epicerie. L'affichage regroupe ces lignes
par famille dans le document. Une facture mixte n'est pas classee globalement
selon le fournisseur. Produit ambigu, absent ou non alimentaire : Non classe.
La categorie est conservee dans le JSON archive, sans deplacement de l'original
ni modification des anciennes lectures.
La table additive `haccp_delivery_documents` ne modifie aucune archive existante.
Le QR impose l'etablissement et le scope du chef ; les documents peuvent etre
retrouves dans **DOCUMENTS RECUS** et leurs photos sont servies avec le jeton.
Les noms des fichiers apparaissent aussi dans le dossier du mode chef.

Dans HACCP, le dossier de l'etablissement reconnu s'ouvre automatiquement et
les fiches sont pretes sans action « Reprendre / Continuer ». Si plusieurs
etablissements existent sans choix memorise, il faut d'abord selectionner le
restaurant actif.

En mode **Photo DLC**, une image JPEG, PNG ou WebP deja compatible est conservee
sans reduction avant l'analyse (maximum 20 Mio et 25 millions de pixels).
Les autres images sont converties ou reduites si necessaire. Pour toutes les
photos analysees, l'orientation EXIF est appliquee a la copie envoyee au
fournisseur ; l'original archive ne change pas. Ces mesures preservent les
details et l'orientation, sans garantir l'exactitude de la lecture : verifier
les lots, dates et autres informations avant de s'y fier.

Les lots absents restent inconnus : une reference produit n'est pas un lot.
Ces documents ne calculent pas le stock restant et ne generent ni allergenes
supposes ni ecritures comptables. Les etiquettes produit continuent d'alimenter les quatre projections
ci-dessous ; une facture multiproduits n'est jamais convertie en etiquette unique.
Une nouvelle tentative avec le meme identifiant de capture ne rappelle pas
Vision et ne duplique pas l'archive. Les PDF ne sont pas acceptes par ce
parcours photo.

### Registre simple des entrees, par etablissement / annee / mois

**Entrees / Stocks** (chef) et **STOCK · ENTREES** (QR Cuisine) affichent le
meme tableau : date, famille, produit, quantite, unite, lot et piece source.
Les quantites positives et les unites explicitement lisibles sur les factures
ou bons sont enregistrees avec leurs lignes, sans multiplication de
conditionnements ni conversion d'unite. Les decimaux restent exacts dans le
JSON archive et les nombres flottants ne sont pas acceptes. Une quantite ou
unite invalide reste non lue avec une alerte ; les autres informations lisibles
du document sont conservees.

Ce registre est un historique des **entrees lues sur pieces**, pas un calcul
du stock restant ni une confirmation de la livraison physique. Une facture
et un bon peuvent decrire la meme livraison : aucun total automatique ne les
additionne. Les avoirs ne sont pas des entrees. Les photos d'etiquettes
figurent avec une quantite non lue : le poids net d'un emballage ne prouve
pas le nombre d'emballages livres.

La periode suit la date complete du document si lisible ; sinon la date de la
photo en Europe/Paris, explicitement indiquee dans la colonne Date. Les photos
d'etiquettes suivent leur date d'enregistrement en Europe/Paris. Les annees
disponibles sont calculees a partir des archives du seul etablissement actif.
Toutes les lignes du mois ou de l'annee restent consultables, par pages de
25, sans la limite de 60 documents de la liste recente.

`GET /api/haccp/receptions/entrees` accepte `restaurant_name`, `annee`, `mois`
(facultatif), `offset` et `limit` (1 a 100). Le QR impose le restaurant lie
au jeton. Le chef peut exporter toute la periode par
`GET /api/haccp/receptions/entrees/export-csv` : CSV UTF-8 avec BOM, separateur
point-virgule, decimaux francais, noms de familles lisibles et protection
contre les formules de tableur. L'export reste interdit au QR Cuisine.
Les anciens documents sans quantites restent inchanges et affichent
« Non lue » ; aucune table de stock physique ni migration d'archives n'est
ajoutee.

```mermaid
flowchart TD
    PHOTO["Photo JPEG / PNG / WebP"] --> VISION["Vision + validation Pydantic"]
    PHOTO --> BRUT["Original recu + SHA-256"]
    VISION --> TX["Transaction : fiche + source immutable + 4 taches"]
    BRUT --> TX
    TX --> A["A : journal append-only"]
    TX --> B["B : lots / alertes FEFO-FIFO"]
    TX --> C["C : observations allergenes"]
    TX --> D["D : achats / BL"]
    A --> ETAT["Etats done / error / pending consultables"]
    B --> ETAT
    C --> ETAT
    D --> ETAT
    ETAT --> REPRISE["Reprise idempotente, sans rappel Vision"]
```

| Fichier | Responsabilite |
|---|---|
| [schemas/haccp.py](../backend/schemas/haccp.py) | Champs Vision stricts, origines, poids decimal, presences et traces separees |
| [schemas/haccp_reception.py](../backend/schemas/haccp_reception.py) | Source versionnee, preuve image, declaration d'ouverture |
| [services/haccp_vision.py](../backend/services/haccp_vision.py) | Appel Vision, validation et lecture partielle explicite |
| [services/haccp_images.py](../backend/services/haccp_images.py) | Formats reels, limite 20 Mio et 25 millions de pixels |
| [services/haccp_records.py](../backend/services/haccp_records.py) | Transaction commune fiche/source/outbox et capture idempotente |
| [services/haccp_reception.py](../backend/services/haccp_reception.py) | Archivage brut, quatre projections, reprise et controle d'integrite |
| [models/haccp_reception.py](../backend/models/haccp_reception.py) | Tables de source, de distribution et des quatre destinations |
| [haccp_database.py](../backend/haccp_database.py) | Migration additive, cles etrangeres, transactions et triggers |
| [routers/haccp_reception.py](../backend/routers/haccp_reception.py) | Consultation privee, original, reprise et ouverture explicite |
| [HaccpReceptions.jsx](../frontend/src/HaccpReceptions.jsx) | Parcours **Receptions / Lots**, quatre vues et deconditionnement |

### Supervision Sentinel (Tri-Cortex)

Dans le serveur, la lecture du scanner passe par `SubagentVision` de
[Tri-Cortex](tri-cortex.md), puis le Cerveau 2 la revalide avant l'enregistrement
decrit ici. Apres une nouvelle reception, Sentinel programme un controle DLC /
allergenes et une copie compressee. Ces traitements secondaires ne modifient ni
la source canonique v1, ni l'original SHA-256, ni les quatre destinations. Les
scores de confiance Vision restent dans le resultat Cortex. Si leur
planification echoue, la reception deja enregistree reste valide et la
verification periodique reprend plus tard.

### Contrat de lecture

`EtiquetteVisionOutput` contient :

- produit, fournisseur **ou marque** lu, numero de lot et estampille sanitaire ;
- DLC/DDM complete et son type, consigne de stockage d'origine ;
- pays de naissance, elevage (liste), abattage et decoupe, sans les deduire
  du code `FR` de l'estampille ;
- poids net decimal positif avec unite `kg` ou `g`, serialise sans conversion
  en nombre flottant ;
- les 14 groupes d'allergenes du schema existant, leurs traces possibles
  separees, et la mention de traces originale ;
- `allergenes_lecture` (`non_verifiee`, `partielle`, `complete`),
  `champs_incertains` et commentaire d'anomalie.

Le serveur ajoute `date_scan` UTC, etablissement, operateur declare, chemin,
type MIME, taille et empreinte de l'image. Le modele ne choisit pas ces
metadonnees ni un chemin de fichier.

Un JSON structure recuperable peut devenir une **lecture partielle** :
les champs invalides sont marques incertains, les allergenes canoniques
encore lisibles et les origines valides sont conserves, le reste reste
inconnu. La fiche n'est pas validee pour l'utilisation. Un JSON vide,
incomprehensible, tronque ou contenant des champs interdits, une configuration
absente ou une panne du fournisseur restent des erreurs explicites.
Une liste d'allergenes vide ne signifie jamais « sans allergene ».

### Quatre destinations, pas une transaction globale fragile

1. **A — `haccp_reception_journal`** : une entree par reception, horodatage
   d'inscription, source complete, sequence et chaine SHA-256 par compte
   ou entreprise. UPDATE, DELETE et remplacement par INSERT OR REPLACE
   sont refuses par des triggers. La source durable est protegee de meme.
2. **B — `haccp_stock_lots`** : lot, poids net **declare**, echeance et
   date d'alerte. Une date seule est bornee au dernier instant du jour en
   Europe/Paris. Le delai de 48 h est en heures ecoulees, y compris au
   changement d'heure. Une alerte deja due au scan demarre immediatement.
   Les dates inconnues sont signalees et placees apres les echeances connues
   dans la liste FEFO ; cela ne les rend pas utilisables.
3. **C — `haccp_allergen_observations`** : comparaison avec la derniere
   source anterieure comparable du meme etablissement, produit et
   fournisseur/marque. L'identite est comparee sans tenir compte de la casse
   et des espaces multiples, mais sans rapprochement approximatif.
   Les nouvelles presences, y compris le passage de trace a presence,
   et les nouvelles traces declenchent une alerte.
   Cette alerte apparait aussi dans le resultat du scan, meme si les quatre
   distributions techniques ont reussi.
   Identite incertaine, lecture partielle ou premiere observation :
   verification requise, pas de fausse absence d'allergene.
4. **D — `haccp_purchase_receipts`** : produit, fournisseur/marque declare,
   poids, lot et preuve, statut `a_rapprocher`. Ni BL, ni prix, ni facture,
   ni fournisseur commercial confirme ne sont inventes.

La source et les quatre lignes de `haccp_reception_deliveries` sont creees
dans la **meme transaction** que la fiche de reception. Ensuite chaque
destination utilise sa propre transaction SQLite `BEGIN IMMEDIATE` :
la projection et son etat `done` sont valides ensemble. Une erreur connue
annule les ecritures de cette seule destination et conserve son etat `error`.
Une interruption laisse une tache reprenable. Une erreur de base qui empeche
meme de sauvegarder cet etat est signalee au client, jamais masquee.

Les cles uniques par reception/destination et les verrous SQLite couvrent
plusieurs processus, pas seulement plusieurs threads. Une reprise ne
reexecute pas les destinations terminees et ne rappelle pas Vision.
La comparaison allergenes utilise l'ordre des sources archivees, non l'ordre
dans lequel leurs taches ont ete reprises. L'interface distingue archivage
de la fiche, etat de distribution et controle sanitaire.

### Archivage de l'original

Tous les chemins persistants passent par `runtime_paths.data_dir()`.
L'original est conserve sous :

```text
receptions/<empreinte-perimetre>/<identifiant-tentative>/
  REC_<FOURNISSEUR>_<YYYYMMDDTHHMMSSZ>_<LOT>.ext
```

Fournisseur et lot sont assainis et bornes a 16 caracteres dans le nom :
leurs valeurs completes restent dans la source. Une valeur non lue devient
`NON_LU` **dans le nom seulement**. Chaque tentative a son propre dossier.
Publication par fichier temporaire, `flush`/`fsync`, puis lien atomique sans
ecrasement. Le systeme de fichiers doit prendre en charge les liens physiques
(par exemple NTFS ou ext4) ; sinon l'archivage echoue explicitement.
Les sous-dossiers d'archive rediriges par lien ou jonction sont refuses.
Pour choisir un autre emplacement, configurer `SIRIUS_DATA_DIR`.

« Original » signifie **octets recus par l'API** : la camera web les a deja
encodes en JPEG. L'ancien apercu JPEG normalise reste disponible separement ;
il ne remplace jamais cette preuve brute. Le telechargement authentifie
reverifie la taille et le SHA-256 et sert les octets verifies.

Un echec avant commit nettoie seulement les fichiers propres a la tentative.
Un commit retrouve conserve ses preuves. Si l'etat du commit est inconnu,
les fichiers sont conserves et une erreur est journalisee, plutot que de
supprimer une preuve potentiellement referencee.
Un arret brutal entre publication du fichier et commit peut laisser un
fichier non reference : ne pas le purger automatiquement sans rapprochement
avec la base et sauvegarde. SQLite et le systeme de fichiers ne constituent
pas une transaction distribuee.

### Ce que garantit — et ne garantit pas — le journal

Les triggers empechent les modifications applicatives ordinaires. La chaine
et les empreintes detectent les ruptures, certaines modifications de la base
et les images absentes ou modifiees. Ce n'est **pas** un stockage WORM certifie,
une signature qualifiee ou une protection contre un administrateur capable
de modifier les triggers, les donnees et toutes les empreintes.

Faire des sauvegardes coherentes de **la base et de ses images**, tester leur
restauration et conserver des empreintes de fin de chaine sur un support
independant/protege selon la politique de l'etablissement. Aucune sauvegarde
distante ou politique de retention n'est configuree automatiquement ici.
Les autres fichiers SQLite de ΣIRIUS n'incluent pas ce registre.

Pour verifier un export du journal, la formule utilise SHA-256 sur le JSON
canonique UTF-8 d'une liste :

```text
[empreinte_perimetre, sequence, previous_hash, recorded_at_UTC_ISO, source_JSON_canonique]
```

JSON canonique : cles triees, `ensure_ascii=False`, separateurs `,` et `:`,
pas de NaN. Le dernier element est une **chaine JSON**, pas un objet.
La premiere empreinte precedente vaut 64 zeros.
`recorded_at` est exporte avec le decalage `+00:00`.
La version 1 de la source est un contrat d'archive : une evolution doit
conserver sa lecture et ses octets, pas reecrire les anciennes preuves.

## API et interface

Tous ces endpoints utilisent le meme controle authentifie utilisateur /
entreprise et la permission HACCP que le scanner. Un PC en mode relais
transmet ces operations au Cloud ; une panne Cloud ne cree pas de copie
locale de remplacement.

| Methode | Endpoint sous `/api/haccp` | Usage |
|---|---|---|
| POST | `/etiquettes/scan` | Capture existante ; active le pipeline en mode reception |
| GET | `/receptions` | Nouvelles receptions et etats de distribution |
| GET | `/receptions/destinations/{destination}` | `traceabilite`, `stock`, `allergenes`, `achats` |
| GET | `/receptions/{id}/distribution` | Etat des quatre destinations |
| POST | `/receptions/{id}/reprise` | Reprise sans nouvelle photo ni lecture Vision |
| GET | `/receptions/{id}/original` | Original prive verifie, avec en-tete `X-HACCP-SHA256` |
| GET | `/receptions/integrite` | Controle pagine du journal et de ses images |
| POST | `/receptions/{id}/ouverture` | Declaration explicite d'ouverture depuis la preuve recue |

Listes : `offset`, `limit` (1 a 100, defaut 25) et `restaurant_name` facultatif.
Integrite : defaut 20 entrees par page ; `ok` concerne la page.
Parcourir `prochain_offset` jusqu'a `null` pour couvrir tout le journal du
compte/entreprise. L'interface le fait et refuse d'annoncer un controle
complet si la taille du journal change pendant cette lecture.
Le controle n'inclut pas les anciennes fiches anterieures au pipeline.

Dans **Receptions / Lots**, consulter chaque destination, ouvrir une fiche,
reprendre les destinations en echec et telecharger l'original.
La fiche selectionnee est amenee a l'ecran. Reprendre ou actualiser sa
distribution met aussi a jour la liste, sans effacer l'ouverture en cours de saisie.
Un scan reussi avec distribution partielle reste visible et reprenable.
Le registre historique et son CSV restent disponibles ; les nouvelles
colonnes d'origines, poids, traces et preuve brute y sont ajoutees.
Les anciennes listes melangeant presences/traces ne sont pas requalifiees.

### Deconditionnement et impression

La reception n'est **jamais** consideree comme une ouverture. L'action
explicite « Ouvrir ou decouper maintenant » propose 72 h a modifier,
sans confirmation ni reference PMS pre-remplies.
Le serveur exige une duree entiere positive, la reference fabricant/PMS,
l'operateur et les confirmations `regle_confirmee` / `ouverture_effectuee`.
Il utilise l'instant reel de declaration, borne la DLC secondaire par
la DLC d'origine et refuse une source incertaine, perimee ou alteree.

La nouvelle fiche d'ouverture reference la reception et sa preuve, sans
creer une seconde entree de stock ni refaire l'analyse. Son `capture_id`
UUID rend les retries idempotents. Apres perte de reponse, conserver les
memes donnees et UUID ; consulter le registre avant toute autre tentative.
Les confirmations et l'anti-doublon d'impression Windows / Android existants
sont reutilises. Aucune impression n'est declenchee par la distribution.

### Brother depuis le QR Cuisine

Sans connexion au compte chef, la page Cuisine affiche directement le nom,
le format et l'etat du relais d'impression associe, ou indique qu'aucune
imprimante n'est associee. « Valider l'imprimante » actualise cet etat sans
imprimer ni associer un nouveau relais. « En ligne » signifie seulement que
le relais a recemment contacte ΣIRIUS au moment de la verification ; le
papier reste a verifier. Une verification peut aussi marquer incertaine une
demande prise depuis plus de deux minutes sans confirmation, sans la relancer.
L'association ou le remplacement du relais reste reserve au chef.

Cet etat concerne le relais Raspberry ou PC, pas l'impression directe depuis
le telephone. Le navigateur ne detecte pas la Brother du telephone avant le
dialogue d'impression.

Sur Android, installer l'APK ΣIRIUS mis a jour puis ouvrir le QR dans Chrome
et choisir « Ouvrir dans l'application ΣIRIUS ». Dans Cuisine, saisir
l'adresse IP locale de la Brother et choisir « Connecter la Brother » :
ce bouton active l'impression directe, enregistre l'adresse et verifie la
connexion en une seule action, sans produire d'etiquette. Le telephone
doit etre sur le meme Wi-Fi, sans VPN ni isolation des appareils.
« Connectee » indique uniquement que le modele et son etat ont repondu lors
de cette verification ; ce n'est pas une garantie de sortie papier.
La case « Rester connecte a la Brother », enregistree avec « Connecter la
Brother », memorise le choix sur ce telephone et verifie automatiquement
l'imprimante a la reouverture de l'ecran ou au retour dans l'application.
Elle ne lance aucune impression et ne maintient pas une connexion garantie
en veille. Un echec de verification est affiche, sans ancien message de succes.
« Test et options » permet d'imprimer une etiquette TEST de preparation hors
registre, sans creer de fiche HACCP. Ses champs sont factices : ne pas la coller
sur une denree. Hors QR Cuisine, le relais reste une option explicite. Aucune erreur Brother
ne declenche automatiquement une seconde impression sur le relais.
Pour les etiquettes longues, la taille des caracteres peut etre reduite jusqu'aux
anciennes tailles. Si tout ne tient toujours pas, l'impression est refusee sans
tronquer les informations.
L'ouverture ou preparation relue peut ensuite etre imprimee directement avec
la Brother depuis l'application avec « Imprimer ». Le relais reste disponible
dans « Autre mode d'impression », sans changer les protections anti-doublon.
Une erreur ou confirmation perdue ne lance jamais une autre impression
automatiquement : verifier le papier et le registre avant toute autre action.
L'APK de test debug ne remplace pas une installation signee avec une autre cle.

Pour une ouverture ou preparation valide, relire la fiche puis choisir
sur le navigateur « Imprimer cette etiquette ». Apres verification de
l'apercu, cliquer sur « Choisir l'imprimante et imprimer » :
le dialogue du telephone permet de selectionner la Brother, sans connexion au
compte chef. Le relais reste une autre option, mais aucune preparation du QR
n'est envoyee automatiquement avant le choix. Aucun reglage prealable dans
la page Cuisine n'est necessaire pour choisir l'imprimante du telephone.

Le telephone et la QL-820NWBc doivent pouvoir communiquer sur le meme Wi-Fi,
sans isolation entre appareils. Sur iPhone, choisir la Brother par AirPrint ;
sur Android, installer et activer le service d'impression Brother officiel.
Le document demande une
etiquette de 62 × 50 mm sur bande continue DK-22205. Si le texte depasse
l'apercu, aucune impression n'est lancee. Le dialogue systeme peut cependant
ignorer ce format : verifier son apercu, la taille, la lisibilite, la coupe et
la sortie papier sur les deux telephones avant utilisation.
Le [service d'impression Android de Brother](https://support.brother.com/g/b/faqend.aspx?c=us&lang=en&prod=lpql820nwbeus&faqid=faqp00100485_000)
liste notamment 62 × 1 000, 62 × 29 et 62 × 100 mm, mais pas 62 × 50 mm.
La dimension et la coupe de l'etiquette demandee ne sont donc pas garanties.

Le navigateur ne prouve ni l'envoi ni la sortie papier : la demande reste
`uncertain`, sans confirmation `accepted`, et n'est pas recomptee comme une
impression confirmee. En cas d'annulation, d'erreur ou de perte de connexion,
verifier le papier et le registre avant toute autre action ; aucune
reimpression automatique n'est effectuee. Le QR reste limite a son
etablissement et le relais Windows ne traite pas cette demande mobile.

#### Relais Raspberry Pi (Linux)

Le chef peut associer un relais Linux depuis le site ΣIRIUS. L'association
emet un jeton aleatoire limite a la file d'impression de cet etablissement ;
seul son hash est conserve sur le serveur et le mot de passe du compte n'est
jamais copie sur le Pi. Le jeton est affiche une seule fois. Un nouvel
appairage le revoque ; le remplacement d'un autre poste exige une confirmation
explicite. Les demandes en attente de l'ancien poste sont annulees et celles
deja prises en charge deviennent incertaines.

Le panneau affiche le nom et le format de l'imprimante associee ainsi que l'etat
recent du relais. « Valider l'imprimante » actualise cet etat sans imprimer ni
creer de nouvelle association. « En ligne » confirme seulement un contact
recent avec ΣIRIUS ; verifier la sortie papier sur la Brother.

Sur Raspberry Pi OS, executer `backend/install_haccp_linux_relay.sh`, ajouter
la Brother dans CUPS avec le pilote disponible pour le modele, puis saisir le
jeton avec le programme `haccp_linux_relay.py --configure` (la saisie est
masquee). Le service `sirius-haccp-relay.service` interroge ensuite ΣIRIUS par
HTTPS ; il n'ouvre aucun port entrant. Le journal local conserve les travaux
soumis et classe une interruption comme incertaine, sans les reimprimer.

La file CUPS, le pilote Brother, la taille 62 × 50 mm, la coupe et la reprise
apres coupure de courant doivent etre verifies avec l'imprimante reelle avant
utilisation. Un retour positif de CUPS ne prouve pas la sortie papier.

### Mercuriale fournisseurs

La lecture d'une facture ou d'un bon peut extraire, ligne par ligne, la
reference fournisseur, le prix unitaire, l'unite de prix, le montant de ligne
et la base HT/TTC lorsqu'elle est explicite. Une valeur illisible reste vide ;
elle ne doit pas etre deduite du total ou de la quantite. Cette lecture ne
modifie ni la reception HACCP ni le stock.

Dans l'espace chef, « Prix fournisseurs » permet de verifier et corriger les
lignes avant de les confirmer dans l'historique prive de l'etablissement.
Une meme ligne du document ne peut pas etre confirmee une seconde fois avec
d'autres valeurs. Une variation n'est calculee que pour le meme fournisseur,
produit ou reference, unite de prix et base HT/TTC. Une base inconnue n'est
jamais comparee a une base connue. Les prix d'achat ne sont pas transmis
automatiquement au portail du commercial et aucune commande n'est envoyee.

### Liste partagee des preparations

La page Cuisine affiche le **Dossier actif**, y compris dans Preparation.
La liste se charge automatiquement ; un message distingue le chargement,
une liste vide et une erreur, avec un bouton pour recharger en cas d'erreur.
Les noms d'etablissement sont compares sans tenir compte des majuscules
pour cette liste, dans le meme espace du chef. Une liste existante conserve
son nom et sa version : aucun nouveau QR ni migration n'est necessaire.
Si plusieurs anciennes listes ne different que par les majuscules,
un conflit explicite demande au chef de les verifier ; elles ne sont
ni fusionnees ni ecrasees automatiquement.

Depuis la page Etiquettes, dans **Preparation**, le chef connecte ou un
telephone utilisant le QR Cuisine peut creer et modifier la liste de son
etablissement, une preparation par ligne. Avant de l'enregistrer, il
confirme que la duree commune et la reference PMS indiquees sont valides
pour chaque produit, y compris les ajouts. La liste est partagee entre les
telephones du meme etablissement, jamais pre-remplie pour les autres.
Une version evite qu'une modification concurrente soit ecrasee sans avertir ;
la suppression de noms demande confirmation. Une preparation choisie depuis
une ancienne version est refusee si la liste a change entre-temps : il faut
recharger et verifier la regle avant de l'enregistrer.

Le choix d'une preparation renseigne la duree et la reference confirmees.
Il n'invente aucune temperature : l'etiquette indique de consulter les
conditions du PMS en vigueur. L'operateur indique l'heure reelle de
fabrication, ou choisit « Fabrication maintenant » uniquement si c'est
effectivement le cas, puis confirme la regle. Une duree de 72 heures
represente exactement 72 heures ecoulees, pas trois fins de journee. La DLC
interne calculee est ensuite affichee pour verification avant impression.

## Exemple complet, sans reseau ni imprimante

Depuis `backend` avec l'environnement Python du projet :

```powershell
& '..\.venv\Scripts\python.exe' -m haccp_reception_demo
# Pour conserver les fichiers, choisir un dossier qui n'existe pas :
& '..\.venv\Scripts\python.exe' -m haccp_reception_demo --output 'C:\Temp\SIRIUS-HACCP-DEMO'
```

[L'exemple executable](../backend/haccp_reception_demo.py) utilise une image
de viande **fictive**, remplace le client Vision par une simulation et appelle
la vraie API en memoire. Il ne demarre aucun serveur accessible sur le reseau
et n'utilise aucune cle reelle.

Il simule deux lots, une panne apres insertion du stock du premier lot,
une reprise sans doublon et l'apparition de **Moutarde** sur le second.
Il genere une etiquette HTML d'ouverture marquee TEST, sans l'imprimer.
Les 72 h et la consigne de stockage de cet exemple sont fictives :
**ce ne sont pas une recommandation pour conserver de la viande**.

Resultats attendus : deux lectures Vision simulees, deux entrees dans chacune
des quatre destinations, aucune ecriture dupliquee, alerte Moutarde et
controle d'integrite positif. Le message d'erreur de stock dans les journaux
est volontaire ; le rapport final confirme sa reprise.

Sorties : `A-traceabilite.jsonl`, `B-stock.json`,
`C-observations-allergenes.json`, `D-achats.json`, images, base SQLite et
`etiquette-ouverture-TEST.html`. Sans `--output`, le dossier temporaire est
nettoye. Avec cette option, aucun dossier existant n'est ecrase.

Les tests couvrent notamment les lectures partielles, les 48 h exactes,
FEFO/FIFO, la concurrence entre processus, les reprises apres panne,
les permissions, le relais, les migrations et le parcours de deconditionnement.
Un essai camera/IA/imprimante reel et une validation PMS restent necessaires
avant usage en service.

## Imprimer une étiquette de préparation à la voix

Dans l'application Android ΣIRIUS, active la Brother dans HACCP → Préparation
→ Imprimante. Dis par exemple « Imprime une étiquette DLC pour la sauce tomate »
si cette préparation figure dans la mise en place. La commande vocale utilise
l'impression directe du téléphone ; si la Brother n'est pas accessible, elle
ne bascule pas sur un relais et indique si une fiche a déjà été enregistrée.
Sur le Web ou Windows, une demande en attente sur un relais n'est pas un
envoi confirmé. Dans tous les cas, vérifie le papier et la fiche avant de
relancer : « réimprime » ne renvoie pas automatiquement l'étiquette.

## Compteurs quotidiens, a la voix ou au clavier

Exemples de demandes a Sirius :

- « Combien d'etiquettes ont ete editees aujourd'hui ? »
- « Affiche les statistiques HACCP des etiquettes par jour cette semaine. »
- « Bilan des etiquettes du 01/11/2026 au 03/11/2026. »

La reponse distingue **etiquettes enregistrees** et **envois d'impression
confirmes et dates**. Elle provient du registre autorise, sans appel a un
modele IA ni consommation de quota de conversation. Les deux parcours
`/api/chat` et `/api/chat/stream` utilisent le meme calcul.

- Les receptions, ouvertures et preparations sont comptees a leur date
  d'enregistrement (`created_at`), pas a leur DLC ou a leur fabrication.
- L'impression est comptee a la premiere confirmation `accepted` recue par
  le serveur (`accepted_at`). La date de mise en file ne la remplace pas.
  Windows confirme l'acceptation par le spouleur ; Android confirme le retour
  du SDK Brother sans erreur. **Ce n'est pas une preuve de sortie papier.**
- Un nouvel appel identique ne cree pas de doublon et ne change pas la date
  de confirmation. Les demandes en attente, incertaines ou annulees, les
  apercus, les impressions libres du navigateur et les tests hors registre
  ne sont pas comptes comme impressions confirmees.
- La migration ajoute une date nullable, sans reecrire les anciennes
  impressions. Les confirmations historiques sans date restent signalees
  separement pour l'ensemble du registre : impossible de les attribuer
  honnetement a une journee.

Les jours sont ceux du fuseau **Europe/Paris**, changements d'heure inclus.
Aujourd'hui, hier, avant-hier, semaine/mois en cours ou precedent, derniers
jours et dates `JJ/MM/AAAA` ou ISO sont pris en charge. Une semaine commence
le lundi ; une periode en cours s'arrete au jour de la demande. Les jours
sans activite sont affiches avec zero, et les totaux portent sur toute la
periode, sans la pagination des listes du registre ou de la file.
Une periode manquante, ambigue, invalide ou un filtre produit/operateur/
restaurant non pris en charge donne une demande de precision, jamais
un total global presente comme un total filtre.
Apres une demande sans periode, une reponse courte comme « hier » suffit :
le contexte de la question est conserve, sans supprimer un filtre refuse.

## Bilan de fin de service

Dans le module HACCP, l'onglet **Fin de service** et les demandes « Fais le
point avant la fermeture », « Bilan de fin de service » ou « Bilan HACCP du
jour » affichent les compteurs quotidiens et les priorités issues des fiches
de cette journée. Les dates proches incluent les trois jours calendaires
suivants, dans Europe/Paris. Les fiches de réception, d'ouverture et de
préparation sont accessibles depuis chaque alerte.

Le registre est une archive d'étiquettes, pas un inventaire : le rapport ne
déduit jamais qu'un produit est encore en stock, qu'il a été retiré, ni qu'une
action corrective a été réalisée. Il ne voit que les alertes et états
enregistrés; zéro alerte ne signifie pas conformité. Les impressions en
attente, prises en charge ou incertaines restent à vérifier; le statut
technique accepté n'atteste pas la sortie papier.

Le PDF est créé à la demande, après affichage du bilan, saisie du nom du
responsable et confirmation de la vérification humaine. La révision du
registre est recontrôlée au téléchargement : si elle a changé, le responsable
doit recharger et revoir le bilan. Cette mention est une déclaration
nominative, pas une signature électronique ni une certification. La période
est un jour unique; sans date, le jour courant de Paris est utilisé.

L'API privee `GET /api/haccp/registre/activite?date_debut=2026-11-01&date_fin=2026-11-03`
renvoie les deux totaux, le detail de chaque jour et `impressions_sans_date`.
La periode est inclusive et limitee a 366 jours par demande. Le compte ou
l'entreprise et la permission `haccp` sont resolus comme pour le registre.
Un PC relie utilise les donnees Cloud du registre, meme avec ses propres
cles IA ; une erreur Cloud ne provoque jamais un repli vers des chiffres
locaux ni vers une estimation IA.
