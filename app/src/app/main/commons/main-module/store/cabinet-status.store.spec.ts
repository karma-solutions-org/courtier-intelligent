import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Cabinet } from '@shared';
import { BehaviorSubject, firstValueFrom, throwError } from 'rxjs';
import { DatabaseProvider } from '../../../../core/providers/database.provider';
import { FakeDatabaseProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-database.provider';
import { AuthStore } from '../../authentication-module/store/auth.store';
import { CabinetStatusService } from '../services/cabinet-status.service';
import { CabinetStatusStore } from './cabinet-status.store';

describe('CabinetStatusService', () => {
  it('lit le cabinet dans sa collection', async () => {
    const database = new FakeDatabaseProvider().givenDocument('ci_cabinets/c1', { id: 'c1', name: 'Cabinet' });
    TestBed.configureTestingModule({ providers: [{ provide: DatabaseProvider, useValue: database }] });

    const cabinet = await firstValueFrom(TestBed.inject(CabinetStatusService).watchCabinet('c1'));

    expect(cabinet?.name).toBe('Cabinet');
    expect(database.calls).toEqual([{ method: 'watchDocument', path: 'ci_cabinets/c1' }]);
  });
});

describe('CabinetStatusStore', () => {
  let cabinet$: BehaviorSubject<Cabinet | null>;
  let watchCabinet: ReturnType<typeof vi.fn>;
  let cabinetId: ReturnType<typeof signal<string | null>>;
  let store: InstanceType<typeof CabinetStatusStore>;

  beforeEach(() => {
    cabinet$ = new BehaviorSubject<Cabinet | null>({ id: 'c1' } as Cabinet);
    watchCabinet = vi.fn(() => cabinet$);
    cabinetId = signal<string | null>('c1');
    TestBed.configureTestingModule({
      providers: [
        { provide: CabinetStatusService, useValue: { watchCabinet } },
        { provide: AuthStore, useValue: { cabinetId } },
      ],
    });
    store = TestBed.inject(CabinetStatusStore);
    TestBed.tick();
  });

  it("suit le cabinet de l'utilisateur connecté", () => {
    expect(watchCabinet).toHaveBeenCalledExactlyOnceWith('c1');
    expect(store.cabinet()?.id).toBe('c1');
    expect(store.graceEndsAt()).toBeNull();
    expect(store.maxUtilisateurs()).toBeNull();
  });

  it('expose la fin du délai de grâce et la limite de l’offre quand le cabinet la dépasse', () => {
    cabinet$.next({ id: 'c1', graceEndsAt: { toMillis: () => 1_700_000_000_000 }, limits: { maxUtilisateurs: 3 } } as unknown as Cabinet);

    expect(store.graceEndsAt()).toBe(1_700_000_000_000);
    expect(store.maxUtilisateurs()).toBe(3);
  });

  it('se vide à la déconnexion', () => {
    cabinetId.set(null);
    TestBed.tick();

    expect(store.cabinet()).toBeNull();
  });

  it('un refus de lecture est ignoré ici (la déconnexion automatique s’en charge)', () => {
    watchCabinet.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied' })));
    cabinetId.set('c2');
    TestBed.tick();

    expect(store.cabinet()).toBeNull();
  });
});
