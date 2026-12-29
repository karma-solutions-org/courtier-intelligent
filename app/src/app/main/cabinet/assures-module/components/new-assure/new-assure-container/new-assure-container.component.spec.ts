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

  it('doit repartir d’un état propre, le formulaire en création', async () => {
    // quand
    const { form } = await setup();

    // alors
    expect(store.resetStatus).toHaveBeenCalled();
    expect(form.mode()).toBe('create');
    expect(form.prefill()).toBeNull();
  });

  describe('produit du devis', () => {
    it('doit proposer les produits, celui retenu coché, et laisser le courtier en choisir un autre', async () => {
      // étant donné
      await setup();

      // alors
      await expect.element(page.getByRole('heading', { name: 'Nouveau devis' })).toBeVisible();
      await expect.element(page.getByRole('radio', { name: 'Auto' })).toBeChecked();

      // quand
      await page.getByRole('radio', { name: 'Habitation' }).click();

      // alors
      expect(devis.chooseProduct).toHaveBeenCalledWith('mrh');
    });

    it('doit ne pas créer le devis et doit demander le choix quand aucun produit n’est retenu', async () => {
      // étant donné
      const { fixture, form } = await setup();
      devis.productId.set(null);

      // quand
      form.submitted.emit(FORM);
      await fixture.whenStable();

      // alors
      expect(store.create).not.toHaveBeenCalled();
      await expect.element(page.getByRole('alert')).toHaveTextContent('Choisissez le produit du devis.');
    });

    it('doit prévenir le courtier quand aucun produit n’est disponible', async () => {
      // étant donné
      const { fixture } = await setup();

      // quand
      devis.availableProducts.set([]);
      await fixture.whenStable();

      // alors
      await expect.element(page.getByText(/Aucun produit n'est disponible/)).toBeVisible();
    });
  });

  it('doit créer, contrôler les doublons et revenir à la liste quand le courtier annule', async () => {
    // étant donné
    const { form } = await setup();

    // quand
    form.submitted.emit(FORM);
    form.candidateChanged.emit({ email: 'lea@b.fr' } as never);
    form.cancelled.emit();

    // alors
    expect(store.create).toHaveBeenCalledWith(FORM);
    expect(store.checkDuplicates).toHaveBeenCalledWith({ candidate: { email: 'lea@b.fr' } });
    expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients');
  });

  describe('étant donné des pièces déposées mais pas importées', () => {
    it('doit attendre la reconnaissance, importer les pièces, puis créer le client quand le courtier clique « Créer le devis »', async () => {
      // étant donné
      const { fixture, form, importer } = await setup();
      importer.recognizing.set(true);

      // quand
      form.submitted.emit(FORM);
      await fixture.whenStable();

      // alors
      expect(store.create).not.toHaveBeenCalled();
      expect(form.isPending()).toBe(true);
      await expect.element(page.getByRole('status')).toHaveTextContent('Lecture des pièces avant la création du devis…');

      // quand
      importer.recognizing.set(false);
      importer.pending.set(true);
      await fixture.whenStable();

      // alors
      expect(importer.importPending).toHaveBeenCalledOnce();
      expect(store.create).not.toHaveBeenCalled();

      // quand
      importer.busy.set(true);
      await fixture.whenStable();
      importer.pending.set(false);
      importer.busy.set(false);
      await fixture.whenStable();

      // alors
      expect(store.create).toHaveBeenCalledExactlyOnceWith(FORM);
      expect(importer.importPending).toHaveBeenCalledOnce();
    });

    it('doit ne rien créer et doit prévenir le courtier quand une lecture échoue', async () => {
      // étant donné
      const { fixture, form, importer } = await setup();
      importer.pending.set(true);

      // quand
      form.submitted.emit(FORM);
      await fixture.whenStable();

      // alors
      expect(importer.importPending).toHaveBeenCalledOnce();

      // quand
      importer.busy.set(true);
      await fixture.whenStable();
      importer.busy.set(false);
      await fixture.whenStable();

      // alors
      expect(store.create).not.toHaveBeenCalled();
      expect(form.isPending()).toBe(false);
      await expect.element(page.getByRole('alert')).toHaveTextContent("Une pièce n'a pas pu être lue (voir le message des pièces) : réessayez « Importer » ou retirez-la, puis créez le devis.");
    });

    it('doit ne rien lire ni créer et doit prévenir le courtier quand un envoi a échoué', async () => {
      // étant donné
      const { fixture, form, importer } = await setup();
      importer.failed.set(true);
      importer.pending.set(true);

      // quand
      form.submitted.emit(FORM);
      await fixture.whenStable();

      // alors
      expect(importer.importPending).not.toHaveBeenCalled();
      expect(store.create).not.toHaveBeenCalled();
      await expect.element(page.getByRole('alert')).toHaveTextContent("Une pièce n'a pas pu être envoyée : retirez-la ou déposez-la à nouveau avant de créer le devis.");
    });
  });

  it('doit créer le dossier tout de suite quand le client est créé sans pièce', async () => {
    // étant donné
    const { fixture } = await setup();

    // quand
    store.createdId.set('a9');
    await fixture.whenStable();

    // alors
    expect(store.attachPieces).not.toHaveBeenCalled();
    expect(devis.start).toHaveBeenCalledExactlyOnceWith('a9');
  });

  describe('pièces lues', () => {
    it('doit pré-remplir le formulaire : la première lecture d’un champ l’emporte, un Kbis rend le client professionnel', async () => {
      // étant donné
      const { fixture, form, read } = await setup();

      // quand
      read(
        piece('cin', { lastName: 'Martin', firstName: 'Léa' }),
        piece('kbis', { lastName: 'Autre', companyName: 'ACME SAS', siret: '12345678901234' }),
      );
      await fixture.whenStable();

      // alors
      expect(form.prefill()).toEqual({ lastName: 'Martin', firstName: 'Léa', companyName: 'ACME SAS', siret: '12345678901234', type: 'pro' });
    });

    it('doit ranger les pièces avec le client créé avant la création du dossier, qui les lira', async () => {
      // étant donné
      const { fixture, read } = await setup();
      const permis = piece('permis', { lastName: 'Martin' });
      read(permis);
      await fixture.whenStable();

      // quand
      store.createdId.set('a9');
      await fixture.whenStable();

      // alors
      expect(store.attachPieces).toHaveBeenCalledWith({ assureId: 'a9', pieces: [permis] });
      expect(devis.start).not.toHaveBeenCalled();

      // quand
      store.piecesAttachResult.set('ok');
      await fixture.whenStable();

      // alors
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(devis.start).toHaveBeenCalledExactlyOnceWith('a9');
    });

    it('doit prévenir le courtier et créer le dossier quand même quand une pièce n’est pas rangée', async () => {
      // étant donné
      const { fixture, read } = await setup();
      read(piece('carte_grise', {}));
      await fixture.whenStable();
      store.createdId.set('a9');
      await fixture.whenStable();

      // quand
      store.piecesAttachResult.set('partial');
      await fixture.whenStable();

      // alors
      expect(snackBar.open).toHaveBeenCalledWith(
        "Le client est créé, mais une pièce n'a pas pu être rangée avec lui : elle ne sera pas lue pour le questionnaire.",
        undefined,
        { duration: 5000 },
      );
      expect(devis.start).toHaveBeenCalledWith('a9');
    });
  });

  it('doit ouvrir le brouillon du dossier quand il est créé', async () => {
    // étant donné
    const { fixture } = await setup();

    // quand
    devis.dossierId.set('d1');
    await fixture.whenStable();

    // alors
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/espace/dossiers', 'd1', 'brouillon']);
  });

  it('doit prévenir le courtier et ouvrir la fiche du client créé quand le dossier est refusé', async () => {
    // étant donné
    const { fixture } = await setup();
    store.createdId.set('a9');
    await fixture.whenStable();

    // quand
    devis.error.set('Produit introuvable ou inactif.');
    await fixture.whenStable();

    // alors
    expect(snackBar.open).toHaveBeenCalledWith(
      "Le client est créé, mais le dossier du devis n'a pas pu être ouvert : Produit introuvable ou inactif.",
      undefined,
      { duration: 6000 },
    );
    expect(navigate).toHaveBeenCalledWith(['/espace/clients', 'a9']);
  });

  it('doit garder le formulaire bloqué et annoncer l’attente pendant l’ouverture du dossier', async () => {
    // étant donné
    const { fixture, form } = await setup();

    // quand
    devis.starting.set(true);
    await fixture.whenStable();

    // alors
    expect(form.isPending()).toBe(true);
    await expect.element(page.getByRole('status')).toHaveTextContent('Ouverture du questionnaire…');
  });

  it('doit ne plus rien protéger à la sortie quand le client est créé', async () => {
    // étant donné
    const { fixture } = await setup();

    // quand
    store.createdId.set('a9');

    // alors
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });
});
