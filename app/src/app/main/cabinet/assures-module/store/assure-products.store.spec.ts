import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dossier, Product } from '@shared';
import { BehaviorSubject, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { DossiersService } from '../../dossiers-module/services/dossiers.service';
import { AssuresService } from '../services/assures.service';
import { AssureProductsStore } from './assure-products.store';

const at = (ms: number) => ({ toMillis: () => ms });
const dossier = (id: string, assureId: string, productId: string, createdAt?: number) =>
  ({ id, assureId, productId, ...(createdAt ? { createdAt: at(createdAt) } : {}) }) as unknown as Dossier;
const product = (id: string, name: string) => ({ id, name }) as Product;

describe('AssureProductsStore', () => {
  let dossiers$: Subject<Dossier[]>;
  let watchDossiersOfAssures: ReturnType<typeof vi.fn>;
  let cabinetId: ReturnType<typeof signal<string | null>>;
  let products$: BehaviorSubject<Product[]>;
  let store: InstanceType<typeof AssureProductsStore>;

  beforeEach(() => {
    dossiers$ = new Subject<Dossier[]>();
    watchDossiersOfAssures = vi.fn(() => dossiers$);
    cabinetId = signal<string | null>('c1');
    products$ = new BehaviorSubject<Product[]>([product('auto', 'Auto'), product('mrh', 'Habitation')]);
    TestBed.configureTestingModule({
      providers: [
        AssureProductsStore,
        { provide: AssuresService, useValue: { watchDossiersOfAssures } },
        { provide: DossiersService, useValue: { watchProducts: () => products$ } },
        { provide: AuthStore, useValue: { cabinetId } },
      ],
    });
    store = TestBed.inject(AssureProductsStore);
  });

  it('donne les produits de chaque client, du dossier le plus récent au plus ancien, sans doublon', () => {
    store.watch(['a1', 'a2']);
    dossiers$.next([
      dossier('d1', 'a1', 'auto', 1),
      dossier('d2', 'a1', 'mrh', 3),
      dossier('d3', 'a1', 'auto', 2),
      dossier('d4', 'a2', 'sante'),
    ]);

    expect(watchDossiersOfAssures).toHaveBeenCalledWith('c1', ['a1', 'a2']);
    expect(store.productsByAssure()).toEqual(
      new Map([
        ['a1', ['Habitation', 'Auto']],
        // Produit absent du catalogue : son identifiant.
        ['a2', ['sante']],
      ]),
    );
  });

  it('ne relance pas la lecture pour les mêmes clients (ordre indifférent)', () => {
    store.watch(['a1', 'a2']);
    store.watch(['a2', 'a1', 'a1']);

    expect(watchDossiersOfAssures).toHaveBeenCalledOnce();
  });

  it('sans client ou sans cabinet, ne lit rien et vide la colonne', () => {
    store.watch(['a1']);
    dossiers$.next([dossier('d1', 'a1', 'auto')]);
    store.watch([]);
    expect(store.productsByAssure().size).toBe(0);

    cabinetId.set(null);
    store.watch(['a3']);
    expect(watchDossiersOfAssures).toHaveBeenCalledOnce();
  });

  it('une lecture en échec laisse la colonne vide', () => {
    watchDossiersOfAssures.mockReturnValueOnce(throwError(() => new Error('refus')));
    store.watch(['a1']);

    expect(store.productsByAssure().size).toBe(0);
  });
});
