import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { Dossier, Insurer, QuestionnaireSection } from '@shared';
import { of } from 'rxjs';
import { page } from 'vitest/browser';
import { AuthStore } from '../../../../../commons/authentication-module/store/auth.store';
import { ExtensionStore } from '../../../../../commons/extension-module/store/extension.store';
import { AddInsurersInput, DossierStore } from '../../../store/dossier.store';
import { PricingStore } from '../../../store/pricing.store';
import { ManualOfferDialogPresentationComponent } from '../../manual-offer-dialog/manual-offer-dialog-presentation/manual-offer-dialog-presentation.component';
import { AddInsurerDialogPresentationComponent } from '../../add-insurer-dialog/add-insurer-dialog-presentation/add-insurer-dialog-presentation.component';
import { PricingTabContainerComponent } from './pricing-tab-container.component';

const insurer = (id: string, name: string): Insurer => ({
  id,
  name,
  extranetUrl: `https://${id}.example`,
  extranetDomains: [],
  productsSupported: ['auto'],
});

const ALPHA = insurer('alpha', 'Alpha');
const BETA = insurer('beta', 'Beta');
const FROZEN: QuestionnaireSection[] = [
  { title: 'Conducteur', questions: [{ canonicalPath: 'driver.lastName', label: 'Nom', type: 'text', required: true }] },
];

/** Faux DossierStore : seulement ce que l'onglet lit et appelle. */
function fakeDossierStore(status: Dossier['status'], addable: Insurer[]) {
  return {
    dossier: signal({ id: 'd1', productId: 'auto', status, insurerIds: ['alpha'], data: {} } as unknown as Dossier),
    product: signal({ id: 'auto', questionnaireSchema: FROZEN, insurerQuestions: { beta: ['driver.lastName'] } }),
    schema: signal(FROZEN),
    frozenSchema: signal(FROZEN),
    answers: signal({ 'driver.lastName': 'Martin' }),
    insurers: signal([ALPHA, BETA]),
    productWithoutInsurer: signal(null),
    chosenInsurerIds: signal(['alpha']),
    addableInsurers: signal(addable),
    addingInsurers: signal(false),
    guarantees: signal([]),
    addInsurers: vi.fn(),
    assure: signal(null),
    documentFields: signal([]),
    readableDocuments: signal([{ id: 'doc-1', fields: [] }]),
    documentsReread: signal('idle'),
    loadReadableDocuments: vi.fn(),
    rereadDocuments: vi.fn(),
  };
}

function fakePricingStore() {
  return {
    canPrice: signal(true),
    error: signal<string | null>(null),
    loaded: signal(true),
    cards: signal([]),
    busy: signal<string[]>([]),
    launchable: signal([]),
    manualInsurers: signal([BETA]),
    saveManualOffer: vi.fn(),
    launchingAll: signal(false),
    summary: signal(null),
    launchAll: vi.fn(),
    successMessage: signal<string | null>(null),
    clearSuccess: vi.fn(),
  };
}

describe('PricingTabContainerComponent', () => {
  let dossierStore: ReturnType<typeof fakeDossierStore>;
  let pricingStore: ReturnType<typeof fakePricingStore>;
  let dialog: { open: ReturnType<typeof vi.fn> };

  function open(status: Dossier['status'], addable: Insurer[], result?: unknown) {
    pricingStore = fakePricingStore();
    dossierStore = fakeDossierStore(status, addable);
    dialog = { open: vi.fn(() => ({ afterClosed: () => of(result) })) };
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: DossierStore, useValue: dossierStore },
        { provide: AuthStore, useValue: { role: signal('courtier') } },
        { provide: ExtensionStore, useValue: { status: signal('connected') } },
        { provide: MatDialog, useValue: dialog },
      ],
    });
    TestBed.overrideComponent(PricingTabContainerComponent, {
      set: { providers: [{ provide: PricingStore, useValue: pricingStore }] },
    });
    const fixture = TestBed.createComponent(PricingTabContainerComponent);
    return page.elementLocator(fixture.nativeElement);
  }

  it('doit proposer « Ajouter un assureur » en tarification, quand un assureur proposé reste à choisir', async () => {
    // étant donné
    const root = open('tarification', [BETA]);

    // alors
    await expect.element(root.getByRole('button', { name: /Ajouter un assureur/ })).toBeVisible();
  });

  it('doit ne pas proposer le bouton hors tarification', async () => {
    // étant donné
    const root = open('decision', [BETA]);

    // alors
    await expect.element(root.getByRole('button', { name: /Ajouter un assureur/ })).not.toBeInTheDocument();
  });

  it('doit ne pas proposer le bouton quand tous les assureurs proposés sont déjà choisis', async () => {
    // étant donné
    const root = open('tarification', []);

    // alors
    await expect.element(root.getByRole('button', { name: /Ajouter un assureur/ })).not.toBeInTheDocument();
  });

  it('doit ouvrir la boîte de dialogue avec les assureurs à ajouter et le questionnaire figé, puis enregistrer le résultat, quand le courtier ajoute un assureur', async () => {
    // étant donné
    const result: AddInsurersInput = { insurerIds: ['alpha', 'beta'], patch: { 'vehicle.version': 'GT' } };
    const root = open('tarification', [BETA], result);

    // quand
    await root.getByRole('button', { name: /Ajouter un assureur/ }).click();

    // alors
    expect(dialog.open).toHaveBeenCalledWith(
      AddInsurerDialogPresentationComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          candidates: [BETA],
          currentInsurerIds: ['alpha'],
          currentInsurers: [ALPHA],
          frozenSchema: FROZEN,
          productId: 'auto',
          learned: { beta: ['driver.lastName'] },
          answers: { 'driver.lastName': 'Martin' },
        }),
      }),
    );
    await vi.waitFor(() => expect(dossierStore.addInsurers).toHaveBeenCalledWith(result));
  });

  it("doit enregistrer le devis saisi à la main d'un assureur sans carte quand le courtier le choisit", async () => {
    // étant donné
    const submission = { offer: { premiumAnnual: 500 }, file: null };
    const root = open('tarification', [], submission);

    // quand
    await root.getByRole('button', { name: /Saisir le devis d'un autre assureur/ }).click();
    await page.getByRole('menuitem', { name: 'Beta' }).click();

    // alors
    expect(dialog.open).toHaveBeenCalledWith(
      ManualOfferDialogPresentationComponent,
      expect.objectContaining({ data: { insurerName: 'Beta', guarantees: [], offer: null } }),
    );
    await vi.waitFor(() => expect(pricingStore.saveManualOffer).toHaveBeenCalledWith('beta', submission));
  });

  it('doit charger les valeurs lues à l’ouverture, et relire les documents quand la boîte de dialogue le demande', async () => {
    // étant donné
    const root = open('tarification', [BETA]);
    await root.getByRole('button', { name: /Ajouter un assureur/ }).click();
    expect(dossierStore.loadReadableDocuments).toHaveBeenCalledOnce();

    // quand
    dialog.open.mock.calls[0][1].data.requestReread();

    // alors
    expect(dossierStore.rereadDocuments).toHaveBeenCalledOnce();
  });

  it("doit ne rien enregistrer quand la boîte de dialogue est fermée sans résultat", async () => {
    // étant donné
    const root = open('tarification', [BETA], undefined);

    // quand
    await root.getByRole('button', { name: /Ajouter un assureur/ }).click();

    // alors
    expect(dialog.open).toHaveBeenCalled();
    await Promise.resolve();
    expect(dossierStore.addInsurers).not.toHaveBeenCalled();
  });
});
