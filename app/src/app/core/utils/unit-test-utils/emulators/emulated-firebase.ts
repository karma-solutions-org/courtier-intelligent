import { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, connectAuthEmulator, inMemoryPersistence, initializeAuth } from 'firebase/auth';
import { connectFirestoreEmulator, Firestore, initializeFirestore, terminate } from 'firebase/firestore';
import { connectFunctionsEmulator, Functions, getFunctions } from 'firebase/functions';
import { connectStorageEmulator, FirebaseStorage, getStorage } from 'firebase/storage';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../../environments/environment.e2e';
import { AuthenticationProvider, FireauthProvider } from '../../../providers/authentication.provider';
import { BackendProvider, FirebaseFunctionsProvider } from '../../../providers/backend.provider';
import { DatabaseProvider, FirestoreProvider } from '../../../providers/database.provider';
import { FIREBASE_AUTH, FIREBASE_FUNCTIONS, FIREBASE_STORAGE, FIRESTORE } from '../../../providers/firebase';
import { FirestorageProvider, StorageProvider } from '../../../providers/storage.provider';
import { EmulatedUser } from './emulator-owner';

/**
 * Firebase sur les émulateurs, pour un spec d'intégration (D-05) : les vrais providers de l'app, si bien qu'un service
 * lit et écrit à travers les règles de sécurité et appelle les vraies functions. Ce qu'un spec prépare hors des règles
 * passe par `emulator-owner.ts`.
 *
 * Firebase n'accepte qu'un réglage par instance, et chaque TestBed le redemande : les instances sont créées une fois par
 * fichier de spec et partagées. Appeler `cleanUpEmulatedFirebase` après chaque test.
 */
const _HOST = '127.0.0.1';
/** Même région que les Cloud Functions de courtier-intelligent-back. */
const _REGION = 'europe-west3';
const _EMULATED_APP = 'emulated-app';

export function provideEmulatedFirebase(): Provider[] {
  return [
    { provide: FIREBASE_AUTH, useValue: async () => _instances().auth },
    { provide: FIRESTORE, useValue: async () => _firestore() },
    { provide: FIREBASE_FUNCTIONS, useValue: async () => _instances().functions },
    { provide: FIREBASE_STORAGE, useValue: async () => _instances().storage },
    { provide: AuthenticationProvider, useClass: FireauthProvider },
    { provide: DatabaseProvider, useClass: FirestoreProvider },
    { provide: BackendProvider, useClass: FirebaseFunctionsProvider },
    { provide: StorageProvider, useClass: FirestorageProvider },
  ];
}

/** Connecte `user` par le provider d'authentification de l'app, en mémoire seulement : rien ne reste pour le run suivant. */
export async function signIn(user: EmulatedUser): Promise<void> {
  await firstValueFrom(TestBed.inject(AuthenticationProvider).signIn(user.email, user.password));
}

/**
 * Ouvre la session de cet appareil comme l'app à la connexion (function `sessions-ouvrir`) : les règles n'ouvrent les
 * données du cabinet qu'à la session en cours.
 */
export async function openSession(): Promise<void> {
  await firstValueFrom(
    TestBed.inject(BackendProvider).call('sessions-ouvrir', { deviceId: crypto.randomUUID(), appareil: 'Spec d’intégration' }),
  );
}

/**
 * Ne laisse rien au test suivant : le compte connecté est déconnecté, et Firestore est fermé. Son cache garderait
 * sinon les documents lus, et les rendrait à la première lecture du test suivant, même une fois l'émulateur vidé.
 */
export async function cleanUpEmulatedFirebase(): Promise<void> {
  await _instances().auth.signOut();
  if (_firestoreOfTest) {
    await terminate(_firestoreOfTest);
    _firestoreOfTest = undefined;
  }
}

interface _Instances {
  app: FirebaseApp;
  auth: Auth;
  functions: Functions;
  storage: FirebaseStorage;
}

let _made: _Instances | undefined;
let _firestoreOfTest: Firestore | undefined;

/** Firestore du test en cours, ouvert à sa première demande. */
function _firestore(): Firestore {
  if (!_firestoreOfTest) {
    _firestoreOfTest = initializeFirestore(_instances().app, { ignoreUndefinedProperties: true });
    connectFirestoreEmulator(_firestoreOfTest, _HOST, 8080);
  }
  return _firestoreOfTest;
}

function _instances(): _Instances {
  if (!_made) {
    const app =
      getApps().find(({ name }) => name === _EMULATED_APP) ?? initializeApp(environment.firebaseConfig, _EMULATED_APP);
    const auth = initializeAuth(app, { persistence: inMemoryPersistence });
    connectAuthEmulator(auth, `http://${_HOST}:9099`, { disableWarnings: true });
    const functions = getFunctions(app, _REGION);
    connectFunctionsEmulator(functions, _HOST, 5001);
    const storage = getStorage(app);
    connectStorageEmulator(storage, _HOST, 9199);
    _made = { app, auth, functions, storage };
  }
  return _made;
}
