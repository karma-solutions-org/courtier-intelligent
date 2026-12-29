import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Assure, AssureDocument, Dossier } from '@shared';
import { provideIsoDates } from '../../../../../../core/providers/iso-date-adapter';
import { AuthStore } from '../../../../../commons/authentication-module/store/auth.store';
import { AssuresStore } from '../../../store/assures.store';
import { AssureDetailPresentationComponent } from '../assure-detail-presentation/assure-detail-presentation.component';
import { AssureDetailContainerComponent } from './assure-detail-container.component';

const LEA = { id: 'a1', type: 'particulier', firstName: 'Léa', lastName: 'Martin' } as unknown as Assure;

function fakeStore() {
  return {
    selected: signal<Assure | null>(LEA),
    loaded: signal(true),
    dossiers: signal<Dossier[]>([]),
    documents: signal<AssureDocument[]>([]),
    isPending: signal(false),
    error: signal<string | null>(null),
    duplicates: signal([]),
    successMessage: signal<string | null>(null),
    deleted: signal(false),
    listenDocuments: vi.fn(),
    select: vi.fn(),
    resetStatus: vi.fn(),
    clearMessage: vi.fn(),
    checkDuplicates: vi.fn(),
    remove: vi.fn(),
    update: vi.fn(),
    openDocument: vi.fn(),
  };
}

describe('AssureDetailContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let snackBar: { open: ReturnType<typeof vi.fn> };
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  async function setup(role: 'admin' | 'courtier' = 'courtier') {
    store = fakeStore();
    snackBar = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideIsoDates(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AssuresStore, useValue: store },
        { provide: AuthStore, useValue: { role: signal(role), cabinetId: signal('c1') } },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AssureDetailContainerComponent);
    fixture.componentRef.setInput('id', 'a1');
    await fixture.whenStable();
    const detail = () =>
      fixture.debugElement.query(By.directive(AssureDetailPresentationComponent)).componentInstance as AssureDetailPresentationComponent;
    return { fixture, detail };
  }

  it('doit sélectionner le client de la route, écouter ses pièces et repartir d’un état propre', async () => {
    // quand
    const { detail } = await setup();

    // alors
    expect(store.select).toHaveBeenCalledWith('a1');
    expect(store.resetStatus).toHaveBeenCalled();
    const params = store.listenDocuments.mock.calls[0][0] as () => unknown;
    expect(params()).toEqual({ cabinetId: 'c1', assureId: 'a1' });
    expect(detail().assure()).toBe(LEA);
  });

  it('doit ne pas permettre la suppression à un courtier', async () => {
    // étant donné
    const courtier = await setup('courtier');

    // alors
    expect(courtier.detail().isAdmin()).toBe(false);
  });

  it("doit réserver la suppression à l'administrateur", async () => {
    // étant donné
    const admin = await setup('admin');

    // alors
    expect(admin.detail().isAdmin()).toBe(true);
  });

  it('doit passer en saisie (statut remis à zéro) quand le courtier modifie, puis revenir à la lecture quand il annule', async () => {
    // étant donné
    const { fixture, detail } = await setup();
    store.resetStatus.mockClear();

    // quand
    detail().editStarted.emit();
    await fixture.whenStable();

    // alors
    expect(store.resetStatus).toHaveBeenCalled();
    expect(detail().editing()).toBe(true);

    // quand
    detail().editCancelled.emit();
    await fixture.whenStable();

    // alors
    expect(detail().editing()).toBe(false);
  });

  it('doit afficher un message, puis revenir à la lecture quand l’enregistrement réussit', async () => {
    // étant donné
    const { fixture, detail } = await setup();
    detail().editStarted.emit();
    await fixture.whenStable();

    // quand
    store.successMessage.set('Client mis à jour.');
    await fixture.whenStable();

    // alors
    expect(snackBar.open).toHaveBeenCalledWith('Client mis à jour.', undefined, { duration: 3000 });
    expect(store.clearMessage).toHaveBeenCalled();
    expect(detail().editing()).toBe(false);
  });

  it('doit transmettre au store l’enregistrement, le contrôle des doublons (hors ce client) et l’ouverture d’une pièce', async () => {
    // étant donné
    const { detail } = await setup();
    const form = { type: 'particulier' } as never;

    // quand
    detail().updateRequested.emit({ id: 'a1', form });
    detail().candidateChanged.emit({ email: 'lea@b.fr' } as never);
    detail().documentOpened.emit({ id: 'p1' } as AssureDocument);

    // alors
    expect(store.update).toHaveBeenCalledWith({ id: 'a1', form });
    expect(store.checkDuplicates).toHaveBeenCalledWith({ candidate: { email: 'lea@b.fr' }, excludeId: 'a1' });
    expect(store.openDocument).toHaveBeenCalledWith({ id: 'p1' });
  });

  it('doit demander confirmation de la suppression, puis revenir à la liste une fois le client supprimé', async () => {
    // étant donné
    const { fixture, detail } = await setup('admin');

    // quand
    detail().confirmingDeleteChanged.emit(true);
    await fixture.whenStable();

    // alors
    expect(detail().confirmingDelete()).toBe(true);

    // quand
    detail().deleteRequested.emit('a1');

    // alors
    expect(store.remove).toHaveBeenCalledWith('a1');

    // quand
    store.deleted.set(true);
    await fixture.whenStable();

    // alors
    expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients');
  });

  it('doit refermer la saisie et la confirmation quand le client change', async () => {
    // étant donné
    const { fixture, detail } = await setup('admin');
    detail().editStarted.emit();
    detail().confirmingDeleteChanged.emit(true);
    await fixture.whenStable();

    // quand
    fixture.componentRef.setInput('id', 'a2');
    await fixture.whenStable();

    // alors
    expect(store.select).toHaveBeenLastCalledWith('a2');
    expect(detail().editing()).toBe(false);
    expect(detail().confirmingDelete()).toBe(false);
  });

  it('doit laisser la sortie libre quand aucune modification n’est en cours', async () => {
    // étant donné
    const { fixture } = await setup();

    // alors
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });
});
