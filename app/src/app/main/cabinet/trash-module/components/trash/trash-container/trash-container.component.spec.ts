import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { TrashGroup, TrashRow } from '../../../models/trash.model';
import { TrashStore } from '../../../store/trash.store';
import { TrashPresentationComponent } from '../trash-presentation/trash-presentation.component';
import { TrashContainerComponent } from './trash-container.component';

const ROW = { kind: 'assure', id: 'a1', title: 'Léa Martin', detail: '', deletedAt: null, blocked: null, protected: false } as unknown as TrashRow;
const GROUP: TrashGroup = { kind: 'assure', title: 'Clients', rows: [ROW], empty: '', hasMore: false, loading: false, loadingMore: false, loadedCount: 1 };

function fakeStore() {
  return {
    visibleGroups: signal([GROUP]),
    query: signal('lea'),
    kind: signal<'all' | 'assure' | 'dossier'>('assure'),
    period: signal(7),
    hasFilters: signal(true),
    loadError: signal<string | null>(null),
    searchUnavailable: signal(false),
    busy: signal(false),
    confirming: signal<string | null>(null),
    notice: signal<{ text: string; duration: number } | null>(null),
    clearNotice: vi.fn(),
    setQuery: vi.fn(),
    setKind: vi.fn(),
    setPeriod: vi.fn(),
    clearFilters: vi.fn(),
    setConfirming: vi.fn(),
    restore: vi.fn(),
    deleteForever: vi.fn(),
    loadMore: vi.fn(),
  };
}

describe('TrashContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let snackBar: { open: ReturnType<typeof vi.fn> };

  async function setup() {
    store = fakeStore();
    snackBar = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }, { provide: MatSnackBar, useValue: snackBar }],
    });
    TestBed.overrideComponent(TrashContainerComponent, { set: { providers: [{ provide: TrashStore, useValue: store }] } });
    const fixture = TestBed.createComponent(TrashContainerComponent);
    await fixture.whenStable();
    const view = fixture.debugElement.query(By.directive(TrashPresentationComponent)).componentInstance as TrashPresentationComponent;
    return { fixture, view };
  }

  it('doit transmettre les groupes visibles et les filtres', async () => {
    // étant donné
    const { view } = await setup();

    // alors
    expect(view.groups()).toEqual([GROUP]);
    expect([view.query(), view.kind(), view.period(), view.hasFilters()]).toEqual(['lea', 'assure', 7, true]);
  });

  it('doit passer chaque action au store', async () => {
    // étant donné
    const { view } = await setup();

    // quand
    view.queryChanged.emit('paul');
    view.kindChanged.emit('dossier');
    view.periodChanged.emit(30);
    view.filtersCleared.emit();
    view.confirmingChanged.emit('a1');
    view.restoreRequested.emit(ROW);
    view.deleteRequested.emit(ROW);
    view.loadMore.emit('dossier');

    // alors
    expect(store.setQuery).toHaveBeenCalledWith('paul');
    expect(store.setKind).toHaveBeenCalledWith('dossier');
    expect(store.setPeriod).toHaveBeenCalledWith(30);
    expect(store.clearFilters).toHaveBeenCalled();
    expect(store.setConfirming).toHaveBeenCalledWith('a1');
    expect(store.restore).toHaveBeenCalledWith(ROW);
    expect(store.deleteForever).toHaveBeenCalledWith(ROW);
    expect(store.loadMore).toHaveBeenCalledWith('dossier');
  });

  it('doit afficher une fois le message du store, puis l’effacer', async () => {
    // étant donné
    const { fixture } = await setup();

    // quand
    store.notice.set({ text: 'Client restauré.', duration: 4000 });
    await fixture.whenStable();

    // alors
    expect(snackBar.open).toHaveBeenCalledWith('Client restauré.', undefined, { duration: 4000 });
    expect(store.clearNotice).toHaveBeenCalled();
  });
});
