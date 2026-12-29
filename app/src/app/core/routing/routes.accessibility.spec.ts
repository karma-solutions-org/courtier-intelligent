import { Route, Routes } from '@angular/router';
import {
  ACCESSIBILITY_EXCLUSIONS,
  ACCESSIBILITY_PAGES,
} from '../../../../e2e/support/accessibility-pages';
import { ROUTES } from './routes';

/** Les chemins des pages routées (ni redirections ni layouts), zones lazy comprises. */
async function routedPages(routes: Routes, parent = ''): Promise<string[]> {
  const pages: string[] = [];
  for (const route of routes) {
    if (route.redirectTo !== undefined) continue;
    const path = [parent, route.path ?? ''].filter(Boolean).join('/');
    const children = [...(route.children ?? []), ...(await _lazyChildren(route))];
    // Une route qui a des enfants est un layout (l'espace connecté) : ses pages sont ses enfants.
    if ((route.component || route.loadComponent) && children.length === 0) pages.push(path);
    pages.push(...(await routedPages(children, path)));
  }
  return pages;
}

async function _lazyChildren(route: Route): Promise<Routes> {
  if (!route.loadChildren) return [];
  const loaded = await route.loadChildren();
  return Array.isArray(loaded) ? loaded : [];
}

describe('les routes de l’app', () => {
  it('doit avoir chaque page routée dans la liste vérifiée par axe, ou exclue avec une raison', async () => {
    // étant donné
    const listed = new Set(
      [...ACCESSIBILITY_PAGES, ...ACCESSIBILITY_EXCLUSIONS].map((page) => page.route),
    );

    // quand
    const pages = await routedPages(ROUTES);

    // alors
    expect(pages.filter((page) => !listed.has(page))).toEqual([]);
  });

  it('doit ne lister que des pages qui existent', async () => {
    // quand
    const pages = new Set(await routedPages(ROUTES));

    // alors
    expect(
      ACCESSIBILITY_PAGES.map((page) => page.route).filter((route) => !pages.has(route)),
    ).toEqual([]);
  });
});
