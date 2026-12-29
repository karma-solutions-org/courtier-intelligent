import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  ACCESSIBILITY_PAGES,
  type AccessibilityPage,
  type PageVisitor,
  type SeededIds,
} from './support/accessibility-pages';
import {
  createAccount,
  resetEmulators,
  seedAssure,
  seedCabinet,
  seedDossier,
  type TestUser,
} from './support/emulators';
import { signIn } from './support/session';

/**
 * L'accessibilité de chaque page routée (D-05) : axe (WCAG 2.1 A et AA) sur ordinateur, puis à la largeur d'un
 * téléphone, où la page ne défile pas non plus horizontalement. La liste des pages est `ACCESSIBILITY_PAGES`.
 */

/** Les règles WCAG vérifiées. */
const _WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** La largeur d'un petit téléphone. */
const _PHONE = { width: 360, height: 780 };

/** L'admin du cabinet, qui ouvre les pages de l'espace. */
const _ADMIN: TestUser = {
  email: 'claire.vidal@cabinet-vidal.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Claire Vidal',
};

/** Un compte dont l'inscription n'est pas terminée. */
const _WITHOUT_CABINET: TestUser = {
  email: 'nouveau.compte@exemple.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Nouveau Compte',
};

let ids: SeededIds;
const pages = new Map<PageVisitor, Page>();

test.beforeAll(async ({ browser }) => {
  await resetEmulators();
  const { cabinetId, uid } = await seedCabinet('Cabinet Vidal', _ADMIN);
  const clientId = await seedAssure(cabinetId, { firstName: 'Paul', lastName: 'Renard' });
  ids = {
    clientId,
    dossierId: await seedDossier(cabinetId, {
      reference: '2026-000201',
      assureId: clientId,
      assignedTo: uid,
      status: 'complet',
    }),
    draftId: await seedDossier(cabinetId, {
      reference: '2026-000202',
      assureId: clientId,
      assignedTo: uid,
      status: 'brouillon',
    }),
  };
  await createAccount(_WITHOUT_CABINET);
  pages.set('visiteur', await _newPage(browser));
  pages.set('admin', await _signedIn(browser, _ADMIN, /\/espace\/tableau-de-bord$/));
  pages.set('sans-cabinet', await _signedIn(browser, _WITHOUT_CABINET, /\/creer-mon-cabinet$/));
});

test.afterAll(async () => {
  await Promise.all([...pages.values()].map((page) => page.context().close()));
});

for (const accessibilityPage of ACCESSIBILITY_PAGES) {
  test(`doit être accessible, sur ordinateur et sur téléphone, quand ${_who(accessibilityPage.visitor)} ouvre « ${accessibilityPage.route || '/'} »`, async () => {
    // étant donné
    const page = pages.get(accessibilityPage.visitor)!;
    await page.setViewportSize({ width: 1280, height: 800 });

    // quand
    await _open(page, accessibilityPage);

    // alors
    expect.soft(await _violations(page), 'sur ordinateur').toEqual([]);
    await page.setViewportSize(_PHONE);
    await _open(page, accessibilityPage);
    expect.soft(await _overflowing(page), 'éléments qui débordent sur téléphone').toEqual([]);
    expect.soft(await _violations(page), 'sur téléphone').toEqual([]);
  });
}

function _who(visitor: PageVisitor): string {
  return { visiteur: 'un visiteur', 'sans-cabinet': 'un compte sans cabinet', admin: "l'admin" }[
    visitor
  ];
}

async function _newPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

async function _signedIn(browser: Browser, user: TestUser, landing: RegExp): Promise<Page> {
  const page = await _newPage(browser);
  if (landing.source.includes('tableau-de-bord')) {
    await signIn(page, user);
    return page;
  }
  await page.goto('/connexion');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(landing);
  return page;
}

/** Ouvre la page et attend son titre principal : ses données sont alors chargées. */
async function _open(page: Page, accessibilityPage: AccessibilityPage): Promise<void> {
  await page.goto(accessibilityPage.url(ids));
  await expect(page.locator('h1').first()).toBeVisible();
}

/** Les violations axe, réduites à ce qui se lit dans un rapport : la règle, et les éléments en cause. */
async function _violations(page: Page): Promise<{ rule: string; targets: string[] }[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(_WCAG_TAGS).analyze();
  return violations.map((violation) => ({
    rule: `${violation.id} (${violation.impact})`,
    targets: violation.nodes.map((node) => node.target.join(' ')),
  }));
}

/** Les éléments qui dépassent à droite quand la page défile horizontalement (vide sinon), les plus hauts d'abord. */
function _overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= width) return [];
    const wide = [...document.body.querySelectorAll('*')].filter(
      (element) => element.getBoundingClientRect().right > width + 1,
    );
    return wide
      .filter((element) => !wide.includes(element.parentElement as Element))
      .slice(0, 5)
      .map((element) => `${element.tagName.toLowerCase()}.${[...element.classList].join('.')}`);
  });
}
