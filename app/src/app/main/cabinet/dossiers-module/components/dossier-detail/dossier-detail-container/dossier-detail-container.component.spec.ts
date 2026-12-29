import { Component, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { CanonicalPath, Dossier } from '@shared';
import { of } from 'rxjs';
import { AuthStore } from '../../../../../commons/authentication-module/store/auth.store';
import { DossierStore } from '../../../store/dossier.store';
import { DossierDetailView } from '../../../util/dossier-stages.utils';
import { SansSuiteDialogPresentationComponent } from '../../sans-suite-dialog/sans-suite-dialog-presentation/sans-suite-dialog-presentation.component';
import { DossierDetailPresentationComponent } from '../dossier-detail-presentation/dossier-detail-presentation.component';
import { DossierDetailContainerComponent } from './dossier-detail-container.component';

/**
 * Remplace la fiche (testée à part) : chaque vue y embarque son propre conteneur (tarification, documents…).
 * Mêmes entrées et sorties que la vraie présentation.
 */
@Component({ selector: 'app-dossier-detail-presentation', template: '' })
class DetailStubComponent {
  readonly dossier = input<unknown>();
  readonly assure = input<unknown>();
  readonly product = input<unknown>();
  readonly error = input<unknown>();
  readonly loaded = input<unknown>();
  readonly backUrl = input<string>();
  readonly selected = input<DossierDetailView>();
  readonly currentStage = input<unknown>();
  readonly activeMembers = input<unknown>();
  readonly isAdmin = input<boolean>();
  readonly confirmingDelete = input<boolean>();
  readonly deleting = input<boolean>();
  readonly closing = input<unknown>();
  readonly schema = input<unknown>();
  readonly answers = input<unknown>();
  readonly toVerify = input<unknown>();
  readonly missing = input<unknown>();
  readonly missingLabels = input<string>();
  readonly isComplete = input<unknown>();
  readonly answersEditable = input<unknown>();
  readonly editingDuringPricing = input<unknown>();
  readonly saveStatus = input<unknown>();
  readonly need = input<unknown>();
  readonly guarantees = input<unknown>();
  readonly needSuggestion = input<unknown>();
  readonly needEditable = input<unknown>();
  readonly needPending = input<unknown>();
  readonly events = input<unknown>();
  readonly memberNames = input<unknown>();
  readonly insurerNames = input<unknown>();
  readonly eventsHasMore = input<unknown>();
  readonly eventsLoadingMore = input<unknown>();

  readonly selectedChanged = output<DossierDetailView>();
  readonly assignRequested = output<string>();
  readonly closeRequested = output<{ id: string; reference: string | null }>();
  readonly confirmingDeleteChanged = output<boolean>();
  readonly removeRequested = output<string>();
  readonly answerChanged = output<{ path: CanonicalPath; value: unknown }>();
  readonly answerVerified = output<CanonicalPath>();
  readonly saveRequested = output<void>();
  readonly needSaved = output<unknown>();
  readonly needValidated = output<void>();
  readonly loadMoreEvents = output<void>();
}

function fakeStore() {
  return {
    dossier: signal<Dossier | null>({ id: 'd1', reference: 'AUTO-0042', status: 'tarification', assureId: 'a1' } as Dossier),
    assure: signal(null),
    product: signal(null),
    error: signal<string | null>(null),
    loaded: signal(true),
    activeMembers: signal([]),
    closing: signal(false),
    removeStatus: signal<'idle' | 'pending' | 'done' | 'failed'>('idle'),
    schema: signal(null),
    answers: signal({}),
    toVerify: signal([]),
    missing: signal<string[]>(['vehicle.brand', 'extra.inconnu']),
    labels: signal(new Map([['vehicle.brand', 'Marque']])),
    isComplete: signal(false),
    answersEditable: signal(true),
    editingDuringPricing: signal(false),
    saveStatus: signal<'idle' | 'saving' | 'saved'>('idle'),
    hasPendingEdits: signal(false),
    need: signal(null),
    guarantees: signal([]),
    needSuggestion: signal(null),
    needEditable: signal(false),
    needPending: signal(false),
    events: signal([]),
    memberNames: signal(new Map()),
    insurerNames: signal(new Map()),
    eventsHasMore: signal(false),
    eventsLoadingMore: signal(false),
    notice: signal<{ text: string; duration: number } | null>(null),
    successMessage: signal<string | null>(null),
    select: vi.fn(),
    setAutosave: vi.fn(),
    clearMessages: vi.fn(),
    clearNotice: vi.fn(),
    clearSuccess: vi.fn(),
    resetRemoveStatus: vi.fn(),
    classerSansSuite: vi.fn(),
    remove: vi.fn(),
    assign: vi.fn(),
    edit: vi.fn(),
    confirmVerified: vi.fn(),
    saveNow: vi.fn(),
    saveNeed: vi.fn(),
    validateNeed: vi.fn(),
    loadMoreEvents: vi.fn(),
  };
}

describe('DossierDetailContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let dialog: { open: ReturnType<typeof vi.fn> };
  let snackBar: { open: ReturnType<typeof vi.fn> };
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  async function setup(role: 'admin' | 'courtier' = 'courtier', motif: string | undefined = undefined) {
    store = fakeStore();
    dialog = { open: vi.fn(() => ({ afterClosed: () => of(motif) })) };
    snackBar = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DossierStore, useValue: store },
        { provide: AuthStore, useValue: { role: signal(role) } },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    TestBed.overrideComponent(DossierDetailContainerComponent, {
      remove: { imports: [DossierDetailPresentationComponent] },
      add: { imports: [DetailStubComponent] },
    });
    navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(DossierDetailContainerComponent);
    fixture.componentRef.setInput('id', 'd1');
    await fixture.whenStable();
    const view = fixture.debugElement.query(By.directive(DetailStubComponent)).componentInstance as DetailStubComponent;
    return { fixture, view };
  }

  it('doit sélectionner le dossier de la route, sans enregistrement à la frappe, et suivre la route quand elle change', async () => {
    // étant donné
    const { fixture } = await setup();

    // alors
    expect(store.select).toHaveBeenCalledWith('d1');
    expect(store.setAutosave).toHaveBeenCalledWith(false);
    expect(store.clearMessages).toHaveBeenCalled();

    // quand
    fixture.componentRef.setInput('id', 'd2');
    await fixture.whenStable();

    // alors
    expect(store.select).toHaveBeenLastCalledWith('d2');
  });

  it("doit s'ouvrir sur l'étape du dossier, laisser le courtier en changer, puis suivre l'avancement du dossier", async () => {
    // étant donné
    const { fixture, view } = await setup();

    // alors
    expect(view.currentStage()).toBe('pricing');
    expect(view.selected()).toBe('pricing');

    // quand
    view.selectedChanged.emit('history');
    await fixture.whenStable();

    // alors
    expect(view.selected()).toBe('history');

    // quand
    store.dossier.set({ ...store.dossier()!, status: 'comparaison' } as Dossier);
    await fixture.whenStable();

    // alors
    expect(view.selected()).toBe('comparison');
  });

  it("doit ramener à l'espace du client, et à la liste des clients quand le dossier n'est plus là", async () => {
    // étant donné
    const { fixture, view } = await setup();

    // alors
    expect(view.backUrl()).toBe('/espace/clients/a1');

    // quand
    store.dossier.set(null);
    await fixture.whenStable();

    // alors
    expect(view.backUrl()).toBe('/espace/clients');
  });

  it('doit nommer les champs manquants par leur libellé', async () => {
    // étant donné
    const { view } = await setup();

    // alors
    expect(view.missingLabels()).toBe('Marque, Champ sans libellé');
  });

  it("doit ne pas proposer la suppression à un courtier qui n'est pas administrateur", async () => {
    // étant donné
    const courtier = await setup('courtier');

    // alors
    expect(courtier.view.isAdmin()).toBe(false);
  });

  it("doit proposer la suppression à l'administrateur", async () => {
    // étant donné
    const admin = await setup('admin');

    // alors
    expect(admin.view.isAdmin()).toBe(true);
  });

  it('doit transmettre au store les actions de la vue', async () => {
    // étant donné
    const { view } = await setup();

    // quand
    view.assignRequested.emit('u2');
    view.answerChanged.emit({ path: 'vehicle.brand' as CanonicalPath, value: 'Peugeot' });
    view.answerVerified.emit('vehicle.brand' as CanonicalPath);
    view.saveRequested.emit();
    view.needSaved.emit({ mandatoryGuarantees: [] });
    view.needValidated.emit();
    view.loadMoreEvents.emit();

    // alors
    expect(store.assign).toHaveBeenCalledWith('u2');
    expect(store.edit).toHaveBeenCalledWith('vehicle.brand', 'Peugeot');
    expect(store.confirmVerified).toHaveBeenCalledWith('vehicle.brand');
    expect(store.saveNow).toHaveBeenCalledWith({ event: true });
    expect(store.saveNeed).toHaveBeenCalledWith({ mandatoryGuarantees: [] });
    expect(store.validateNeed).toHaveBeenCalled();
    expect(store.loadMoreEvents).toHaveBeenCalled();
  });

  it('doit classer le dossier quand le courtier le classe sans suite avec un motif', async () => {
    // étant donné
    const { fixture, view } = await setup('courtier', 'Client injoignable');

    // quand
    view.closeRequested.emit({ id: 'd1', reference: 'AUTO-0042' });
    await fixture.whenStable();

    // alors
    expect(dialog.open).toHaveBeenCalledWith(SansSuiteDialogPresentationComponent, { data: { reference: 'AUTO-0042' } });
    expect(store.classerSansSuite).toHaveBeenCalledWith({ dossierId: 'd1', motif: 'Client injoignable' });
  });

  it('doit ne rien changer quand la boîte de classement sans suite est fermée sans motif', async () => {
    // étant donné
    const { fixture, view } = await setup('courtier', undefined);

    // quand
    view.closeRequested.emit({ id: 'd1', reference: 'AUTO-0042' });
    await fixture.whenStable();

    // alors
    expect(store.classerSansSuite).not.toHaveBeenCalled();
  });

  describe("étant donné l'administrateur qui met le dossier à la corbeille", () => {
    it("doit revenir à l'espace du client, mémorisé à la demande, quand la mise à la corbeille réussit", async () => {
      // étant donné
      const { fixture, view } = await setup('admin');

      // quand
      view.confirmingDeleteChanged.emit(true);
      view.removeRequested.emit('d1');

      // alors
      expect(store.remove).toHaveBeenCalledWith('d1');

      // quand
      store.removeStatus.set('pending');
      await fixture.whenStable();

      // alors
      expect(view.deleting()).toBe(true);

      // quand
      // Le dossier disparaît du store : le retour se fait quand même vers son client.
      store.dossier.set(null);
      store.removeStatus.set('done');
      await fixture.whenStable();

      // alors
      expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients/a1');
      expect(store.resetRemoveStatus).toHaveBeenCalled();
    });

    it('doit refermer la confirmation quand la mise à la corbeille échoue', async () => {
      // étant donné
      const { fixture, view } = await setup('admin');

      // quand
      view.confirmingDeleteChanged.emit(true);
      await fixture.whenStable();

      // alors
      expect(view.confirmingDelete()).toBe(true);

      // quand
      store.removeStatus.set('failed');
      await fixture.whenStable();

      // alors
      expect(view.confirmingDelete()).toBe(false);
      expect(navigateByUrl).not.toHaveBeenCalled();
    });
  });

  it('doit afficher une fois les messages du store', async () => {
    // étant donné
    const { fixture } = await setup();

    // quand
    store.notice.set({ text: 'Dossier classé sans suite.', duration: 5000 });
    store.successMessage.set('Modifications enregistrées.');
    await fixture.whenStable();

    // alors
    expect(snackBar.open).toHaveBeenCalledWith('Dossier classé sans suite.', undefined, { duration: 5000 });
    expect(snackBar.open).toHaveBeenCalledWith('Modifications enregistrées.', undefined, { duration: 3000 });
    expect(store.clearNotice).toHaveBeenCalled();
    expect(store.clearSuccess).toHaveBeenCalled();
  });

  it('doit retenir la sortie de route quand des modifications ne sont pas enregistrées', async () => {
    // étant donné
    const { fixture } = await setup();

    // alors
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);

    // quand
    store.hasPendingEdits.set(true);

    // alors
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
  });

  it("doit retenir la fermeture de l'onglet pendant une saisie ou un enregistrement", async () => {
    // étant donné
    await setup();

    // quand
    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);

    // alors
    expect(quiet.defaultPrevented).toBe(false);

    // quand
    store.saveStatus.set('saving');
    const saving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(saving);

    // alors
    expect(saving.defaultPrevented).toBe(true);
  });
});
