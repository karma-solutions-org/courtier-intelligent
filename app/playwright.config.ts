import { defineConfig, devices } from '@playwright/test';

const _PORT = 4300;
/** L'extranet de démo que l'extension remplit (`extension/demo-extranet/`, assureur `assureur-test-local`). */
const _EXTRANET_PORT = 8090;

/**
 * Les tests E2E (D-05) : l'app servie en configuration `e2e`, branchée sur les émulateurs du backend, pilotée
 * dans Chromium. À lancer avec `npm run test:e2e`, qui démarre d'abord les émulateurs.
 */
export default defineConfig({
  testDir: 'e2e',
  // L'extension, construite pour les E2E : `e2e/support/extension.ts` la charge.
  globalSetup: './e2e/support/global-setup.ts',
  outputDir: 'test-results/e2e',
  // Chaque test vide les émulateurs qu'il partage avec les autres : un test à la fois.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? [['github'], ['list']] : 'list',
  // Le premier appel d'une function démarre son worker dans l'émulateur : plus long que les 5 s par défaut.
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://localhost:${_PORT}`,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `npx ng serve --configuration e2e --port ${_PORT}`,
      url: `http://localhost:${_PORT}`,
      reuseExistingServer: !process.env['CI'],
      timeout: 300_000,
    },
    {
      command: `node scripts/serve-static.mjs ../extension/demo-extranet ${_EXTRANET_PORT}`,
      url: `http://localhost:${_EXTRANET_PORT}/index.html`,
      reuseExistingServer: !process.env['CI'],
    },
  ],
});
