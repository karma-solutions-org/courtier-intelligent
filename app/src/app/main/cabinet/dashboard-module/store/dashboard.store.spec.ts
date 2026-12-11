import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Assure, Dossier, Member, Product } from '@shared';
import { BehaviorSubject, of } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { AssuresService } from '../../assures-module/services/assures.service';
import { DossiersService } from '../../dossiers-module/services/dossiers.service';
import { DashboardStore } from './dashboard.store';

const dossier = (id: string, extra: Partial<Dossier> = {}) =>
  ({ id, assignedTo: 'u1', productId: 'auto', status: 'brouillon', ...extra }) as Dossier;
const DELETED = { deletedAt: { toMillis: () => 1 } } as Partial<Dossier>;

describe('DashboardStore', () => {
  let dossiers$: BehaviorSubject<Dossier[]>;
  let watchAllDossiers: ReturnType<typeof vi.fn>;
  let cabinetId: ReturnType<typeof signal<string | null>>;
  let role: ReturnType<typeof signal<string | null>>;
  let store: InstanceType<typeof DashboardStore>;

  beforeEach(() => {
    dossiers$ = new BehaviorSubject<Dossier[]>([
      dossier('d1'),
      dossier('d2', { status: 'complet', assignedTo: 'u2' }),
      dossier('d3', { status: 'souscrit', productId: 'mrh' }),
      dossier('d4', { status: 'refuse', ...DELETED }),
    ]);
    watchAllDossiers = vi.fn(() => dossiers$);
    cabinetId = signal<string | null>('c1');
    role = signal<string | null>('courtier');
    TestBed.configureTestingModule({
      providers: [
        DashboardStore,
        {
          provide: DossiersService,
          useValue: {
            watchAllDossiers,
            watchMembers: () =>
              of([
                { id: 'u1', displayName: 'Jean', email: 'j@test.fr' },
                { id: 'u2', displayName: '', email: 'm@test.fr' },
              ] as Member[]),
            watchProducts: () => of([{ id: 'auto', name: 'Auto' }] as Product[]),
          },
        },
        { provide: AssuresService, useValue: { watchAssures: () => of([{ id: 'a1' }] as Assure[]) } },
        { provide: AuthStore, useValue: { cabinetId, role, user: signal({ uid: 'u1' }) } },
      ],
    });
    store = TestBed.inject(DashboardStore);
    TestBed.tick();
  });

  it('lit les dossiers du cabinet : la corbeille est écartée des compteurs mais compte dans la conversion', () => {
    expect(watchAllDossiers).toHaveBeenCalledExactlyOnceWith('c1');
    expect(store.loaded()).toBe(true);
    expect(store.dossiers().map((d) => d.id)).toEqual(['d1', 'd2', 'd3']);
    expect(store.counts().refuse).toBe(0);
    expect(store.counts().brouillon).toBe(1);
    expect(store.conversionByCourtier()).toEqual([{ key: 'u1', souscrit: 1, closed: 2, rate: 0.5 }]);
    expect(store.conversionByProduct().map((r) => r.key)).toEqual(['mrh', 'auto']);
  });

  it('liste mes dossiers à traiter', () => {
    expect(store.toProcess().map((d) => d.id)).toEqual(['d1']);
    expect(store.toFollowUp()).toEqual([]);
  });

  it('nomme membres, produits et assurés', () => {
    expect(store.memberNames().get('u1')).toBe('Jean');
    expect(store.memberNames().get('u2')).toBe('m@test.fr');
    expect(store.productNames().get('auto')).toBe('Auto');
    expect(store.assureById().has('a1')).toBe(true);
  });

  it('reconnaît un administrateur', () => {
    expect(store.isAdmin()).toBe(false);
    role.set('admin');
    expect(store.isAdmin()).toBe(true);
  });

  it("une écoute refusée affiche l'erreur et marque le chargement terminé", () => {
    dossiers$.error({ code: 'permission-denied', message: 'Missing permissions.' });

    expect(store.error()).toContain('droits');
    expect(store.loaded()).toBe(true);
  });

  it("sans cabinet, n'écoute rien", () => {
    watchAllDossiers.mockClear();
    cabinetId.set(null);
    TestBed.tick();

    expect(watchAllDossiers).not.toHaveBeenCalled();
  });
});
