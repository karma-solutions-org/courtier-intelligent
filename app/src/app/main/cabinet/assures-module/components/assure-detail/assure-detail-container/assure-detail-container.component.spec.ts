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

  it('sélectionne le client de la route, écoute ses pièces et repart d’un état propre', async () => {
    const { detail } = await setup();
    expect(store.select).toHaveBeenCalledWith('a1');
    expect(store.resetStatus).toHaveBeenCalled();
    const params = store.listenDocuments.mock.calls[0][0] as () => unknown;
    expect(params()).toEqual({ cabinetId: 'c1', assureId: 'a1' });
    expect(detail().assure()).toBe(LEA);
  });

  it("suppression réservée à l'administrateur", async () => {
    const courtier = await setup('courtier');
    expect(courtier.detail().isAdmin()).toBe(false);

    TestBed.resetTestingModule();
    const admin = await setup('admin');
    expect(admin.detail().isAdmin()).toBe(true);
  });

  it('modifier : passe en saisie (statut remis à zéro), annuler revient à la lecture', async () => {
    const { fixture, detail } = await setup();
    store.resetStatus.mockClear();
    detail().editStarted.emit();
    await fixture.whenStable();
    expect(store.resetStatus).toHaveBeenCalled();
    expect(detail().editing()).toBe(true);

    detail().editCancelled.emit();
    await fixture.whenStable();
    expect(detail().editing()).toBe(false);
  });

  it('enregistrement réussi : message, puis retour à la lecture', async () => {
    const { fixture, detail } = await setup();
    detail().editStarted.emit();
    await fixture.whenStable();

    store.successMessage.set('Client mis à jour.');
    await fixture.whenStable();
    expect(snackBar.open).toHaveBeenCalledWith('Client mis à jour.', undefined, { duration: 3000 });
    expect(store.clearMessage).toHaveBeenCalled();
    expect(detail().editing()).toBe(false);
  });

  it('enregistrer, contrôler les doublons (hors ce client), ouvrir une pièce', async () => {
    const { detail } = await setup();
    const form = { type: 'particulier' } as never;
    detail().updateRequested.emit({ id: 'a1', form });
    detail().candidateChanged.emit({ email: 'lea@b.fr' } as never);
    detail().documentOpened.emit({ id: 'p1' } as AssureDocument);
    expect(store.update).toHaveBeenCalledWith({ id: 'a1', form });
    expect(store.checkDuplicates).toHaveBeenCalledWith({ candidate: { email: 'lea@b.fr' }, excludeId: 'a1' });
    expect(store.openDocument).toHaveBeenCalledWith({ id: 'p1' });
  });

  it('suppression : confirmation, puis retour à la liste une fois le client supprimé', async () => {
    const { fixture, detail } = await setup('admin');
    detail().confirmingDeleteChanged.emit(true);
    await fixture.whenStable();
    expect(detail().confirmingDelete()).toBe(true);

    detail().deleteRequested.emit('a1');
    expect(store.remove).toHaveBeenCalledWith('a1');
    store.deleted.set(true);
    await fixture.whenStable();
    expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients');
  });

  it('changer de client referme la saisie et la confirmation', async () => {
    const { fixture, detail } = await setup('admin');
    detail().editStarted.emit();
    detail().confirmingDeleteChanged.emit(true);
    await fixture.whenStable();

    fixture.componentRef.setInput('id', 'a2');
    await fixture.whenStable();
    expect(store.select).toHaveBeenLastCalledWith('a2');
    expect(detail().editing()).toBe(false);
    expect(detail().confirmingDelete()).toBe(false);
  });

  it('pas de modification en cours : la sortie est libre', async () => {
    const { fixture } = await setup();
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });
});
