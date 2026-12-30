/** Choix de l'admin : produits actifs du cabinet et extranets cochés pour chacun (mêmes champs que les règles Firestore). */
export interface CatalogChoicesModel {
  /** Extranets cochés par produit (D-09) : { produit: [assureurs] }. */
  insurersByProduct: Record<string, string[]>;
  enabledProducts: string[];
  /** Assureurs cochés pour au moins un produit, dont le catalogue autorise le clic final automatique et pour lesquels l'admin l'a activé. */
  autoSubmitInsurers: string[];
}
