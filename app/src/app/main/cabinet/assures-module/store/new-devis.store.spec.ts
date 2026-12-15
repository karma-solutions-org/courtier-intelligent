import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Cabinet, Product } from '@shared';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { CabinetStatusStore } from '../../../commons/main-module/store/cabinet-status.store';
import { DossiersService } from '../../dossiers-module/services/dossiers.service';
import { NewDevisStore } from './new-devis.store';

const product = (id: string, active = true) => ({ id, name: id, active }) as Product;

describe('NewDevisStore', () => {
  let products$: BehaviorSubject<Product[]>;
  let create: ReturnType<typeof vi.fn>;
  let cabinet: ReturnType<typeof signal<Cabinet | null>>;
  let store: InstanceType<typeof NewDevisStore>;

  beforeEach(() => {
    products$ = new BehaviorSubject<Product[]>([product('mrh'), product('auto'), product('ancien', false)]);
    create = vi.fn(() => of({ dossierId: 'd1', reference: '2026-000001' }));
    cabinet = signal<Cabinet | null>(null);
    TestBed.configureTestingModule({
      providers: [
        NewDevisStore,
        { provide: DossiersService, useValue: { watchProducts: () => products$, create } },
        { provide: CabinetStatusStore, useValue: { cabinet } },
      ],
    });
    store = TestBed.inject(NewDevisStore);
  });

  describe('produit', () => {
    it('propose les produits actifs du cabinet, l’auto présélectionné', () => {
      expect(store.availableProducts().map((p) => p.id)).toEqual(['mrh', 'auto']);
      expect(store.productId()).toBe('auto');
    });

    it('garde le choix du courtier', () => {
      store.chooseProduct('mrh');

      expect(store.productId()).toBe('mrh');
    });

    it("sans auto, présélectionne le seul produit disponible, sinon n'impose rien", () => {
      cabinet.set({ enabledProducts: ['mrh'] } as Cabinet);
      expect(store.productId()).toBe('mrh');

      products$.next([product('mrh'), product('sante')]);
      cabinet.set(null);
      expect(store.productId()).toBeNull();
    });

    it('un choix devenu indisponible (désactivé par l’admin) ne compte plus', () => {
      store.chooseProduct('mrh');
      cabinet.set({ enabledProducts: ['auto'] } as Cabinet);

      expect(store.productId()).toBe('auto');
    });

    it("affiche l'erreur de lecture du catalogue", () => {
      products$.error({ code: 'permission-denied', message: 'Missing permissions.' });

      expect(store.error()).toContain('droits');
    });
  });

  describe('dossier du devis', () => {
    it('crée le dossier du client avec le produit retenu', () => {
      store.start('a1');

      expect(create).toHaveBeenCalledExactlyOnceWith('a1', 'auto');
      expect(store.dossierId()).toBe('d1');
      expect(store.starting()).toBe(false);
    });

    it('ignore un second appel pendant la création', () => {
      create.mockReturnValueOnce(new Subject());
      store.start('a1');
      store.start('a1');

      expect(create).toHaveBeenCalledOnce();
      expect(store.starting()).toBe(true);
    });

    it('sans produit, ne crée rien', () => {
      products$.next([]);
      store.start('a1');

      expect(create).not.toHaveBeenCalled();
    });

    it('affiche le refus du serveur', () => {
      create.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: "Ce produit n'est pas activé pour votre cabinet." })));
      store.start('a1');

      expect(store.error()).toBe("Ce produit n'est pas activé pour votre cabinet.");
      expect(store.dossierId()).toBeNull();
      expect(store.starting()).toBe(false);
    });
  });
});
