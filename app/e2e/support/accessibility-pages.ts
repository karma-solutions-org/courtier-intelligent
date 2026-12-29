/**
 * Les pages routées de l'app, vérifiées par axe (`e2e/accessibility.spec.ts`). `route` est le chemin tel que le
 * routeur le déclare (sans « / » initial, `:param` compris) : le spec `routes.accessibility.spec.ts` de l'app
 * échoue quand une page routée n'est ni ici ni dans `ACCESSIBILITY_EXCLUSIONS`. Ce fichier n'importe rien : il est
 * lu par Playwright et par Vitest.
 */

/** Qui ouvre la page : un visiteur, un compte sans cabinet, ou l'admin d'un cabinet. */
export type PageVisitor = 'visiteur' | 'sans-cabinet' | 'admin';

/** Les ids des données injectées, pour les pages à `:param`. */
export interface SeededIds {
  clientId: string;
  dossierId: string;
  draftId: string;
}

export interface AccessibilityPage {
  route: string;
  visitor: PageVisitor;
  url: (ids: SeededIds) => string;
}

export const ACCESSIBILITY_PAGES: AccessibilityPage[] = [
  { route: '', visitor: 'visiteur', url: () => '/' },
  { route: 'connexion', visitor: 'visiteur', url: () => '/connexion' },
  { route: 'inscription', visitor: 'visiteur', url: () => '/inscription' },
  { route: 'mot-de-passe-oublie', visitor: 'visiteur', url: () => '/mot-de-passe-oublie' },
  { route: 'invitation', visitor: 'visiteur', url: () => '/invitation' },
  { route: 'appareil-non-autorise', visitor: 'visiteur', url: () => '/appareil-non-autorise' },
  {
    route: 'session-ouverte-ailleurs',
    visitor: 'visiteur',
    url: () => '/session-ouverte-ailleurs',
  },
  { route: '**', visitor: 'visiteur', url: () => '/page-qui-n-existe-pas' },
  { route: 'creer-mon-cabinet', visitor: 'sans-cabinet', url: () => '/creer-mon-cabinet' },
  { route: 'espace/tableau-de-bord', visitor: 'admin', url: () => '/espace/tableau-de-bord' },
  { route: 'espace/dossiers', visitor: 'admin', url: () => '/espace/dossiers' },
  { route: 'espace/dossiers/nouveau', visitor: 'admin', url: () => '/espace/dossiers/nouveau' },
  { route: 'espace/dossiers/a-traiter', visitor: 'admin', url: () => '/espace/dossiers/a-traiter' },
  {
    route: 'espace/dossiers/:id/brouillon',
    visitor: 'admin',
    url: (ids) => `/espace/dossiers/${ids.draftId}/brouillon`,
  },
  {
    route: 'espace/dossiers/:id',
    visitor: 'admin',
    url: (ids) => `/espace/dossiers/${ids.dossierId}`,
  },
  { route: 'espace/clients', visitor: 'admin', url: () => '/espace/clients' },
  { route: 'espace/clients/nouveau', visitor: 'admin', url: () => '/espace/clients/nouveau' },
  {
    route: 'espace/clients/:id',
    visitor: 'admin',
    url: (ids) => `/espace/clients/${ids.clientId}`,
  },
  { route: 'espace/parametres', visitor: 'admin', url: () => '/espace/parametres' },
  { route: 'espace/corbeille', visitor: 'admin', url: () => '/espace/corbeille' },
];

/** Les pages routées qu'axe ne vérifie pas, avec la raison. Vide aujourd'hui. */
export const ACCESSIBILITY_EXCLUSIONS: { route: string; reason: string }[] = [];
