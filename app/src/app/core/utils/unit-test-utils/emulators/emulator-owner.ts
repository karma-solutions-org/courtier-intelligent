import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, DocumentData, Firestore, getDoc, initializeFirestore, setDoc } from 'firebase/firestore';
import { environment } from '../../../../../environments/environment.e2e';

/**
 * Les émulateurs vus par leur propriétaire, pour les specs d'intégration (D-05) : les vider, et préparer ce dont un spec
 * part (des comptes avec leurs claims, des documents écrits hors des règles, comme le ferait le backend).
 *
 * Pas d'Angular ici : ces aides tournent dans le navigateur des specs, sans TestBed.
 */
const _CONFIG = environment.firebaseConfig;
const _PROJECT_ID = _CONFIG.projectId;
const _HOST = '127.0.0.1';
const _AUTH_URL = `http://${_HOST}:9099`;
const _FIRESTORE_URL = `http://${_HOST}:8080`;
const _FIRESTORE_PORT = 8080;

/** Le jeton d'administration des émulateurs : ce qu'il envoie passe outre les règles. */
const _OWNER = 'owner';

/** Un compte de l'émulateur Auth, et de quoi le connecter. */
export interface EmulatedUser {
  uid: string;
  email: string;
  password: string;
}

/** Vide Firestore et l'émulateur Auth : un spec part de rien. */
export async function resetEmulators(): Promise<void> {
  await Promise.all([
    _request(`${_FIRESTORE_URL}/emulator/v1/projects/${_PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' }),
    _request(`${_AUTH_URL}/emulator/v1/projects/${_PROJECT_ID}/accounts`, { method: 'DELETE' }),
  ]);
}

let _users = 0;

/**
 * Crée un compte qui se connecte par email et mot de passe, avec les claims `claims`, comme le backend les pose
 * (`ci_cabinet_id`, `ci_role`). Elles ne sont pas vérifiées : un spec peut aussi en donner que le backend ne poserait
 * jamais, pour les voir refusées.
 */
export async function createUser(
  claims: Readonly<Record<string, unknown>>,
  { email = `courtier-${Date.now()}-${_users++}@example.com`, password = 'mot-de-passe-123' } = {},
): Promise<EmulatedUser> {
  const { localId } = await _request<{ localId: string }>(
    `${_AUTH_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${_CONFIG.apiKey}`,
    { method: 'POST', body: { email, password, returnSecureToken: false } },
  );
  await _request(`${_AUTH_URL}/identitytoolkit.googleapis.com/v1/projects/${_PROJECT_ID}/accounts:update`, {
    method: 'POST',
    body: { localId, customAttributes: JSON.stringify(claims) },
  });
  return { uid: localId, email, password };
}

/** Écrit `data` à `path` hors des règles, comme le ferait le backend. */
export async function seed(path: string, data: DocumentData): Promise<void> {
  await setDoc(doc(_ownerFirestore(), path), data);
}

/** Lit le document à `path` hors des règles ; `undefined` s'il n'existe pas. */
export async function readStored(path: string): Promise<DocumentData | undefined> {
  return (await getDoc(doc(_ownerFirestore(), path))).data();
}

const _OWNER_APP = 'emulators-owner';
let _firestore: Firestore | undefined;

function _ownerFirestore(): Firestore {
  if (!_firestore) {
    const app: FirebaseApp = getApps().find(({ name }) => name === _OWNER_APP) ?? initializeApp(_CONFIG, _OWNER_APP);
    _firestore = initializeFirestore(app, {});
    connectFirestoreEmulator(_firestore, _HOST, _FIRESTORE_PORT, { mockUserToken: _OWNER });
  }
  return _firestore;
}

async function _request<T = unknown>(url: string, { method, body }: { method: string; body?: unknown }): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${_OWNER}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${method} ${url} : ${response.status} ${await response.text()}`);
  }
  return (await response.json()) as T;
}
