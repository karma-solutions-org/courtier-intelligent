import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Insurer, Product, supportsProduct } from '@shared';
import { CatalogChoicesModel } from '../../../models/catalog-choices.model';
import { SETTINGS_STRUCTURE } from '../settings.structure';

/**
 * L'admin choisit les produits actifs de son cabinet et, pour chacun, les extranets à utiliser (D-09). Le catalogue (extranets compris) est publié depuis
 * le dépôt back : il n'est ni complété ni modifié ici.
 */
@Component({
  selector: 'app-catalog-panel',
  imports: [MatButtonModule, MatCheckboxModule, MatIconModule, MatSlideToggleModule],
  templateUrl: './catalog-panel-presentation.component.html',
  styleUrls: ['../settings.scss', './catalog-panel-presentation.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogPanelPresentationComponent {
  readonly products = input<Product[]>([]);
  readonly insurers = input<Insurer[]>([]);
  /** Choix actuels du cabinet. */
  readonly enabledProducts = input<string[]>([]);
  /** Extranets cochés par produit : { produit: [assureurs] }. */
  readonly insurersByProduct = input<Record<string, string[]>>({});
  readonly autoSubmitInsurers = input<string[]>([]);
  readonly isPending = input(false);
  readonly saved = output<CatalogChoicesModel>();

  protected readonly structure = SETTINGS_STRUCTURE.catalog;

  /** Sélection en cours d'édition : repart des choix du cabinet quand ils changent. */
  protected readonly selectedProducts = linkedSignal(() => this.enabledProducts());
  protected readonly selectedInsurers = linkedSignal(() => this.insurersByProduct());
  protected readonly selectedAutoSubmit = linkedSignal(() => this.autoSubmitInsurers());

  /** Une case par produit coché ; aucun coché : tous sont proposés au cabinet, donc une case pour chacun. */
  protected readonly productColumns = computed(() => {
    const selected = this.products().filter(product => this.selectedProducts().includes(product.id));
    return selected.length ? selected : this.products();
  });

  /** Catalogue pas encore lu : enregistrer effacerait les choix du cabinet. */
  protected readonly catalogReady = computed(() => this.products().length > 0 && this.insurers().length > 0);

  /** Un assureur du catalogue autorise le clic final automatique : l'explication s'affiche au-dessus de la liste. */
  protected readonly hasAutoSubmitInsurer = computed(() => this.insurers().some(insurer => insurer.autoSubmitAllowed === true));

  protected supports(insurer: Insurer, product: Product): boolean {
    return supportsProduct(insurer, product.id);
  }

  /** Coché pour ce produit ; jamais pour un produit que l'extranet ne gère pas. */
  protected isTicked(insurer: Insurer, product: Product): boolean {
    return this.supports(insurer, product) && !!this.selectedInsurers()[product.id]?.includes(insurer.id);
  }

  /** Le clic final automatique se propose pour un assureur coché pour au moins un produit et dont le catalogue l'autorise (CGU). */
  protected canAutoSubmit(insurer: Insurer): boolean {
    return insurer.autoSubmitAllowed === true && this.products().some(product => this.isTicked(insurer, product));
  }

  protected toggleAutoSubmit(id: string, checked: boolean): void {
    this.selectedAutoSubmit.update(ids => toggle(ids, id, checked));
  }

  protected questionCount(product: Product): number {
    return product.questionnaireSchema.reduce((count, section) => count + section.questions.length, 0);
  }

  protected toggleProduct(id: string, checked: boolean): void {
    this.selectedProducts.update(ids => toggle(ids, id, checked));
  }

  protected toggleInsurer(productId: string, insurerId: string, checked: boolean): void {
    this.selectedInsurers.update(byProduct => ({ ...byProduct, [productId]: toggle(byProduct[productId] ?? [], insurerId, checked) }));
  }

  /** Un choix qui n'est plus au catalogue (assureur ou produit retiré) n'est pas réenregistré. */
  protected save(): void {
    this.saved.emit({
      enabledProducts: inCatalog(this.selectedProducts(), this.products()),
      insurersByProduct: Object.fromEntries(
        this.products().map(product => [
          product.id,
          this.insurers().filter(insurer => this.isTicked(insurer, product)).map(insurer => insurer.id),
        ]),
      ),
      // Seulement pour un assureur coché que le catalogue autorise : le décocher de tous les produits retire aussi le clic automatique.
      autoSubmitInsurers: this.selectedAutoSubmit().filter(id => {
        const insurer = this.insurers().find(item => item.id === id);
        return !!insurer && this.canAutoSubmit(insurer);
      }),
    });
  }
}

function toggle(ids: string[], id: string, checked: boolean): string[] {
  return checked ? [...new Set([...ids, id])] : ids.filter(x => x !== id);
}

function inCatalog(ids: string[], items: { id: string }[]): string[] {
  const known = new Set(items.map(item => item.id));
  return ids.filter(id => known.has(id));
}
