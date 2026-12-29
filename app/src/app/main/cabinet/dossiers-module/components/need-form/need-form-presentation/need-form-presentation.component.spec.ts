import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { DossierStatus, Guarantee, NeedAnalysis, NeedInput, NeedSuggestion } from '@shared';
import { page, userEvent } from 'vitest/browser';
import { NeedFormPresentationComponent } from './need-form-presentation.component';

const GUARANTEES: Guarantee[] = [
  { code: 'RC', label: 'Responsabilité civile', type: 'included' },
  { code: 'VOL', label: 'Vol', type: 'deductible' },
  { code: 'ASS', label: 'Assistance', type: 'included' },
];

const SUGGESTION: NeedSuggestion = {
  coverageLevel: 'tous_risques',
  mandatoryGuarantees: ['RC', 'VOL'],
  niceToHave: ['ASS'],
  reasons: ['Véhicule récent (2 ans) : une couverture tous risques protège sa valeur.'],
};

const savedNeed = (overrides: Partial<NeedAnalysis> = {}): NeedAnalysis => ({
  coverageLevel: 'tiers_plus',
  budgetMax: 600,
  maxDeductible: null,
  mandatoryGuarantees: ['RC'],
  niceToHave: [],
  notes: null,
  validatedAt: null,
  ...overrides,
});

/** Le formulaire du besoin, tel que le courtier le remplit. */
class NeedFormTester {
  readonly fixture = TestBed.createComponent(NeedFormPresentationComponent);
  readonly root = page.elementLocator(this.fixture.nativeElement);

  readonly budget = this.root.getByRole('spinbutton', { name: 'Budget maximum (€ par an)' });
  readonly deductible = this.root.getByRole('spinbutton', { name: 'Franchise maximum (€)' });
  readonly notes = this.root.getByRole('textbox', { name: 'Notes' });
  readonly save = this.root.getByRole('button', { name: 'Enregistrer les modifications' });
  readonly validate = this.root.getByRole('button', { name: 'Valider la couverture' });
  readonly applySuggestion = this.root.getByRole('button', { name: 'Appliquer les suggestions' });

  readonly savedNeeds: NeedInput[] = [];
  validations = 0;

  constructor() {
    const component = this.fixture.componentInstance;
    component.saved.subscribe(need => this.savedNeeds.push(need));
    component.validated.subscribe(() => (this.validations += 1));
    this.fixture.componentRef.setInput('guarantees', GUARANTEES);
    this.fixture.componentRef.setInput('status', 'besoin_valide');
  }

  setInputs(inputs: {
    need?: NeedAnalysis | null;
    suggestion?: NeedSuggestion | null;
    status?: DossierStatus;
    readonly?: boolean;
  }): void {
    for (const [name, value] of Object.entries(inputs)) {
      this.fixture.componentRef.setInput(name, value);
    }
  }
}

describe('NeedFormPresentationComponent', () => {
  let tester: NeedFormTester;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
    tester = new NeedFormTester();
  });

  it("doit enregistrer le besoin saisi : montants numériques (0 compris), notes nettoyées, champs vides à null", async () => {
    // quand
    await tester.budget.fill('650');
    await tester.deductible.fill('0');
    await tester.notes.fill('  Client sensible au prix  ');
    await tester.save.click();

    // alors
    expect(tester.savedNeeds).toEqual([
      {
        coverageLevel: null,
        budgetMax: 650,
        maxDeductible: 0,
        mandatoryGuarantees: [],
        niceToHave: [],
        notes: 'Client sensible au prix',
      },
    ]);
  });

  it("doit ne proposer d'enregistrer qu'après une modification", async () => {
    // étant donné
    tester.setInputs({ need: savedNeed() });

    // alors
    await expect.element(tester.save).toBeDisabled();

    // quand
    await tester.budget.fill('700');

    // alors
    await expect.element(tester.save).toBeEnabled();
  });

  it('doit afficher le besoin enregistré', async () => {
    // étant donné
    tester.setInputs({ need: savedNeed({ budgetMax: 600, notes: 'RAS' }) });

    // alors
    await expect.element(tester.budget).toHaveValue(600);
    await expect.element(tester.notes).toHaveValue('RAS');
    await expect.element(tester.root.getByText(/Enregistrée : il reste à la valider/)).toBeVisible();
  });

  it('doit refuser un montant négatif', async () => {
    // quand
    await tester.budget.fill('-5');
    await tester.save.click();

    // alors
    await expect.element(tester.root.getByText('Montant positif attendu').first()).toBeVisible();
    expect(tester.savedNeeds).toEqual([]);
  });

  describe('étant donné une suggestion de couverture', () => {
    it('doit afficher pourquoi elle est proposée, et l’appliquer au formulaire sans l’enregistrer quand le courtier la choisit', async () => {
      // étant donné
      tester.setInputs({ suggestion: SUGGESTION });

      // alors
      await expect.element(tester.root.getByText(/Véhicule récent \(2 ans\)/)).toBeVisible();

      // quand
      await tester.applySuggestion.click();

      // alors
      // Pas enregistré tant que le courtier ne le décide pas, et modifiable avant.
      expect(tester.savedNeeds).toEqual([]);

      // quand
      await tester.budget.fill('800');
      await tester.save.click();

      // alors
      expect(tester.savedNeeds[0]).toMatchObject({
        coverageLevel: 'tous_risques',
        budgetMax: 800,
        mandatoryGuarantees: ['RC', 'VOL'],
        niceToHave: ['ASS'],
      });
    });

    it('doit ne suggérer ni budget ni franchise', async () => {
      // étant donné
      tester.setInputs({ suggestion: SUGGESTION });

      // quand
      await tester.applySuggestion.click();

      // alors
      await expect.element(tester.budget).toHaveValue(null);
      await expect.element(tester.deductible).toHaveValue(null);
    });

    it('doit ne rien afficher en consultation seule', async () => {
      // étant donné
      tester.setInputs({ suggestion: SUGGESTION, readonly: true });

      // alors
      await expect.element(tester.applySuggestion).not.toBeInTheDocument();
    });
  });

  it("doit ne rien afficher quand il n'y a pas de suggestion", async () => {
    // alors
    await expect.element(tester.applySuggestion).not.toBeInTheDocument();
  });

  it('doit retirer des garanties souhaitées une garantie devenue indispensable', async () => {
    // étant donné
    tester.setInputs({ need: savedNeed({ mandatoryGuarantees: [], niceToHave: ['VOL'] }) });

    // quand
    await tester.root.getByRole('combobox', { name: 'Garanties indispensables' }).click();
    await page.getByRole('option', { name: 'Vol' }).click();
    await userEvent.keyboard('{Escape}');
    await tester.save.click();

    // alors
    const saved = tester.savedNeeds[0];
    expect(saved.mandatoryGuarantees).toContain('VOL');
    expect(saved.niceToHave).not.toContain('VOL');
  });

  describe('étant donné un dossier « Complet », dont le besoin est à valider', () => {
    beforeEach(() => tester.setInputs({ status: 'complet' }));

    it("doit proposer un seul bouton : Valider", async () => {
      // étant donné
      tester.setInputs({ need: savedNeed() });

      // alors
      await expect.element(tester.validate).toBeVisible();
      await expect.element(tester.save).not.toBeInTheDocument();
    });

    it("doit ne pas permettre de valider sans besoin saisi, et doit demander un niveau de couverture", async () => {
      // alors
      await expect.element(tester.validate).toBeDisabled();
      await expect.element(tester.root.getByText('Choisissez un niveau de couverture pour pouvoir valider.')).toBeVisible();
    });

    it('doit ne pas permettre de valider un besoin sans niveau de couverture', async () => {
      // étant donné
      tester.setInputs({ need: savedNeed({ coverageLevel: null }) });

      // alors
      await expect.element(tester.validate).toBeDisabled();
    });

    it('doit valider directement un besoin déjà enregistré quand le courtier clique « Valider »', async () => {
      // étant donné
      tester.setInputs({ need: savedNeed() });

      // quand
      await tester.validate.click();

      // alors
      expect(tester.savedNeeds).toEqual([]);
      expect(tester.validations).toBe(1);
    });

    it('doit enregistrer la saisie en cours puis valider, en un clic', async () => {
      // étant donné
      tester.setInputs({ need: savedNeed() });
      await tester.budget.fill('900');

      // quand
      await tester.validate.click();

      // alors
      expect(tester.savedNeeds).toHaveLength(1);
      expect(tester.savedNeeds[0].budgetMax).toBe(900);
      expect(tester.validations).toBe(1);
    });

    it('doit afficher la date de validation et prévenir que modifier le besoin annule la validation quand il est validé', async () => {
      // étant donné
      tester.setInputs({
        need: savedNeed({ validatedAt: { toMillis: () => new Date('2026-10-09T10:00:00').getTime() } }),
        status: 'besoin_valide',
      });

      // alors
      await expect.element(tester.root.getByText(/Validée le/)).toBeVisible();
      await expect.element(tester.root.getByText(/annule sa validation/)).toBeVisible();
      await expect.element(tester.validate).not.toBeInTheDocument();
    });
  });

  it("doit être consultable seulement au-delà de l'analyse du besoin", async () => {
    // étant donné
    tester.setInputs({ need: savedNeed(), readonly: true, status: 'tarification' });

    // alors
    await expect.element(tester.root.getByText(/consultable seulement/)).toBeVisible();
    await expect.element(tester.budget).toBeDisabled();
    await expect.element(tester.save).not.toBeInTheDocument();
  });
});
