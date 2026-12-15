import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CabinetRouteContainerModel } from '../../../../../../core/routing/cabinet-routes/cabinet-route-container.model';
import { AssureProductsStore } from '../../../store/assure-products.store';
import { AssuresStore } from '../../../store/assures.store';
import { AssuresPresentationComponent } from '../assures-presentation/assures-presentation.component';

/** Page « Assurés » : liste avec recherche et défilement infini. */
@Component({
  selector: 'app-assures-container',
  imports: [AssuresPresentationComponent],
  templateUrl: './assures-container.component.html',
  styleUrl: './assures-container.component.scss',
  providers: [AssureProductsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssuresContainerComponent {
  protected readonly store = inject(AssuresStore);
  protected readonly createUrl = CabinetRouteContainerModel.CLIENT_NEW_ROUTE.url;
  protected readonly detailBaseUrl = CabinetRouteContainerModel.CLIENTS_ROUTE.url;
  /** Colonne « Produit » : produits des dossiers des clients affichés. */
  protected readonly products = inject(AssureProductsStore);

  constructor() {
    this.products.watch(computed(() => this.store.filtered().map((assure) => assure.id)));
  }
}
