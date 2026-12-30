/** Textes de l'onglet Tarification. */
export const PRICING_TAB_STRUCTURE = {
  needNotValidated: 'Validez la couverture souhaitée (étape Couverture) pour lancer les tarifications.',
  closed: 'La tarification est terminée pour ce dossier : les offres reçues restent consultables.',
  noExtension:
    'Extension Chrome non détectée : installez-la et connectez-vous pour remplir les extranets automatiquement. La saisie manuelle reste possible.',
  loading: 'Chargement des tarifications…',
  noInsurer:
    'Aucun assureur ne tarifie ce produit pour votre cabinet. Un administrateur peut en activer dans Paramètres.',
  /** Devis d'un assureur qui n'a pas de carte dans l'onglet (D-09). */
  otherInsurer: "Saisir le devis d'un autre assureur",
  /** « Tarifer sur tous les extranets » (phase 3) : le bouton et le bandeau d'avancement. */
  launchAll: {
    button: (count: number) => `Tarifer sur tous les extranets (${count})`,
    hint: "L'extension ouvre l'extranet de chaque assureur et le remplit. Vous validez vous-même chaque formulaire.",
    obtained: (obtained: number, total: number) => `${obtained}/${total} tarif${obtained > 1 ? 's' : ''} obtenu${obtained > 1 ? 's' : ''}`,
    toReview: (n: number) => `${n} à vérifier`,
    inProgress: (n: number) => `${n} en cours`,
    needsAction: (n: number) => `${n} attend${n > 1 ? 'ent' : ''} votre action`,
    failed: (n: number) => `${n} en échec`,
  },
  /** Ajout d'un assureur pendant la tarification (bouton, boîte de dialogue, messages du store). */
  addInsurer: {
    button: 'Ajouter un assureur',
    title: 'Ajouter un assureur',
    chooseIntro: 'Choisissez le ou les assureurs à ajouter à la tarification de ce dossier.',
    /** Titres des deux groupes de questions, et origine d'une réponse déjà connue. */
    toFill: 'À remplir ou à confirmer',
    found: 'Déjà trouvé : vérifiez',
    sources: {
      document: 'Lu dans vos documents.',
      client: 'Repris de la fiche du client.',
      dossier: 'Repris des réponses du dossier.',
    },
    unsure: 'À confirmer.',
    confirm: "C'est correct",
    reread: 'Relire les documents',
    rereading: 'Lecture des documents…',
    rereadFailed: "Les documents n'ont pas pu être relus. Réessayez ou répondez à la main.",
    questionsIntro:
      'Ces assureurs demandent des informations absentes du dossier. Elles y seront enregistrées avec l’ajout.',
    noQuestion: 'Aucune question supplémentaire.',
    cancel: 'Annuler',
    next: 'Suivant',
    back: 'Retour',
    submit: 'Ajouter',
    added: 'Assureur ajouté : lancez sa tarification.',
    removeRefused: 'Un assureur choisi ne peut pas être retiré pendant la tarification.',
    incomplete: 'Renseignez les informations demandées par le nouvel assureur.',
  },
} as const;
