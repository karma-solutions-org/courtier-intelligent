import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Assure } from '@shared';
import { page } from 'vitest/browser';
import { AssureProductsStore } from '../../../store/assure-products.store';
import { AssuresStore, DEFAULT_ASSURE_FILTERS } from '../../../store/assures.store';
import { AssuresPresentationComponent } from '../assures-presentation/assures-presentation.component';
import { AssuresContainerComponent } from './assures-container.component';

const LEA = { id: 'a1', type: 'particulier', firstName: 'Léa', lastName: 'Martin' } as unknown as Assure;
const PAUL = { id: 'a2', type: 'particulier', firstName: 'Paul', lastName: 'Durand' } as unknown as Assure;

function fakeStore() {
  return {
    error: signal<string | null>(null),
    assures: signal<Assure[]>([LEA, PAUL]),
    filtered: signal<Assure[]>([LEA]),
    total: signal(2),
    query: signal('lea'),
    filters: signal(DEFAULT_ASSURE_FILTERS),
    hasFilters: signal(true),
    hasMore: signal(true),
    loadingMore: signal(false),
    loaded: signal(true),
    setQuery: vi.fn(),
    setFilters: vi.fn(),
    clearFilters: vi.fn(),
    loadMore: vi.fn(),
  };
}

describe('AssuresContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let products: { productsByAssure: ReturnType<typeof signal<ReadonlyMap<string, string[]>>>; watch: ReturnType<typeof vi.fn> };

  async function setup() {
    store = fakeStore();
    products = { productsByAssure: signal<ReadonlyMap<string, string[]>>(new Map([['a1', ['Auto']]])), watch: vi.fn() };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AssuresStore, useValue: store }] });
    TestBed.overrideComponent(AssuresContainerComponent, {
      remove: { providers: [AssureProductsStore] },
      add: { providers: [{ provide: AssureProductsStore, useValue: products }] },
    });
    const fixture = TestBed.createComponent(AssuresContainerComponent);
    await fixture.whenStable();
    const list = fixture.debugElement.query(By.directive(AssuresPresentationComponent)).componentInstance as AssuresPresentationComponent;
    return { fixture, list, root: page.elementLocator(fixture.nativeElement) };
  }

  it('transmet la liste filtrée, le total et l’état de chargement', async () => {
    const { list } = await setup();
    expect(list.assures()).toEqual([LEA]);
    expect(list.total()).toBe(2);
    expect(list.query()).toBe('lea');
    expect(list.hasFilters()).toBe(true);
    expect(list.hasMore()).toBe(true);
    // La sentinelle de défilement compte les clients chargés, avant filtres.
    expect(list.loadedCount()).toBe(2);
    expect(list.createUrl()).toBe('/espace/clients/nouveau');
    expect(list.detailBaseUrl()).toBe('/espace/clients');
  });

  it('colonne « Produit » : suit les dossiers des clients affichés', async () => {
    const { fixture, list } = await setup();
    expect(list.productsByAssure()).toEqual(new Map([['a1', ['Auto']]]));
    const ids = products.watch.mock.calls[0][0] as () => string[];
    expect(ids()).toEqual(['a1']);

    store.filtered.set([LEA, PAUL]);
    await fixture.whenStable();
    expect(ids()).toEqual(['a1', 'a2']);
  });

  it('recherche, filtres, effacement et suite de la liste passent au store', async () => {
    const { list } = await setup();
    list.queryChanged.emit('durand');
    list.filtersChanged.emit({ type: 'pro' });
    list.filtersCleared.emit();
    list.loadMore.emit();
    expect(store.setQuery).toHaveBeenCalledWith('durand');
    expect(store.setFilters).toHaveBeenCalledWith({ type: 'pro' });
    expect(store.clearFilters).toHaveBeenCalled();
    expect(store.loadMore).toHaveBeenCalled();
  });

  it("affiche l'erreur du store", async () => {
    const { fixture, root } = await setup();
    store.error.set('Lecture impossible.');
    await fixture.whenStable();
    await expect.element(root.getByRole('alert')).toHaveTextContent('Lecture impossible.');
  });
});
