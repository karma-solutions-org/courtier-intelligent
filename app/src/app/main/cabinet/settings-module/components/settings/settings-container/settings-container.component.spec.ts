import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Cabinet } from '@shared';
import { page } from 'vitest/browser';
import { AuthStore } from '../../../../../commons/authentication-module/store/auth.store';
import { ExtranetReliabilityStore } from '../../../store/extranet-reliability.store';
import { SettingsStore } from '../../../store/settings.store';
import { AuditLogPanelPresentationComponent } from '../audit-log-panel-presentation/audit-log-panel-presentation.component';
import { CabinetFormPresentationComponent } from '../cabinet-form-presentation/cabinet-form-presentation.component';
import { CatalogPanelPresentationComponent } from '../catalog-panel-presentation/catalog-panel-presentation.component';
import { MembersPanelPresentationComponent } from '../members-panel-presentation/members-panel-presentation.component';
import { SettingsContainerComponent } from './settings-container.component';

const CABINET = {
  id: 'c1',
  name: 'Cabinet Martin',
  limits: { maxUtilisateurs: 5, resetsAppareilParMois: 4, maxAppareilsParUtilisateur: 2 },
  enabledProducts: ['auto'],
  autoSubmitInsurers: ['alpha'],
} as unknown as Cabinet;

function fakeStore() {
  return {
    error: signal<string | null>(null),
    cabinet: signal<Cabinet | null>(CABINET),
    isPending: signal(false),
    members: signal([]),
    invitations: signal([]),
    deviceResetsUsed: signal(1),
    products: signal([]),
    insurersByProduct: signal({ auto: ['alpha'] }),
    insurers: signal([]),
    auditLog: signal([]),
    auditLogHasMore: signal(false),
    auditLogLoadingMore: signal(false),
    successMessage: signal<string | null>(null),
    clearMessage: vi.fn(),
    saveCabinet: vi.fn(),
    uploadLogo: vi.fn(),
    invite: vi.fn(),
    setRole: vi.fn(),
    setStatus: vi.fn(),
    cancelInvitation: vi.fn(),
    resetDevice: vi.fn(),
    saveCatalogChoices: vi.fn(),
    loadMoreAuditLog: vi.fn(),
  };
}

function fakeReliability() {
  return {
    report: signal(null),
    period: signal(30),
    isPending: signal(false),
    error: signal<string | null>(null),
    ensureLoaded: vi.fn(),
    load: vi.fn(),
  };
}

describe('SettingsContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let reliability: ReturnType<typeof fakeReliability>;
  let snackBar: { open: ReturnType<typeof vi.fn> };

  async function setup() {
    store = fakeStore();
    reliability = fakeReliability();
    snackBar = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: SettingsStore, useValue: store },
        { provide: AuthStore, useValue: { user: signal({ uid: 'u1' }) } },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    TestBed.overrideComponent(SettingsContainerComponent, { set: { providers: [{ provide: ExtranetReliabilityStore, useValue: reliability }] } });
    // L'onglet choisi est reporté dans l'URL : sans intérêt ici.
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SettingsContainerComponent);
    await fixture.whenStable();
    const root = page.elementLocator(fixture.nativeElement);
    const openTab = async (name: string) => {
      await root.getByRole('tab', { name }).click();
      await fixture.whenStable();
    };
    const panel = <T>(type: new (...args: never[]) => T) => fixture.debugElement.query(By.directive(type))?.componentInstance as T;
    return { fixture, root, openTab, panel };
  }

  it('doit transmettre le cabinet au formulaire de l’onglet Cabinet', async () => {
    // étant donné
    const { root, panel } = await setup();

    // alors
    await expect.element(root.getByRole('heading', { name: 'Paramètres du cabinet' })).toBeVisible();
    const form = panel(CabinetFormPresentationComponent);
    expect(form.cabinet()).toBe(CABINET);
  });

  it('doit enregistrer les informations et le logo par le store quand le formulaire de l’onglet Cabinet les émet', async () => {
    // étant donné
    const { panel } = await setup();
    const form = panel(CabinetFormPresentationComponent);
    const info = { name: 'Cabinet Durand', orias: null, address: null, phone: null, email: null };
    const logo = new File(['x'], 'logo.png');

    // quand
    form.saved.emit(info);
    form.logoSelected.emit(logo);

    // alors
    expect(store.saveCabinet).toHaveBeenCalledWith(info);
    expect(store.uploadLogo).toHaveBeenCalledWith(logo);
  });

  it('doit transmettre à l’onglet Membres les limites de l’offre et l’utilisateur courant quand il s’ouvre', async () => {
    // étant donné
    const { openTab, panel } = await setup();

    // quand
    await openTab('Membres');

    // alors
    const members = panel(MembersPanelPresentationComponent);
    expect(members.maxUtilisateurs()).toBe(5);
    expect(members.deviceResetsQuota()).toBe(4);
    expect(members.maxAppareilsParUtilisateur()).toBe(2);
    expect(members.deviceResetsUsed()).toBe(1);
    expect(members.currentUid()).toBe('u1');
  });

  it('doit passer au store les actions de l’onglet Membres', async () => {
    // étant donné
    const { openTab, panel } = await setup();
    await openTab('Membres');
    const members = panel(MembersPanelPresentationComponent);

    // quand
    members.invited.emit({ email: 'paul@b.fr', role: 'courtier' } as never);
    members.roleChanged.emit({ uid: 'u2', role: 'admin' } as never);
    members.statusChanged.emit({ uid: 'u2', status: 'disabled' } as never);
    members.invitationCancelled.emit('i1' as never);
    members.deviceReset.emit('u2' as never);

    // alors
    expect(store.invite).toHaveBeenCalledWith({ email: 'paul@b.fr', role: 'courtier' });
    expect(store.setRole).toHaveBeenCalledWith({ uid: 'u2', role: 'admin' });
    expect(store.setStatus).toHaveBeenCalledWith({ uid: 'u2', status: 'disabled' });
    expect(store.cancelInvitation).toHaveBeenCalledWith('i1');
    expect(store.resetDevice).toHaveBeenCalledWith('u2');
  });

  it("doit appliquer les limites par défaut quand l'onglet Membres s'ouvre avant le chargement du cabinet", async () => {
    // étant donné
    const { fixture, openTab, panel } = await setup();
    store.cabinet.set(null);
    await fixture.whenStable();

    // quand
    await openTab('Membres');

    // alors
    const members = panel(MembersPanelPresentationComponent);
    expect([members.maxUtilisateurs(), members.deviceResetsQuota(), members.maxAppareilsParUtilisateur()]).toEqual([3, 2, 1]);
  });

  it('doit transmettre à l’onglet Assureurs et produits les choix actuels du cabinet quand il s’ouvre', async () => {
    // étant donné
    const { openTab, panel } = await setup();

    // quand
    await openTab('Assureurs et produits');

    // alors
    const catalog = panel(CatalogPanelPresentationComponent);
    expect(catalog.enabledProducts()).toEqual(['auto']);
    expect(catalog.insurersByProduct()).toEqual({ auto: ['alpha'] });
    expect(catalog.autoSubmitInsurers()).toEqual(['alpha']);
  });

  it('doit enregistrer les choix quand l’onglet Assureurs et produits les émet', async () => {
    // étant donné
    const { openTab, panel } = await setup();
    await openTab('Assureurs et produits');
    const catalog = panel(CatalogPanelPresentationComponent);

    // quand
    catalog.saved.emit({ enabledProducts: [] } as never);

    // alors
    expect(store.saveCatalogChoices).toHaveBeenCalledWith({ enabledProducts: [] });
  });

  it("doit calculer le bilan de fiabilité seulement quand son onglet s'ouvre", async () => {
    // étant donné
    const { openTab } = await setup();
    expect(reliability.ensureLoaded).not.toHaveBeenCalled();

    // quand
    await openTab('Fiabilité des extranets');

    // alors
    expect(reliability.ensureLoaded).toHaveBeenCalledTimes(1);
  });

  it('doit charger la suite du journal quand l’onglet Connexions la demande', async () => {
    // étant donné
    const { openTab, panel } = await setup();
    await openTab('Connexions');

    // quand
    panel(AuditLogPanelPresentationComponent).loadMore.emit();

    // alors
    expect(store.loadMoreAuditLog).toHaveBeenCalled();
  });

  it("doit afficher l'erreur, puis montrer et effacer le message de réussite quand le store les signale", async () => {
    // étant donné
    const { fixture } = await setup();

    // quand
    store.error.set('Enregistrement impossible.');
    store.successMessage.set('Cabinet enregistré.');
    await fixture.whenStable();

    // alors
    // Le localisateur de l'hôte s'appuie sur son texte, que l'erreur modifie : recherche dans la page.
    await expect.element(page.getByRole('alert')).toHaveTextContent('Enregistrement impossible.');
    expect(snackBar.open).toHaveBeenCalledWith('Cabinet enregistré.', undefined, { duration: 3000 });
    expect(store.clearMessage).toHaveBeenCalled();
  });
});
