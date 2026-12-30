import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuditLogEntry, Cabinet, Invitation } from '@shared';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { SettingsService } from '../services/settings.service';
import { SettingsStore } from './settings.store';

const INFO = { name: 'Cabinet', orias: null, address: null, phone: null, email: null };
const invitation = (id: string, expiresInMs: number) => ({ id, expiresAt: { toMillis: () => Date.now() + expiresInMs } }) as Invitation;
const thisMonth = () => new Date().toISOString().substring(0, 7);

describe('SettingsStore', () => {
  let cabinet$: BehaviorSubject<Cabinet | null>;
  let service: Record<
    | 'watchCabinet' | 'watchMembers' | 'watchPendingInvitations' | 'watchProducts' | 'watchInsurers' | 'watchAuditLog'
    | 'updateCabinet' | 'uploadLogo' | 'saveCatalogChoices' | 'invite' | 'setRole' | 'cancelInvitation' | 'setStatus' | 'resetDevice',
    ReturnType<typeof vi.fn>
  >;
  let cabinetId: ReturnType<typeof signal<string | null>>;
  let store: InstanceType<typeof SettingsStore>;

  beforeEach(() => {
    cabinet$ = new BehaviorSubject<Cabinet | null>({ id: 'c1', name: 'Cabinet' } as Cabinet);
    const done = () => of({ success: true });
    service = {
      watchCabinet: vi.fn(() => cabinet$),
      watchMembers: vi.fn(() => of([{ id: 'u1' }])),
      watchPendingInvitations: vi.fn(() => of([invitation('valide', 60_000), invitation('expiree', -60_000)])),
      watchProducts: vi.fn(() => of([{ id: 'auto' }])),
      watchInsurers: vi.fn(() => of([{ id: 'alpha' }])),
      watchAuditLog: vi.fn(() => of({ entries: [{ id: 'e1' } as AuditLogEntry], hasMore: true })),
      updateCabinet: vi.fn(() => of(undefined)),
      uploadLogo: vi.fn(() => of(undefined)),
      saveCatalogChoices: vi.fn(() => of(undefined)),
      invite: vi.fn(() => of({ invitationId: 'i1' })),
      setRole: vi.fn(done),
      cancelInvitation: vi.fn(done),
      setStatus: vi.fn(done),
      resetDevice: vi.fn(() => of({ success: true, remaining: 2 })),
    };
    cabinetId = signal<string | null>('c1');
    TestBed.configureTestingModule({
      providers: [
        SettingsStore,
        { provide: SettingsService, useValue: service },
        { provide: AuthStore, useValue: { cabinetId } },
      ],
    });
    store = TestBed.inject(SettingsStore);
    TestBed.tick();
  });

  describe('lecture', () => {
    it('doit lire le cabinet, les membres, le catalogue et les invitations encore valables', () => {
      // alors
      expect(store.cabinet()?.name).toBe('Cabinet');
      expect(store.members()).toHaveLength(1);
      expect(store.products()).toHaveLength(1);
      expect(store.insurers()).toHaveLength(1);
      expect(store.invitations().map((i) => i.id)).toEqual(['valide']);
    });

    it('doit garder pour l’Auto les extranets cochés dans l’ancienne liste unique', () => {
      // étant donné
      service.watchProducts.mockReturnValueOnce(of([{ id: 'auto' }, { id: 'habitation' }]));
      cabinetId.set('c2');
      TestBed.tick();

      // quand
      cabinet$.next({ id: 'c2', name: 'Cabinet', enabledInsurers: ['alpha'] } as Cabinet);

      // alors
      expect(store.insurersByProduct()).toEqual({ auto: ['alpha'], habitation: [] });
    });

    it('doit afficher l’erreur et nommer la collection en console, sans arrêter les autres, quand une lecture est refusée', () => {
      // étant donné
      const console$ = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      service.watchMembers.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied', message: 'x' })));

      // quand
      cabinetId.set('c2');
      TestBed.tick();

      // alors
      expect(store.error()).toContain('droits');
      expect(console$).toHaveBeenCalledWith('[Paramètres] lecture « membres » refusée :', 'permission-denied');
      expect(store.cabinet()?.name).toBe('Cabinet');
      console$.mockRestore();
    });

    it('doit compter les réinitialisations d’appareil du mois en cours', () => {
      // étant donné
      expect(store.deviceResetsUsed()).toBe(0);

      // quand
      cabinet$.next({ id: 'c1', deviceResets: { month: thisMonth(), count: 2 } } as Cabinet);

      // alors
      expect(store.deviceResetsUsed()).toBe(2);
    });

    it('doit ignorer les réinitialisations d’appareil quand elles datent d’un mois passé', () => {
      // étant donné
      cabinet$.next({ id: 'c1', deviceResets: { month: thisMonth(), count: 2 } } as Cabinet);
      expect(store.deviceResetsUsed()).toBe(2);

      // quand
      cabinet$.next({ id: 'c1', deviceResets: { month: '2000-01', count: 5 } } as Cabinet);

      // alors
      expect(store.deviceResetsUsed()).toBe(0);
    });
  });

  describe('journal', () => {
    it('doit lire la première tranche', () => {
      // alors
      expect(service.watchAuditLog).toHaveBeenCalledWith('c1', 20);
      expect(store.auditLog()).toHaveLength(1);
    });

    it('doit demander une seule tranche de plus quand le défilement atteint la fin', () => {
      // étant donné
      service.watchAuditLog.mockReturnValueOnce(new Subject());

      // quand
      store.loadMoreAuditLog();
      store.loadMoreAuditLog();
      TestBed.tick();

      // alors
      expect(service.watchAuditLog).toHaveBeenLastCalledWith('c1', 40);
      expect(service.watchAuditLog).toHaveBeenCalledTimes(2);
      expect(store.auditLogLoadingMore()).toBe(true);
    });

    it("doit afficher l'erreur et arrêter le chargement quand une lecture est refusée", () => {
      // étant donné
      service.watchAuditLog.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied', message: 'x' })));

      // quand
      store.loadMoreAuditLog();
      TestBed.tick();

      // alors
      expect(store.error()).toContain('droits');
      expect(store.auditLogLoadingMore()).toBe(false);
    });
  });

  describe('actions', () => {
    it.each([
      ['saveCabinet', 'updateCabinet', INFO, ['c1', INFO], 'Informations enregistrées.'],
      ['saveCatalogChoices', 'saveCatalogChoices', { insurersByProduct: {}, enabledProducts: [], autoSubmitInsurers: [] }, null, 'Assureurs et produits enregistrés.'],
      ['invite', 'invite', { email: 'a@test.fr', role: 'courtier' }, ['a@test.fr', 'courtier'], 'Invitation envoyée.'],
      ['setRole', 'setRole', { uid: 'u2', role: 'admin' }, ['u2', 'admin'], 'Rôle modifié.'],
      ['cancelInvitation', 'cancelInvitation', 'i1', ['i1'], 'Invitation annulée.'],
      ['setStatus', 'setStatus', { uid: 'u2', status: 'disabled' }, ['u2', 'disabled'], 'Statut du membre modifié.'],
      ['resetDevice', 'resetDevice', 'u2', ['u2'], 'Appareil réinitialisé : le membre peut se connecter depuis son nouvel appareil.'],
    ] as const)('doit appeler le service et confirmer quand %s est demandé', (method, serviceMethod, input, args, message) => {
      // quand
      (store[method] as (value: unknown) => void)(input);

      // alors
      if (args) expect(service[serviceMethod]).toHaveBeenCalledWith(...args);
      else expect(service[serviceMethod]).toHaveBeenCalledOnce();
      expect(store.successMessage()).toBe(message);
      expect(store.isFulfilled()).toBe(true);
    });

    it('doit envoyer le logo du cabinet courant et confirmer', () => {
      // étant donné
      const file = new File(['x'], 'logo.png');

      // quand
      store.uploadLogo(file);

      // alors
      expect(service.uploadLogo).toHaveBeenCalledWith('c1', file);
      expect(store.successMessage()).toBe('Logo mis à jour.');
    });

    it('doit effacer le message de réussite quand il a été montré', () => {
      // étant donné
      const file = new File(['x'], 'logo.png');
      store.uploadLogo(file);
      expect(store.successMessage()).toBe('Logo mis à jour.');

      // quand
      store.clearMessage();

      // alors
      expect(store.successMessage()).toBeNull();
    });

    it('doit ignorer une écriture sur le cabinet, sans bloquer le formulaire, quand il n’y a pas de cabinet', () => {
      // étant donné
      cabinetId.set(null);

      // quand
      store.saveCabinet(INFO);

      // alors
      expect(service.updateCabinet).not.toHaveBeenCalled();
      expect(store.requestStatus()).toBe('idle');
    });

    it('doit afficher le refus du serveur', () => {
      // étant donné
      service.invite.mockReturnValueOnce(throwError(() => ({ code: 'functions/already-exists', message: 'Déjà membre.' })));

      // quand
      store.invite({ email: 'a@test.fr', role: 'courtier' });

      // alors
      expect(store.error()).toBe('Déjà membre.');
      expect(store.successMessage()).toBeNull();
    });

    it('doit ignorer une seconde action pendant la première', () => {
      // étant donné
      service.setRole.mockReturnValueOnce(new Subject());

      // quand
      store.setRole({ uid: 'u2', role: 'admin' });
      store.setRole({ uid: 'u3', role: 'admin' });

      // alors
      expect(service.setRole).toHaveBeenCalledOnce();
      expect(store.isPending()).toBe(true);
    });
  });
});
