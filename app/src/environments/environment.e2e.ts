// Tests E2E (D-05) : l'app sur les émulateurs du backend, projet demo-courtier-intelligent.
// Un projet « demo-* » n'atteint jamais un vrai projet Firebase : la clé et les domaines sont factices.
export const environment = {
  production: false,
  useEmulators: true,
  /** Pas de détection de l'extension Chrome pendant les E2E. */
  extensionId: 'bieogfgbklgchhpenhgahefemenhiiag',
  firebaseConfig: {
    apiKey: 'demo-api-key',
    authDomain: 'demo-courtier-intelligent.firebaseapp.com',
    projectId: 'demo-courtier-intelligent',
    storageBucket: 'demo-courtier-intelligent.appspot.com',
    messagingSenderId: '000000000000',
    appId: '1:000000000000:web:0000000000000000000000',
    measurementId: '',
  },
};
