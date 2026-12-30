import { type App, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { type DocumentData, FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { computeEffectiveLimits, DEFAULT_PLAN_ID } from '../../../shared/limits';
import type { Plan } from '../../../shared/models';
import type { DossierStatus } from '../../../shared/statuses';

/**
 * Les émulateurs vus par les tests, avec les droits du SDK Admin : ils sont vidés avant chaque test, et les données
 * d'un test y sont injectées hors des règles, comme le ferait le backend. `firebase emulators:exec` pose
 * FIRESTORE_EMULATOR_HOST et FIREBASE_AUTH_EMULATOR_HOST pour le processus des tests.
 */
const _PROJECT_ID = 'demo-courtier-intelligent';

/** Le catalogue, publié une fois au démarrage des émulateurs (backend `emulators-e2e.mjs`) : jamais vidé. */
const _CATALOG = new Set(['ci_plans', 'ci_insurers', 'ci_products', 'ci_guaranteeSynonyms']);

/** Le produit du catalogue que les tests activent. */
export const PRODUCT_ID = 'auto';

function _app(): App {
  if (!process.env['FIRESTORE_EMULATOR_HOST'] || !process.env['FIREBASE_AUTH_EMULATOR_HOST']) {
    throw new Error(
      'Les émulateurs ne sont pas démarrés : lancez les tests avec `npm run test:e2e`.',
    );
  }
  return getApps()[0] ?? initializeApp({ projectId: _PROJECT_ID });
}

function _db() {
  return getFirestore(_app());
}

/** Un compte de l'émulateur Auth, avec son mot de passe. */
export interface TestUser {
  email: string;
  password: string;
  displayName: string;
}

/** Un cabinet injecté, et l'uid de son admin. */
export interface SeededCabinet {
  cabinetId: string;
  uid: string;
}

export type Role = 'admin' | 'courtier';

/** Vide les comptes et toutes les données hors catalogue. */
export async function resetEmulators(): Promise<void> {
  const auth = getAuth(_app());
  const { users } = await auth.listUsers(1000);
  await auth.deleteUsers(users.map((user) => user.uid));

  const db = _db();
  const collections = await db.listCollections();
  await Promise.all(
    collections
      .filter((collection) => !_CATALOG.has(collection.id))
      .map((collection) => db.recursiveDelete(collection)),
  );
}

/**
 * Crée un cabinet et son admin, comme le fait `createCabinet` dans le backend : le compte, ses claims `ci_`, le verrou
 * `ci_userCabinets`, le cabinet sur l'offre par défaut, avec le produit `PRODUCT_ID` activé et tous ses extranets cochés, et le membre admin actif.
 */
export async function seedCabinet(name: string, admin: TestUser): Promise<SeededCabinet> {
  const db = _db();
  const plan = (await db.doc(`ci_plans/${DEFAULT_PLAN_ID}`).get()).data() as Plan | undefined;
  const cabinet = db.collection('ci_cabinets').doc();
  const { uid } = await getAuth(_app()).createUser(admin);
  const insurers = await db
    .collection('ci_insurers')
    .where('productsSupported', 'array-contains', PRODUCT_ID)
    .get();
  await cabinet.set({
    name,
    orias: null,
    active: true,
    planId: DEFAULT_PLAN_ID,
    overrides: null,
    limits: computeEffectiveLimits(plan, null),
    ownerUid: uid,
    insurersByProduct: { [PRODUCT_ID]: insurers.docs.map((insurer) => insurer.id) },
    enabledProducts: [PRODUCT_ID],
    createdAt: FieldValue.serverTimestamp(),
  });
  await _attach(cabinet.id, uid, admin, 'admin');
  return { cabinetId: cabinet.id, uid };
}

/** Un compte sans cabinet (inscription pas terminée) ; rend son uid. */
export async function createAccount(user: TestUser): Promise<string> {
  return (await getAuth(_app()).createUser(user)).uid;
}

/** Ajoute au cabinet un membre actif de rôle `role`, avec son compte et ses claims ; rend son uid. */
export async function addMember(cabinetId: string, user: TestUser, role: Role): Promise<string> {
  const { uid } = await getAuth(_app()).createUser(user);
  await _attach(cabinetId, uid, user, role);
  return uid;
}

async function _attach(cabinetId: string, uid: string, user: TestUser, role: Role): Promise<void> {
  const db = _db();
  const batch = db.batch();
  batch.create(db.doc(`ci_userCabinets/${uid}`), {
    cabinetId,
    role,
    at: FieldValue.serverTimestamp(),
  });
  batch.set(db.doc(`ci_cabinets/${cabinetId}/ci_members/${uid}`), {
    email: user.email,
    displayName: user.displayName,
    role,
    status: 'active',
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  await getAuth(_app()).setCustomUserClaims(uid, { ci_cabinet_id: cabinetId, ci_role: role });
}

/** Un client particulier du cabinet, comme `assures-creer` l'écrit ; rend son id. */
export async function seedAssure(
  cabinetId: string,
  assure: { firstName: string; lastName: string; deletedAt?: Date },
): Promise<string> {
  const reference = _db().collection(`ci_cabinets/${cabinetId}/ci_assures`).doc();
  await reference.set({
    type: 'particulier',
    firstName: assure.firstName,
    lastName: assure.lastName,
    createdBy: 'e2e',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    ...(assure.deletedAt
      ? { deletedAt: Timestamp.fromDate(assure.deletedAt), deletedBy: 'e2e' }
      : {}),
  });
  return reference.id;
}

/** Un dossier du cabinet, comme `dossiers-creer` puis le questionnaire le laissent ; rend son id. */
export async function seedDossier(
  cabinetId: string,
  dossier: {
    reference: string | null;
    assureId: string;
    assignedTo: string;
    status: DossierStatus;
    /** Les réponses, par chemin canonique ; vide par défaut. */
    data?: Record<string, unknown>;
    /** Les extranets choisis pour le dossier. */
    insurerIds?: string[];
    /** Le besoin du client validé : le dossier peut être tarifé. */
    needValidated?: boolean;
  },
): Promise<string> {
  const { data = {}, insurerIds, needValidated, ...fields } = dossier;
  const reference = _db().collection(`ci_cabinets/${cabinetId}/ci_dossiers`).doc();
  await reference.set({
    ...fields,
    productId: PRODUCT_ID,
    data,
    ...(insurerIds ? { insurerIds } : {}),
    completeness: { ok: dossier.status !== 'brouillon', missing: [] },
    needAnalysis: needValidated
      ? {
          coverageLevel: 'tous_risques',
          budgetMax: 700,
          maxDeductible: 300,
          mandatoryGuarantees: ['RC'],
          niceToHave: [],
          notes: null,
          validatedAt: FieldValue.serverTimestamp(),
        }
      : null,
    decision: null,
    proposal: null,
    outcome: null,
    createdBy: dossier.assignedTo,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return reference.id;
}

/** Un document du dossier déjà lu par l'IA (elle n'existe pas dans les émulateurs), avec les valeurs qu'elle y a lues. */
export async function seedReadDocument(
  cabinetId: string,
  dossierId: string,
  ocrFields: { canonicalPath: string; value: unknown; confidence: number }[],
  type: 'carte_grise' | 'permis' = 'carte_grise',
): Promise<void> {
  await _db()
    .collection(`ci_cabinets/${cabinetId}/ci_dossiers/${dossierId}/ci_documents`)
    .add({
      type,
      status: 'analyzed',
      fileName: 'carte-grise.pdf',
      storagePath: `cabinets/${cabinetId}/dossiers/${dossierId}/documents/carte-grise.pdf`,
      ocrFields,
      createdBy: 'e2e',
      createdAt: FieldValue.serverTimestamp(),
    });
}

/**
 * Ajoute au produit des questions obligatoires découvertes sur l'extranet d'un assureur, comme `champs-signaler` ; rend
 * de quoi remettre le catalogue comme avant (il n'est publié qu'une fois pour tous les tests).
 */
export async function seedDiscoveredQuestions(
  insurerId: string,
  questions: Record<string, unknown>[],
): Promise<() => Promise<void>> {
  const product = _db().doc(`ci_products/${PRODUCT_ID}`);
  const questionnaireSchema = (await product.get()).get('questionnaireSchema') as unknown[];
  const source = { insurerId, origin: 'http://localhost', fieldKey: 'e2e', required: true };
  const section = {
    title: 'Questions des extranets',
    discovered: true,
    questions: questions.map((question) => ({
      ...question,
      required: true,
      discoveredOn: [source],
    })),
  };
  await product.update({ questionnaireSchema: [...questionnaireSchema, section] });
  return async () => void (await product.update({ questionnaireSchema }));
}

/**
 * Ajoute au catalogue le produit Habitation, géré seulement par `habitationOnly` (un extranet d'essai) et, en plus de
 * l'Auto, par `both` ; rend de quoi remettre le catalogue comme avant.
 */
export async function seedHabitation(habitationOnly: string, both: string): Promise<() => Promise<void>> {
  const db = _db();
  const product = db.doc('ci_products/habitation');
  const only = db.doc(`ci_insurers/${habitationOnly}`);
  const mixed = db.doc(`ci_insurers/${both}`);
  await product.set({
    name: 'Habitation',
    active: true,
    questionnaireSchema: [],
    guaranteeCatalog: [],
  });
  await only.update({ productsSupported: ['habitation'] });
  await mixed.update({ productsSupported: [PRODUCT_ID, 'habitation'] });
  return async () => {
    await only.update({ productsSupported: [PRODUCT_ID] });
    await mixed.update({ productsSupported: [PRODUCT_ID] });
    await product.delete();
  };
}

/** Change les extranets cochés par le cabinet pour chaque produit. */
export async function tickInsurers(
  cabinetId: string,
  insurersByProduct: Record<string, string[]>,
): Promise<void> {
  await _db().doc(`ci_cabinets/${cabinetId}`).update({ insurersByProduct });
}

/** Les réponses enregistrées d'un dossier, par chemin canonique. */
export async function readAnswers(
  cabinetId: string,
  dossierId: string,
): Promise<Record<string, unknown>> {
  const dossier = await _db().doc(`ci_cabinets/${cabinetId}/ci_dossiers/${dossierId}`).get();
  return (dossier.get('data') as Record<string, unknown> | undefined) ?? {};
}

/** Les documents d'une collection, lus hors des règles. */
export async function readCollection(path: string): Promise<DocumentData[]> {
  return (await _db().collection(path).get()).docs.map((document) => document.data());
}
