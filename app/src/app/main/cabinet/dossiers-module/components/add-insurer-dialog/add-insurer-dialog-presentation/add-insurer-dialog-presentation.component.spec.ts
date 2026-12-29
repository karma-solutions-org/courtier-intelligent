import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { CanonicalData, Insurer, OcrField, QuestionnaireSection, schemaWithComplements } from '@shared';
import { page } from 'vitest/browser';
import { AddInsurerDialogData, AddInsurerDialogPresentationComponent } from './add-insurer-dialog-presentation.component';

/** Produit en deux niveaux : un socle, puis des compléments demandés par tel ou tel assureur. */
const PRODUCT_SCHEMA: QuestionnaireSection[] = [
  {
    title: 'Conducteur',
    questions: [
      { canonicalPath: 'driver.lastName', label: 'Nom', type: 'text', required: true, core: true },
      { canonicalPath: 'driver.firstName', label: 'Prénom', type: 'text', required: true },
    ],
  },
  {
    title: 'Véhicule',
    questions: [
      { canonicalPath: 'vehicle.registration', label: 'Immatriculation', type: 'text', required: true },
      { canonicalPath: 'vehicle.version', label: 'Version', type: 'text', required: true },
      { canonicalPath: 'vehicle.brand', label: 'Marque', type: 'text', required: true },
    ],
  },
];

const insurer = (id: string, name: string, questions: string[]): Insurer => ({
  id,
  name,
  extranetUrl: `https://${id}.example`,
  extranetDomains: [],
  productsSupported: ['auto'],
  questions: { auto: questions },
});

const CURRENT = insurer('alpha', 'Alpha', ['vehicle.registration']);
/** Demande la version (sans réponse) et le prénom. */
const BETA = insurer('beta', 'Beta', ['vehicle.version', 'driver.firstName']);
/** Demande la marque, déjà renseignée dans le dossier. */
const GAMMA = insurer('gamma', 'Gamma', ['vehicle.brand']);

const ANSWERS: CanonicalData = {
  'driver.lastName': 'Martin',
  'driver.firstName': 'Léa',
  'vehicle.registration': 'AB-123-CD',
  'vehicle.brand': 'Peugeot',
};

describe('AddInsurerDialogPresentationComponent', () => {
  let close: ReturnType<typeof vi.fn>;
  const documentFields = signal<OcrField[]>([]);
  const reread = signal<'idle' | 'reading' | 'failed'>('idle');
  let rereadCount = 0;

  beforeEach(() => {
    documentFields.set([]);
    reread.set('idle');
    rereadCount = 0;
  });

  function open() {
    close = vi.fn();
    const data: AddInsurerDialogData = {
      candidates: [BETA, GAMMA],
      currentInsurerIds: ['alpha'],
      currentInsurers: [CURRENT],
      // Questionnaire figé à la validation de la couverture, avec le seul assureur Alpha.
      frozenSchema: schemaWithComplements(PRODUCT_SCHEMA, [CURRENT], 'auto', {}),
      productSchema: PRODUCT_SCHEMA,
      productId: 'auto',
      learned: {},
      answers: ANSWERS,
      client: null,
      documentFields,
      readableCount: signal(1),
      reread,
      requestReread: () => rereadCount++,
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(AddInsurerDialogPresentationComponent);
    return page.elementLocator(fixture.nativeElement);
  }

  it('doit proposer les assureurs pas encore choisis, et n’activer « Suivant » que quand un assureur est coché', async () => {
    // étant donné
    const root = open();

    // alors
    await expect.element(root.getByRole('checkbox', { name: 'Beta' })).toBeVisible();
    await expect.element(root.getByRole('checkbox', { name: 'Gamma' })).toBeVisible();
    await expect.element(root.getByRole('checkbox', { name: 'Alpha' })).not.toBeInTheDocument();
    await expect.element(root.getByRole('button', { name: 'Suivant' })).toBeDisabled();

    // quand
    await root.getByRole('checkbox', { name: 'Beta' }).click();

    // alors
    await expect.element(root.getByRole('button', { name: 'Suivant' })).toBeEnabled();
  });

  it('doit poser seulement les questions obligatoires ajoutées et sans réponse, puis renvoyer assureurs et réponses quand elles sont remplies', async () => {
    // étant donné
    const root = open();

    // quand
    await root.getByRole('checkbox', { name: 'Beta' }).click();
    await root.getByRole('button', { name: 'Suivant' }).click();

    // alors
    // Le prénom est déjà renseigné : seule la version est demandée.
    await expect.element(root.getByRole('textbox', { name: 'Version *' })).toBeVisible();
    await expect.element(root.getByRole('textbox', { name: 'Prénom *' })).not.toBeInTheDocument();

    // quand
    // Sans réponse : rien n'est renvoyé, le champ est signalé.
    await root.getByRole('button', { name: 'Ajouter' }).click();

    // alors
    expect(close).not.toHaveBeenCalled();
    await expect.element(root.getByText('Ce champ est obligatoire')).toBeVisible();

    // quand
    await root.getByRole('textbox', { name: 'Version *' }).fill('1.2 PureTech');
    await root.getByRole('button', { name: 'Ajouter' }).click();

    // alors
    expect(close).toHaveBeenCalledWith({
      insurerIds: ['alpha', 'beta'],
      patch: { 'vehicle.version': '1.2 PureTech' },
    });
  });

  describe('étant donné une version lue dans les documents du dossier', () => {
    const read = (confidence: number) => documentFields.set([{ canonicalPath: 'vehicle.version', value: '1.2 PureTech', confidence }]);

    async function askBeta() {
      const root = open();
      await root.getByRole('checkbox', { name: 'Beta' }).click();
      await root.getByRole('button', { name: 'Suivant' }).click();
      return root;
    }

    it('doit la remplir, dire d’où elle vient et permettre l’ajout sans ressaisie quand la lecture est sûre', async () => {
      // étant donné
      read(0.95);
      const root = await askBeta();
      await expect.element(root.getByRole('textbox', { name: 'Version *' })).toHaveValue('1.2 PureTech');
      await expect.element(root.getByText('Lu dans vos documents.')).toBeVisible();

      // quand
      await root.getByRole('button', { name: 'Ajouter' }).click();

      // alors
      expect(close).toHaveBeenCalledWith({ insurerIds: ['alpha', 'beta'], patch: { 'vehicle.version': '1.2 PureTech' } });
    });

    it('doit attendre la confirmation du courtier quand la lecture est incertaine', async () => {
      // étant donné
      read(0.6);
      const root = await askBeta();

      // quand
      await root.getByRole('button', { name: 'Ajouter' }).click();
      // alors
      expect(close).not.toHaveBeenCalled();

      // quand
      await root.getByRole('button', { name: "C'est correct : Version" }).click();
      await root.getByRole('button', { name: 'Ajouter' }).click();
      // alors
      expect(close).toHaveBeenCalledWith({ insurerIds: ['alpha', 'beta'], patch: { 'vehicle.version': '1.2 PureTech' } });
    });

    it('doit proposer de relire les documents tant qu’une réponse manque, puis la remplir', async () => {
      // étant donné
      const root = await askBeta();

      // quand
      await root.getByRole('button', { name: 'Relire les documents' }).click();
      // alors
      expect(rereadCount).toBe(1);

      // quand
      reread.set('reading');
      // alors
      await expect.element(root.getByText('Lecture des documents…')).toBeVisible();

      // quand
      reread.set('idle');
      read(0.95);
      // alors
      await expect.element(root.getByRole('textbox', { name: 'Version *' })).toHaveValue('1.2 PureTech');
      await expect.element(root.getByRole('button', { name: 'Relire les documents' })).not.toBeInTheDocument();
    });
  });

  it("doit afficher « Aucune question supplémentaire. » et ajouter sans réponse quand il n'y a aucune question à poser", async () => {
    // étant donné
    const root = open();

    // quand
    await root.getByRole('checkbox', { name: 'Gamma' }).click();
    await root.getByRole('button', { name: 'Suivant' }).click();

    // alors
    await expect.element(root.getByText('Aucune question supplémentaire.')).toBeVisible();

    // quand
    await root.getByRole('button', { name: 'Ajouter' }).click();

    // alors
    expect(close).toHaveBeenCalledWith({ insurerIds: ['alpha', 'gamma'], patch: {} });
  });

  it('doit réunir les questions de plusieurs assureurs, dans l’ordre de la liste proposée, quand on en coche plusieurs', async () => {
    // étant donné
    const root = open();

    // quand
    await root.getByRole('checkbox', { name: 'Gamma' }).click();
    await root.getByRole('checkbox', { name: 'Beta' }).click();
    await root.getByRole('button', { name: 'Suivant' }).click();
    await root.getByRole('textbox', { name: 'Version *' }).fill('GT Line');
    await root.getByRole('button', { name: 'Ajouter' }).click();

    // alors
    expect(close).toHaveBeenCalledWith({
      insurerIds: ['alpha', 'beta', 'gamma'],
      patch: { 'vehicle.version': 'GT Line' },
    });
  });
});
