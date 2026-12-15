import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { Dossier, Product } from '@shared';
import { catchError, distinctUntilChanged, EMPTY, map, pipe, switchMap, tap } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { DossiersService } from '../../dossiers-module/services/dossiers.service';
import { AssuresService } from '../services/assures.service';

interface AssureProductsState {
  dossiers: Dossier[];
  products: Product[];
}

/**
 * Colonne « Produit » de la liste des devis (fourni par la page) : produits des dossiers de chaque client affiché,
 * du dossier le plus récent au plus ancien, sans doublon.
 */
export const AssureProductsStore = signalStore(
  withState<AssureProductsState>({ dossiers: [], products: [] }),
  withComputed((store) => ({
    productsByAssure: computed(() => {
      const names = new Map(store.products().map((product) => [product.id, product.name]));
      const recentFirst = [...store.dossiers()].sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      const byAssure = new Map<string, string[]>();
      for (const dossier of recentFirst) {
        const name = names.get(dossier.productId) ?? dossier.productId;
        const list = byAssure.get(dossier.assureId) ?? [];
        if (!list.includes(name)) byAssure.set(dossier.assureId, [...list, name]);
      }
      return byAssure;
    }),
  })),
  withMethods((store, service = inject(AssuresService), dossiers = inject(DossiersService), auth = inject(AuthStore)) => ({
    /** Suit les dossiers des clients affichés (la liste change au défilement, à la recherche, aux filtres). */
    watch: rxMethod<string[]>(
      pipe(
        map((ids) => [...new Set(ids)].sort().join('|')),
        distinctUntilChanged(),
        switchMap((key) => {
          const cabinetId = auth.cabinetId();
          if (!cabinetId || !key) {
            patchState(store, { dossiers: [] });
            return EMPTY;
          }
          return service.watchDossiersOfAssures(cabinetId, key.split('|')).pipe(
            tap((list) => patchState(store, { dossiers: list })),
            // Simple information d'affichage : en cas d'échec, la colonne reste vide.
            catchError(() => EMPTY),
          );
        }),
      ),
    ),
    _listenProducts: rxMethod<void>(
      pipe(
        switchMap(() =>
          dossiers.watchProducts().pipe(
            tap((products) => patchState(store, { products })),
            catchError(() => EMPTY),
          ),
        ),
      ),
    ),
  })),
  withHooks({
    onInit: (store) => store._listenProducts(),
  }),
);
