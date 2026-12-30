/** Chemins de l'espace connecté (/espace/...). */
export class CabinetRouteContainerModel {
  static readonly DASHBOARD_ROUTE = { path: 'tableau-de-bord', url: '/espace/tableau-de-bord' };
  static readonly DOSSIERS_ROUTE = { path: 'dossiers', url: '/espace/dossiers' };
  static readonly DOSSIER_NEW_ROUTE = { path: 'nouveau', url: '/espace/dossiers/nouveau' };
  static readonly DOSSIERS_TO_PROCESS_ROUTE = { path: 'a-traiter', url: '/espace/dossiers/a-traiter' };
  static readonly CLIENTS_ROUTE = { path: 'clients', url: '/espace/clients' };
  static readonly CLIENT_NEW_ROUTE = { path: 'nouveau', url: '/espace/clients/nouveau' };
  /** Espace d'un client : point d'entrée de tous ses dossiers. */
  static clientUrl(clientId: string): string {
    return `${CabinetRouteContainerModel.CLIENTS_ROUTE.url}/${clientId}`;
  }

  /** Clients et dossiers supprimés, restaurables (admin). */
  static readonly TRASH_ROUTE = { path: 'corbeille', url: '/espace/corbeille' };
  static readonly SETTINGS_ROUTE = { path: 'parametres', url: '/espace/parametres' };
  /** Paramètres ouverts sur « Assureurs et produits » (`tab` : rang de l'onglet, voir TabQueryParamDirective). */
  static readonly SETTINGS_CATALOG_ROUTE = { url: '/espace/parametres', queryParams: { tab: 2 } };
}
