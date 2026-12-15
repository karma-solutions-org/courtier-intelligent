import { computed, inject } from '@angular/core';
import { tapResponse } from '@ngrx/operators';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { Product } from '@shared';
import { catchError, EMPTY, exhaustMap, pipe, switchMap, tap } from 'rxjs';
import { toBackendErrorMessage } from '../../../../core/utils/backend-error.utils';
import { CabinetStatusStore } from '../../../commons/main-module/store/cabinet-status.store';
import { DossiersService } from '../../dossiers-module/services/dossiers.service';
import { availableProducts } from '../../dossiers-module/util/dossiers.utils';

/** Produit proposé d'office pour un nouveau devis, s'il est disponible pour le cabinet. */
export const DEFAULT_DEVIS_PRODUCT_ID = 'auto';

interface NewDevisState {
  products: Product[];
  /** Produit choisi par le courtier (null : le choix proposé d'office s'applique). */
  chosenProductId: string | null;
  /** Dossier créé pour le devis : la page ouvre son brouillon. */
  dossierId: string | null;
  starting: boolean;
  error: string | null;
}

/**
 * « Nouveau devis » (fourni par la page) : le produit à tarifer, puis, une fois le client créé avec ses pièces, son
 * dossier en brouillon. Les pièces rangées avec le client sont lues par l'IA à l'ouverture du questionnaire.
 */
export const NewDevisStore = signalStore(
  withState<NewDevisState>({ products: [], chosenProductId: null, dossierId: null, starting: false, error: null }),
  withComputed((store, cabinetStatus = inject(CabinetStatusStore)) => {
    const products = computed(() => availableProducts(store.products(), cabinetStatus.cabinet()?.enabledProducts ?? []));
    return {
      availableProducts: products,
      /** Produit retenu : celui choisi, sinon l'auto s'il est disponible, sinon le seul produit disponible. */
      productId: computed(() => {
        const list = products();
        const chosen = store.chosenProductId();
        if (chosen && list.some((p) => p.id === chosen)) return chosen;
        return list.find((p) => p.id === DEFAULT_DEVIS_PRODUCT_ID)?.id ?? (list.length === 1 ? list[0].id : null);
      }),
    };
  }),
  withMethods((store, service = inject(DossiersService)) => ({
    chooseProduct: (chosenProductId: string) => patchState(store, { chosenProductId }),
    /** Crée le dossier du devis pour le client qui vient d'être créé, avec le produit retenu. */
    start: rxMethod<string>(
      pipe(
        exhaustMap((assureId) => {
          const productId = store.productId();
          if (!productId) return EMPTY;
          patchState(store, { starting: true, error: null });
          return service.create(assureId, productId).pipe(
            tapResponse({
              next: ({ dossierId }) => patchState(store, { dossierId, starting: false }),
              error: (error) => patchState(store, { error: toBackendErrorMessage(error), starting: false }),
            }),
          );
        }),
      ),
    ),
    _listenProducts: rxMethod<void>(
      pipe(
        switchMap(() =>
          service.watchProducts().pipe(
            tap((products) => patchState(store, { products })),
            catchError((error) => {
              patchState(store, { error: toBackendErrorMessage(error) });
              return EMPTY;
            }),
          ),
        ),
      ),
    ),
  })),
  withHooks({
    onInit: (store) => store._listenProducts(),
  }),
);
