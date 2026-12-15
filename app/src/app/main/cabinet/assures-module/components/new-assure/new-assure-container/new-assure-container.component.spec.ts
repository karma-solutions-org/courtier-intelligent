import { Component, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { Product } from '@shared';
import { page } from 'vitest/browser';
import { provideIsoDates } from '../../../../../../core/providers/iso-date-adapter';
import { ReadPiece } from '../../../models/assure-document-import.model';
import { AssuresStore } from '../../../store/assures.store';
import { NewDevisStore } from '../../../store/new-devis.store';
import { AssureDocumentImportContainerComponent } from '../../assure-document-import/assure-document-import-container/assure-document-import-container.component';
import { AssureFormPresentationComponent } from '../../assure-form/assure-form-presentation/assure-form-presentation.component';
import { NewAssureContainerComponent } from './new-assure-container.component';

const piece = (type: ReadPiece['type'], values: ReadPiece['values']): ReadPiece => ({ type, values, storagePath: `tmp/${type}.pdf`, fileName: `${type}.pdf` });
const FORM = { type: 'particulier', lastName: 'Martin' } as never;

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

function fakeDevis() {
  return {
    availableProducts: signal<Product[]>([{ id: 'auto', name: 'Auto' } as Product, { id: 'mrh', name: 'Habitation' } as Product]),
    productId: signal<string | null>('auto'),
    dossierId: signal<string | null>(null),
    starting: signal(false),
    error: signal<string | null>(null),
    chooseProduct: vi.fn(),
    start: vi.fn(),
  };
}

/** Remplace l'import de pièces (testé à part) : le conteneur n'en attend que l'événement « pièce lue ». */
@Component({ selector: 'app-assure-document-import-container', template: '' })
class ImportStubComponent {
  readonly pieceRead = output<ReadPiece>();
  readonly busy = signal(false);
  readonly recognizing = signal(false);
  readonly pending = signal(false);
  readonly failed = signal(false);
  readonly importPending = vi.fn();
}

describe('NewAssureContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let devis: ReturnType<typeof fakeDevis>;
  let snackBar: { open: ReturnType<typeof vi.fn> };
  let navigate: ReturnType<typeof vi.spyOn>;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  async function setup() {
    store = fakeStore();
    devis = fakeDevis();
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
      remove: { imports: [AssureDocumentImportContainerComponent], providers: [NewDevisStore] },
      add: { imports: [ImportStubComponent], providers: [{ provide: NewDevisStore, useValue: devis }] },
    });
    const router = TestBed.inject(Router);
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(NewAssureContainerComponent);
    await fixture.whenStable();
    const form = fixture.debugElement.query(By.directive(AssureFormPresentationComponent)).componentInstance as AssureFormPresentationComponent;
    const importer = fixture.debugElement.query(By.directive(ImportStubComponent)).componentInstance as ImportStubComponent;
    const read = (...pieces: ReadPiece[]) => pieces.forEach(p => importer.pieceRead.emit(p));
    return { fixture, form, read, importer };
  }

  it('repart d’un état propre ; le formulaire est en création', async () => {
    const { form } = await setup();
    expect(store.resetStatus).toHaveBeenCalled();
    expect(form.mode()).toBe('create');
    expect(form.prefill()).toBeNull();
  });

  describe('produit du devis', () => {
    it('propose les produits, celui retenu coché ; le courtier peut en choisir un autre', async () => {
      await setup();
      await expect.element(page.getByRole('heading', { name: 'Nouveau devis' })).toBeVisible();
      await expect.element(page.getByRole('radio', { name: 'Auto' })).toBeChecked();

      await page.getByRole('radio', { name: 'Habitation' }).click();

      expect(devis.chooseProduct).toHaveBeenCalledWith('mrh');
    });

    it('sans produit, le devis n’est pas créé et le choix est demandé', async () => {
      const { fixture, form } = await setup();
      devis.productId.set(null);
      form.submitted.emit(FORM);
      await fixture.whenStable();

      expect(store.create).not.toHaveBeenCalled();
      await expect.element(page.getByRole('alert')).toHaveTextContent('Choisissez le produit du devis.');
    });

    it('aucun produit disponible : le courtier est prévenu', async () => {
      const { fixture } = await setup();
      devis.availableProducts.set([]);
      await fixture.whenStable();

      await expect.element(page.getByText(/Aucun produit n'est disponible/)).toBeVisible();
    });
  });

  it('créer, contrôler les doublons, annuler (retour à la liste)', async () => {
    const { form } = await setup();
    form.submitted.emit(FORM);
    form.candidateChanged.emit({ email: 'lea@b.fr' } as never);
    form.cancelled.emit();
    expect(store.create).toHaveBeenCalledWith(FORM);
    expect(store.checkDuplicates).toHaveBeenCalledWith({ candidate: { email: 'lea@b.fr' } });
    expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients');
  });

  describe('pièces déposées mais pas importées', () => {
    it('« Créer le devis » attend la reconnaissance, importe les pièces, puis crée le client', async () => {
      const { fixture, form, importer } = await setup();
      importer.recognizing.set(true);
      form.submitted.emit(FORM);
      await fixture.whenStable();
      expect(store.create).not.toHaveBeenCalled();
      expect(form.isPending()).toBe(true);
      await expect.element(page.getByRole('status')).toHaveTextContent('Lecture des pièces avant la création du devis…');

      importer.recognizing.set(false);
      importer.pending.set(true);
      await fixture.whenStable();
      expect(importer.importPending).toHaveBeenCalledOnce();
      expect(store.create).not.toHaveBeenCalled();

      importer.busy.set(true);
      await fixture.whenStable();
      importer.pending.set(false);
      importer.busy.set(false);
      await fixture.whenStable();
      expect(store.create).toHaveBeenCalledExactlyOnceWith(FORM);
      expect(importer.importPending).toHaveBeenCalledOnce();
    });

    it('une lecture en échec : rien n’est créé, le courtier est prévenu', async () => {
      const { fixture, form, importer } = await setup();
      importer.pending.set(true);
      form.submitted.emit(FORM);
      await fixture.whenStable();
      expect(importer.importPending).toHaveBeenCalledOnce();

      importer.busy.set(true);
      await fixture.whenStable();
      importer.busy.set(false);
      await fixture.whenStable();

      expect(store.create).not.toHaveBeenCalled();
      expect(form.isPending()).toBe(false);
      await expect.element(page.getByRole('alert')).toHaveTextContent("Une pièce n'a pas pu être lue (voir le message des pièces) : réessayez « Importer » ou retirez-la, puis créez le devis.");
    });

    it('un envoi en échec : rien n’est lu ni créé, le courtier est prévenu', async () => {
      const { fixture, form, importer } = await setup();
      importer.failed.set(true);
      importer.pending.set(true);
      form.submitted.emit(FORM);
      await fixture.whenStable();

      expect(importer.importPending).not.toHaveBeenCalled();
      expect(store.create).not.toHaveBeenCalled();
      await expect.element(page.getByRole('alert')).toHaveTextContent("Une pièce n'a pas pu être envoyée : retirez-la ou déposez-la à nouveau avant de créer le devis.");
    });
  });

  it('client créé sans pièce : son dossier est créé tout de suite', async () => {
    const { fixture } = await setup();
    store.createdId.set('a9');
    await fixture.whenStable();
    expect(store.attachPieces).not.toHaveBeenCalled();
    expect(devis.start).toHaveBeenCalledExactlyOnceWith('a9');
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

    it('client créé : les pièces sont rangées avec lui avant la création du dossier, qui les lira', async () => {
      const { fixture, read } = await setup();
      const permis = piece('permis', { lastName: 'Martin' });
      read(permis);
      await fixture.whenStable();

      store.createdId.set('a9');
      await fixture.whenStable();
      expect(store.attachPieces).toHaveBeenCalledWith({ assureId: 'a9', pieces: [permis] });
      expect(devis.start).not.toHaveBeenCalled();

      store.piecesAttachResult.set('ok');
      await fixture.whenStable();
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(devis.start).toHaveBeenCalledExactlyOnceWith('a9');
    });

    it('une pièce non rangée : prévenu, et le dossier est créé quand même', async () => {
      const { fixture, read } = await setup();
      read(piece('carte_grise', {}));
      await fixture.whenStable();
      store.createdId.set('a9');
      await fixture.whenStable();

      store.piecesAttachResult.set('partial');
      await fixture.whenStable();
      expect(snackBar.open).toHaveBeenCalledWith(
        "Le client est créé, mais une pièce n'a pas pu être rangée avec lui : elle ne sera pas lue pour le questionnaire.",
        undefined,
        { duration: 5000 },
      );
      expect(devis.start).toHaveBeenCalledWith('a9');
    });
  });

  it('dossier créé : son brouillon s’ouvre', async () => {
    const { fixture } = await setup();
    devis.dossierId.set('d1');
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/espace/dossiers', 'd1', 'brouillon']);
  });

  it('dossier refusé : prévenu, la fiche du client créé s’ouvre', async () => {
    const { fixture } = await setup();
    store.createdId.set('a9');
    await fixture.whenStable();
    devis.error.set('Produit introuvable ou inactif.');
    await fixture.whenStable();

    expect(snackBar.open).toHaveBeenCalledWith(
      "Le client est créé, mais le dossier du devis n'a pas pu être ouvert : Produit introuvable ou inactif.",
      undefined,
      { duration: 6000 },
    );
    expect(navigate).toHaveBeenCalledWith(['/espace/clients', 'a9']);
  });

  it('pendant l’ouverture du dossier, le formulaire reste bloqué et l’attente est annoncée', async () => {
    const { fixture, form } = await setup();
    devis.starting.set(true);
    await fixture.whenStable();

    expect(form.isPending()).toBe(true);
    await expect.element(page.getByRole('status')).toHaveTextContent('Ouverture du questionnaire…');
  });

  it('client créé : plus rien à protéger à la sortie', async () => {
    const { fixture } = await setup();
    store.createdId.set('a9');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });
});
