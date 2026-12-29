import { Assure, CanonicalData, CanonicalPath, Dossier, DossierEvent, Insurer, Member, OcrField, Product } from '@shared';
import { NoticeState } from '../../../../../core/store-features/with-notice';
import { AnswerPatch } from '../../services/dossiers.service';

/** Taille d'une tranche de l'historique (défilement infini). */
export const EVENTS_PAGE_SIZE = 20;

/** idle : rien à enregistrer · dirty : modifications en attente · saving · saved · error. */
export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export interface DossierState {
  /** Écritures de la couverture (enregistrement, validation) en file ou en cours : le bouton reste grisé. */
  needPending: number;
  selectedId: string | null;
  dossier: Dossier | null;
  /** Vrai dès la première réponse de Firestore. */
  loaded: boolean;
  events: DossierEvent[];
  /** Événements demandés à Firestore : grandit d'une tranche à chaque fin de défilement de l'historique. */
  eventsLimit: number;
  eventsHasMore: boolean;
  eventsLoadingMore: boolean;
  members: Member[];
  products: Product[];
  /** Catalogue des assureurs (onglet Tarification, historique). */
  insurers: Insurer[];
  /**
   * Extranets choisis pour ce dossier (étape « Extranets ») : seules leurs questions sont posées, et seuls eux sont
   * tarifés. Vide : ceux du cabinet. Enregistré sur le dossier (`insurerIds`).
   */
  selectedInsurers: string[];
  assure: Assure | null;
  /** Réponses affichées : copie locale du dossier, modifiée à la frappe (l'enregistrement suit). */
  answers: CanonicalData;
  /** Dossier dont les réponses locales ont été initialisées (les mises à jour du serveur n'écrasent pas la saisie). */
  answersFor: string | null;
  /** Modifications pas encore envoyées. */
  pending: AnswerPatch;
  editTick: number;
  /** Section du questionnaire affichée (reprise là où le courtier s'était arrêté). */
  sectionIndex: number;
  /** Sauvegarde automatique : active pendant la saisie du brouillon, désactivée sur l'onglet Infos (bouton Enregistrer). */
  autosave: boolean;
  saveStatus: SaveStatus;
  error: string | null;
  successMessage: string | null;
  /** Classement sans suite en cours. */
  closing: boolean;
  /** Mise à la corbeille : en cours, faite (la fiche revient à l'espace du client) ou en échec. */
  removeStatus: 'idle' | 'pending' | 'done' | 'failed';
  /** Pièces du client en cours de lecture : un écran couvre le formulaire du brouillon jusqu'au remplissage. */
  clientPiecesReading: boolean;
  /** Valeurs incertaines lues dans les documents, pour des champs encore vides : à confirmer par le courtier. */
  readToConfirm: OcrField[];
  /** Documents du dossier que l'IA sait lire, avec leurs valeurs lues (chargés pour l'ajout d'un assureur). */
  readableDocuments: { id: string; fields: OcrField[] }[];
  /** Relecture des documents demandée par le courtier : en cours, ou en échec. */
  documentsReread: 'idle' | 'reading' | 'failed';
  /** Ajout d'assureurs pendant la tarification en file ou en cours : le bouton reste grisé. */
  addingInsurers: boolean;
  /** Réponses reprises confirmées par le courtier (« C'est à jour »), en attendant la mise à jour du dossier. */
  confirmed: CanonicalPath[];
}

/** État complet vu par les features du dossier (le message ponctuel vient de `withNotice`). */
export type DossierStoreState = DossierState & NoticeState;

export const initialDossierState: DossierState = {
  needPending: 0,
  selectedId: null,
  dossier: null,
  loaded: false,
  events: [],
  eventsLimit: EVENTS_PAGE_SIZE,
  eventsHasMore: false,
  eventsLoadingMore: false,
  members: [],
  products: [],
  insurers: [],
  selectedInsurers: [],
  assure: null,
  answers: {},
  answersFor: null,
  pending: {},
  editTick: 0,
  sectionIndex: 0,
  autosave: true,
  saveStatus: 'idle',
  error: null,
  successMessage: null,
  closing: false,
  removeStatus: 'idle',
  clientPiecesReading: false,
  readToConfirm: [],
  readableDocuments: [],
  documentsReread: 'idle',
  addingInsurers: false,
  confirmed: [],
};
