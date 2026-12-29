import { test as base, chromium, expect, type Browser, type Page } from '@playwright/test';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

/** Le build `--e2e` de l'extension (`npm run build:e2e` dans `extension/`). */
const _EXTENSION_DIR = path.resolve(__dirname, '../../../extension/dist');

/** Identifiant fixé par la clé publique du build `--e2e` ; l'app servie pour les E2E le connaît. */
export const EXTENSION_ID = 'bieogfgbklgchhpenhgahefemenhiiag';

/** Le peu de l'API des extensions dont le fixture a besoin, évalué dans une page de l'extension. */
declare const chrome: {
  windows: { getCurrent(): Promise<{ id?: number }> };
  sidePanel: { open(options: { windowId: number }): Promise<void> };
};

const _PANEL_URL = `chrome-extension://${EXTENSION_ID}/sidepanel/sidepanel.html`;

/** Un port libre, pour le protocole de débogage du navigateur. */
function _freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

/**
 * Les tests qui ont besoin de l'extension : Chromium avec l'extension chargée, dans un profil neuf par test (une
 * extension ne se charge que dans un contexte persistant). `page` est le premier onglet de ce navigateur.
 */
export const test = base.extend<{ debugPort: number; sidePanel: () => Promise<Page> }>({
  // Playwright lit les fixtures dont dépend celle-ci dans ce premier argument : aucune ici.
  // eslint-disable-next-line no-empty-pattern
  debugPort: async ({}, use) => use(await _freePort()),
  context: async ({ baseURL, locale, timezoneId, debugPort }, use) => {
    const manifest = path.join(_EXTENSION_DIR, 'manifest.json');
    if (!fs.existsSync(manifest) || !JSON.parse(fs.readFileSync(manifest, 'utf8')).key) {
      throw new Error('Extension absente : lancer `npm run build:e2e` dans extension/.');
    }
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      baseURL,
      locale,
      timezoneId,
      args: [
        `--disable-extensions-except=${_EXTENSION_DIR}`,
        `--load-extension=${_EXTENSION_DIR}`,
        `--remote-debugging-port=${debugPort}`,
      ],
    });
    if (!context.serviceWorkers().length) await context.waitForEvent('serviceworker');
    await use(context);
    await context.close();
  },
  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()));
  },
  /**
   * Ouvre le vrai side panel de l'extension. Il n'accepte de commandes que de lui-même (jamais d'un onglet) : ouvert
   * par un clic (Chrome l'exige), il n'est visible de Playwright qu'au travers d'une connexion CDP au navigateur.
   */
  sidePanel: async ({ context, debugPort }, use) => {
    let cdp: Browser | undefined;
    await use(async () => {
      const opener = await context.newPage();
      await opener.goto(`chrome-extension://${EXTENSION_ID}/icons/icon-128.png`);
      await opener.evaluate(async () => {
        const { id } = await chrome.windows.getCurrent();
        document.body.addEventListener(
          'click',
          () => void chrome.sidePanel.open({ windowId: id! }),
        );
      });
      await opener.mouse.click(10, 10);
      cdp = await chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`);
      let panel: Page | undefined;
      await expect(async () => {
        panel = cdp!
          .contexts()
          .flatMap((c) => c.pages())
          .find((p) => p.url() === _PANEL_URL);
        expect(panel).toBeDefined();
      }).toPass();
      return panel!;
    });
    await cdp?.close();
  },
});

export { expect } from '@playwright/test';
