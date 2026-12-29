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
  it('doit lire le cabinet dans sa collection', async () => {
    // étant donné
    const database = new FakeDatabaseProvider().givenDocument('ci_cabinets/c1', { id: 'c1', name: 'Cabinet' });
    TestBed.configureTestingModule({ providers: [{ provide: DatabaseProvider, useValue: database }] });

    // quand
    const cabinet = await firstValueFrom(TestBed.inject(CabinetStatusService).watchCabinet('c1'));

    // alors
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

  it("doit suivre le cabinet de l'utilisateur connecté", () => {
    // alors
    expect(watchCabinet).toHaveBeenCalledExactlyOnceWith('c1');
    expect(store.cabinet()?.id).toBe('c1');
    expect(store.graceEndsAt()).toBeNull();
    expect(store.maxUtilisateurs()).toBeNull();
  });

  it('doit exposer la fin du délai de grâce et la limite de l’offre quand le cabinet la dépasse', () => {
    // quand
    cabinet$.next({ id: 'c1', graceEndsAt: { toMillis: () => 1_700_000_000_000 }, limits: { maxUtilisateurs: 3 } } as unknown as Cabinet);

    // alors
    expect(store.graceEndsAt()).toBe(1_700_000_000_000);
    expect(store.maxUtilisateurs()).toBe(3);
  });

  it('doit se vider quand l’utilisateur se déconnecte', () => {
    // quand
    cabinetId.set(null);
    TestBed.tick();

    // alors
    expect(store.cabinet()).toBeNull();
  });

  it('doit ignorer un refus de lecture (la déconnexion automatique s’en charge)', () => {
    // étant donné
    watchCabinet.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied' })));

    // quand
    cabinetId.set('c2');
    TestBed.tick();

    // alors
    expect(store.cabinet()).toBeNull();
  });
});
