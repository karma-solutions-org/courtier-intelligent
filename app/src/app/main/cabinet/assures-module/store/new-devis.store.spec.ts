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
    it('doit proposer les produits actifs du cabinet, l’auto présélectionné', () => {
      // alors
      expect(store.availableProducts().map((p) => p.id)).toEqual(['mrh', 'auto']);
      expect(store.productId()).toBe('auto');
    });

    it('doit garder le choix du courtier', () => {
      // quand
      store.chooseProduct('mrh');

      // alors
      expect(store.productId()).toBe('mrh');
    });

    it('doit présélectionner le seul produit disponible quand l’auto ne l’est pas', () => {
      // quand
      cabinet.set({ enabledProducts: ['mrh'] } as Cabinet);

      // alors
      expect(store.productId()).toBe('mrh');
    });

    it("doit ne rien imposer quand plusieurs produits sont disponibles sans l'auto", () => {
      // quand
      products$.next([product('mrh'), product('sante')]);
      cabinet.set(null);

      // alors
      expect(store.productId()).toBeNull();
    });

    it('doit ne plus compter un choix devenu indisponible (désactivé par l’admin)', () => {
      // étant donné
      store.chooseProduct('mrh');

      // quand
      cabinet.set({ enabledProducts: ['auto'] } as Cabinet);

      // alors
      expect(store.productId()).toBe('auto');
    });

    it("doit afficher l'erreur de lecture du catalogue", () => {
      // quand
      products$.error({ code: 'permission-denied', message: 'Missing permissions.' });

      // alors
      expect(store.error()).toContain('droits');
    });
  });

  describe('dossier du devis', () => {
    it('doit créer le dossier du client avec le produit retenu', () => {
      // quand
      store.start('a1');

      // alors
      expect(create).toHaveBeenCalledExactlyOnceWith('a1', 'auto');
      expect(store.dossierId()).toBe('d1');
      expect(store.starting()).toBe(false);
    });

    it('doit ignorer un second appel pendant la création', () => {
      // étant donné
      create.mockReturnValueOnce(new Subject());

      // quand
      store.start('a1');
      store.start('a1');

      // alors
      expect(create).toHaveBeenCalledOnce();
      expect(store.starting()).toBe(true);
    });

    it('doit ne rien créer sans produit', () => {
      // étant donné
      products$.next([]);

      // quand
      store.start('a1');

      // alors
      expect(create).not.toHaveBeenCalled();
    });

    it('doit afficher le refus du serveur', () => {
      // étant donné
      create.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: "Ce produit n'est pas activé pour votre cabinet." })));

      // quand
      store.start('a1');

      // alors
      expect(store.error()).toBe("Ce produit n'est pas activé pour votre cabinet.");
      expect(store.dossierId()).toBeNull();
      expect(store.starting()).toBe(false);
    });
  });
});
