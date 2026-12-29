import { TestBed } from '@angular/core/testing';
import { ExtranetReliabilityReport } from '@shared';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { SettingsService } from '../services/settings.service';
import { ExtranetReliabilityStore } from './extranet-reliability.store';

const report = (periodDays: 7 | 30 | 90): ExtranetReliabilityReport => ({
  periodDays,
  generatedAt: '2026-11-25T10:00:00.000Z',
  dossiersRead: 3,
  truncated: false,
  insurers: [],
});

describe('ExtranetReliabilityStore', () => {
  let extranetReliability: ReturnType<typeof vi.fn>;

  const create = () => {
    TestBed.configureTestingModule({
      providers: [ExtranetReliabilityStore, { provide: SettingsService, useValue: { extranetReliability } }],
    });
    return TestBed.inject(ExtranetReliabilityStore);
  };

  beforeEach(() => {
    extranetReliability = vi.fn((days: 7 | 30 | 90): Observable<ExtranetReliabilityReport> => of(report(days)));
  });

  it('doit ne rien calculer avant le premier affichage de l’onglet', () => {
    // quand
    const store = create();

    // alors
    expect(extranetReliability).not.toHaveBeenCalled();
    expect(store.period()).toBe(30);
    expect(store.report()).toBeNull();
  });

  it('doit calculer le bilan des 30 derniers jours, une seule fois, quand l’onglet s’affiche', () => {
    // étant donné
    const store = create();

    // quand
    store.ensureLoaded();
    store.ensureLoaded();

    // alors
    expect(extranetReliability).toHaveBeenCalledTimes(1);
    expect(extranetReliability).toHaveBeenCalledWith(30);
    expect(store.report()?.periodDays).toBe(30);
    expect(store.isPending()).toBe(false);
    expect(store.error()).toBeNull();
  });

  it('doit marquer le bilan en cours pendant le calcul et ne pas le relancer quand l’onglet s’affiche de nouveau', () => {
    // étant donné
    extranetReliability = vi.fn(() => NEVER);
    const store = create();

    // quand
    store.ensureLoaded();
    store.ensureLoaded();

    // alors
    expect(store.isPending()).toBe(true);
    expect(extranetReliability).toHaveBeenCalledTimes(1);
  });

  it("doit recalculer le bilan pour la nouvelle période et oublier l'ancien quand la période change", () => {
    // étant donné
    const store = create();
    store.ensureLoaded();

    extranetReliability.mockImplementation(() => NEVER);

    // quand
    store.load(90);

    // alors
    expect(extranetReliability).toHaveBeenLastCalledWith(90);
    expect(store.period()).toBe(90);
    expect(store.report()).toBeNull();
    expect(store.isPending()).toBe(true);
  });

  it('doit recalculer la période en cours quand le courtier clique « Actualiser »', () => {
    // étant donné
    const store = create();
    store.load(7);

    // quand
    store.load();

    // alors
    expect(extranetReliability.mock.calls).toEqual([[7], [7]]);
    expect(store.report()?.periodDays).toBe(7);
  });

  it("doit afficher en français l'erreur renvoyée par le serveur", () => {
    // étant donné
    extranetReliability = vi.fn(() =>
      throwError(() => ({ code: 'functions/permission-denied', message: 'Réservé aux administrateurs du cabinet.' })),
    );
    const store = create();

    // quand
    store.ensureLoaded();

    // alors
    expect(store.isPending()).toBe(false);
    expect(store.error()).toBe('Réservé aux administrateurs du cabinet.');
    expect(store.report()).toBeNull();
  });

  it('doit donner un message générique en français quand une erreur technique survient', () => {
    // étant donné
    extranetReliability = vi.fn(() => throwError(() => ({ code: 'functions/internal', message: 'INTERNAL' })));
    const store = create();

    // quand
    store.ensureLoaded();

    // alors
    expect(store.error()).toBe('Le service est momentanément indisponible. Réessayez.');
  });

  it('doit donner un message générique en français quand la function est absente', () => {
    // étant donné
    extranetReliability = vi.fn(() => throwError(() => ({ code: 'functions/internal', message: 'INTERNAL' })));
    const store = create();
    store.ensureLoaded();
    expect(store.error()).toBe('Le service est momentanément indisponible. Réessayez.');

    extranetReliability.mockImplementation(() => throwError(() => ({ code: 'functions/not-found', message: 'NOT FOUND' })));

    // quand
    store.load();

    // alors
    expect(store.error()).toBe("Le bilan de fiabilité n'est pas encore disponible. Réessayez plus tard.");
  });
});
