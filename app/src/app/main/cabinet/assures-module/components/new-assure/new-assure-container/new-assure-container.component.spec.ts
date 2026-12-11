import { Component, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { provideIsoDates } from '../../../../../../core/providers/iso-date-adapter';
import { ReadPiece } from '../../../models/assure-document-import.model';
import { AssureDocumentImportContainerComponent } from '../../assure-document-import/assure-document-import-container/assure-document-import-container.component';
import { AssuresStore } from '../../../store/assures.store';
import { AssureFormPresentationComponent } from '../../assure-form/assure-form-presentation/assure-form-presentation.component';
import { NewAssureContainerComponent } from './new-assure-container.component';

const piece = (type: ReadPiece['type'], values: ReadPiece['values']): ReadPiece => ({ type, values, storagePath: `tmp/${type}.pdf`, fileName: `${type}.pdf` });

function fakeStore() {
  return {
    createdId: signal<string | null>(null),
    piecesAttachResult: signal<'ok' | 'partial' | null>(null),
    isPending: signal(false),
    error: signal<string | null>(null),
    duplicates: signal([]),
    resetStatus: vi.fn(),
    checkDuplicates: vi.fn(),
    create: vi.fn(),
    attachPieces: vi.fn(),
  };
}

/** Remplace l'import de pièces (testé à part) : le conteneur n'en attend que l'événement « pièce lue ». */
@Component({ selector: 'app-assure-document-import-container', template: '' })
class ImportStubComponent {
  readonly pieceRead = output<ReadPiece>();
}

describe('NewAssureContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let snackBar: { open: ReturnType<typeof vi.fn> };
  let navigate: ReturnType<typeof vi.spyOn>;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  async function setup() {
    store = fakeStore();
    snackBar = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideIsoDates(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AssuresStore, useValue: store },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    TestBed.overrideComponent(NewAssureContainerComponent, {
      remove: { imports: [AssureDocumentImportContainerComponent] },
      add: { imports: [ImportStubComponent] },
    });
    const router = TestBed.inject(Router);
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(NewAssureContainerComponent);
    await fixture.whenStable();
    const form = fixture.debugElement.query(By.directive(AssureFormPresentationComponent)).componentInstance as AssureFormPresentationComponent;
    const importer = fixture.debugElement.query(By.directive(ImportStubComponent)).componentInstance as ImportStubComponent;
    const read = (...pieces: ReadPiece[]) => pieces.forEach(p => importer.pieceRead.emit(p));
    return { fixture, form, read };
  }

  it('repart d’un état propre ; le formulaire est en création', async () => {
    const { form } = await setup();
    expect(store.resetStatus).toHaveBeenCalled();
    expect(form.mode()).toBe('create');
    expect(form.prefill()).toBeNull();
  });

  it('créer, contrôler les doublons, annuler (retour à la liste)', async () => {
    const { form } = await setup();
    const value = { type: 'particulier', lastName: 'Martin' } as never;
    form.submitted.emit(value);
    form.candidateChanged.emit({ email: 'lea@b.fr' } as never);
    form.cancelled.emit();
    expect(store.create).toHaveBeenCalledWith(value);
    expect(store.checkDuplicates).toHaveBeenCalledWith({ candidate: { email: 'lea@b.fr' } });
    expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients');
  });

  it('client créé sans pièce : ouvre sa fiche', async () => {
    const { fixture } = await setup();
    store.createdId.set('a9');
    await fixture.whenStable();
    expect(store.attachPieces).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/espace/clients', 'a9']);
  });

  describe('pièces lues', () => {
    it('pré-remplissent le formulaire : la première lecture d’un champ l’emporte, un Kbis rend le client professionnel', async () => {
      const { fixture, form, read } = await setup();
      read(
        piece('cin', { lastName: 'Martin', firstName: 'Léa' }),
        piece('kbis', { lastName: 'Autre', companyName: 'ACME SAS', siret: '12345678901234' }),
      );
      await fixture.whenStable();
      expect(form.prefill()).toEqual({ lastName: 'Martin', firstName: 'Léa', companyName: 'ACME SAS', siret: '12345678901234', type: 'pro' });
    });

    it('client créé : les pièces sont rangées avec lui, puis sa fiche s’ouvre', async () => {
      const { fixture, read } = await setup();
      const cin = piece('cin', { lastName: 'Martin' });
      read(cin);
      await fixture.whenStable();

      store.createdId.set('a9');
      await fixture.whenStable();
      expect(store.attachPieces).toHaveBeenCalledWith({ assureId: 'a9', pieces: [cin] });
      expect(navigate).not.toHaveBeenCalled();

      store.piecesAttachResult.set('ok');
      await fixture.whenStable();
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/espace/clients', 'a9']);
    });

    it('une pièce non rangée : prévenu, et la fiche s’ouvre quand même', async () => {
      const { fixture, read } = await setup();
      read(piece('cin', { lastName: 'Martin' }));
      await fixture.whenStable();
      store.createdId.set('a9');
      await fixture.whenStable();

      store.piecesAttachResult.set('partial');
      await fixture.whenStable();
      expect(snackBar.open).toHaveBeenCalledWith("Le client est créé, mais la pièce n'a pas pu être rangée avec sa fiche.", undefined, {
        duration: 5000,
      });
      expect(navigate).toHaveBeenCalledWith(['/espace/clients', 'a9']);
    });
  });

  it('client créé : plus rien à protéger à la sortie', async () => {
    const { fixture } = await setup();
    store.createdId.set('a9');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });
});
