import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { CabinetRouteContainerModel } from '../../../../../../core/routing/cabinet-routes/cabinet-route-container.model';

const TEXT = {
  title: (product: string) => `Aucun extranet n'est coché pour le produit ${product}.`,
  admin: 'Cochez-en au moins un pour pouvoir tarifer.',
  member: 'Demandez à un administrateur de votre cabinet d’en cocher pour pouvoir tarifer.',
  settings: 'Choisir les extranets',
} as const;

/** Alerte « aucun extranet coché pour ce produit » (D-09) : un admin est mené aux cases, un courtier renvoyé vers lui. */
@Component({
  selector: 'app-no-extranet-alert',
  imports: [MatButtonModule, MatIconModule, RouterLink],
  templateUrl: './no-extranet-alert-presentation.component.html',
  styleUrl: './no-extranet-alert-presentation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoExtranetAlertPresentationComponent {
  /** Nom du produit du dossier. */
  readonly product = input.required<string>();
  readonly isAdmin = input(false);

  protected readonly text = TEXT;
  protected readonly settings = CabinetRouteContainerModel.SETTINGS_CATALOG_ROUTE;
}
