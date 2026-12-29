import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Dossier, Member, Product } from '@shared';
import { page } from 'vitest/browser';
import { DossiersStore } from '../../../store/dossiers.store';
import { DEFAULT_FILTER, EMPTY_FILTER } from '../../../util/dossiers.utils';
import { DossiersPresentationComponent } from '../dossiers-presentation/dossiers-presentation.component';
import { DossiersContainerComponent } from './dossiers-container.component';

const dossier = (id: string, productId: string, assignedTo: string) =>
  ({ id, reference: `AUTO-${id}`, status: 'complet', assureId: `a-${id}`, productId, assignedTo }) as unknown as Dossier;

function fakeStore() {
  return {
    error: signal<string | null>(null),
    products: signal([{ id: 'auto', name: 'Auto' }] as Product[]),
    members: signal([
      { id: 'u1', displayName: 'Léa', email: 'lea@b.fr' },
      { id: 'u2', displayName: '', email: 'paul@b.fr' },
    ] as unknown as Member[]),
    memberNames: signal(new Map([['u1', 'Léa']])),
    filtered: signal([dossier('1', 'auto', 'u1'), dossier('2', 'mrh', 'gone')]),
    dossiers: signal([dossier('1', 'auto', 'u1'), dossier('2', 'mrh', 'gone'), dossier('3', 'auto', 'u1')]),
    searchResults: signal<Dossier[] | null>([dossier('9', 'auto', 'u1')]),
    assureName: vi.fn((assureId: string) => `Client ${assureId}`),
    total: signal(3),
    filter: signal(DEFAULT_FILTER),
    canLoadMore: signal(true),
    loadingMore: signal(false),
    searching: signal(false),
    searchUnavailable: signal(true),
    loaded: signal(true),
    setFilter: vi.fn(),
    resetFilter: vi.fn(),
    loadMore: vi.fn(),
  };
}

describe('DossiersContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;

  async function setup(url = '/espace/dossiers') {
    store = fakeStore();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: DossiersStore, useValue: store },
      ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(DossiersContainerComponent);
    await fixture.whenStable();
    const list = fixture.debugElement.query(By.directive(DossiersPresentationComponent)).componentInstance as DossiersPresentationComponent;
    return { fixture, list, root: page.elementLocator(fixture.nativeElement) };
  }

  it('doit donner à chaque ligne le client, le produit (identifiant à défaut) et le courtier (« — » à défaut)', async () => {
    // étant donné
    const { list } = await setup();

    // alors
    expect(list.rows().map(row => [row.dossier.id, row.assureName, row.productName, row.courtierName])).toEqual([
      ['1', 'Client a-1', 'Auto', 'Léa'],
      ['2', 'Client a-2', 'mrh', '—'],
    ]);
  });

  it('doit proposer en filtres les produits, et les courtiers par nom (email à défaut)', async () => {
    // étant donné
    const { list } = await setup();

    // alors
    expect(list.products()).toEqual([{ id: 'auto', label: 'Auto' }]);
    expect(list.courtiers()).toEqual([
      { id: 'u1', label: 'Léa' },
      { id: 'u2', label: 'paul@b.fr' },
    ]);
  });

  it("doit transmettre l'état de la liste, la sentinelle comptant aussi les résultats de recherche", async () => {
    // étant donné
    const { list } = await setup();

    // alors
    expect(list.total()).toBe(3);
    expect(list.hasMore()).toBe(true);
    expect(list.searchUnavailable()).toBe(true);
    expect(list.loadedCount()).toBe(4);
    expect(list.createUrl()).toBe('/espace/dossiers/nouveau');
    expect(list.baseUrl()).toBe('/espace/dossiers');
  });

  it('doit passer au store les filtres, la réinitialisation et la suite de la liste quand la vue les demande', async () => {
    // étant donné
    const { list } = await setup();

    // quand
    list.filterChanged.emit({ query: 'AUTO' });
    list.filterReset.emit();
    list.loadMore.emit();

    // alors
    expect(store.setFilter).toHaveBeenCalledWith({ query: 'AUTO' });
    expect(store.resetFilter).toHaveBeenCalled();
    expect(store.loadMore).toHaveBeenCalled();
  });

  describe('étant donné un accès depuis un compteur du tableau de bord (?statut=)', () => {
    it('doit filtrer tous les dossiers du cabinet dans ce statut', async () => {
      // quand
      await setup('/espace/dossiers?statut=tarification');

      // alors
      expect(store.setFilter).toHaveBeenCalledWith({ ...EMPTY_FILTER, status: 'tarification' });
    });

    it('doit laisser le filtre inchangé quand le statut est inconnu ou absent', async () => {
      // quand
      await setup('/espace/dossiers?statut=nimporte');

      // alors
      expect(store.setFilter).not.toHaveBeenCalled();
    });
  });

  it("doit afficher l'erreur du store", async () => {
    // étant donné
    const { fixture, root } = await setup();

    // quand
    store.error.set('Lecture impossible.');
    await fixture.whenStable();

    // alors
    await expect.element(root.getByRole('alert')).toHaveTextContent('Lecture impossible.');
  });
});
