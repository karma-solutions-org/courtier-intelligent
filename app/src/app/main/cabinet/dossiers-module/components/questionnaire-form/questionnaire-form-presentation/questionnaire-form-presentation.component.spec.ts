import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { CanonicalData, CanonicalPath, QuestionnaireSection } from '@shared';
import { page } from 'vitest/browser';
import { AnswerChange, QuestionnaireFormPresentationComponent } from './questionnaire-form-presentation.component';

/** Un petit questionnaire qui couvre chaque type de question, une condition et un champ avec niveau de connaissance. */
const SCHEMA: QuestionnaireSection[] = [
  {
    title: 'Véhicule',
    questions: [
      { canonicalPath: 'vehicle.registration', label: 'Immatriculation', type: 'text', required: true },
      { canonicalPath: 'vehicle.fiscalPower', label: 'Puissance fiscale', type: 'number', required: true },
      { canonicalPath: 'vehicle.firstRegistrationDate', label: 'Mise en circulation', type: 'date', required: false },
      {
        canonicalPath: 'vehicle.usage',
        label: 'Usage',
        type: 'choice',
        required: true,
        choices: [
          { value: 'prive', label: 'Privé' },
          { value: 'professionnel', label: 'Professionnel' },
        ],
      },
    ],
  },
  {
    title: 'Historique',
    questions: [
      { canonicalPath: 'insuranceHistory.currentlyInsured', label: 'Actuellement assuré', type: 'boolean', required: true },
      {
        canonicalPath: 'insuranceHistory.previousInsurer',
        label: 'Assureur actuel',
        type: 'text',
        required: true,
        visibleIf: { path: 'insuranceHistory.currentlyInsured', equals: true },
      },
      { canonicalPath: 'insuranceHistory.claimsCount', label: 'Sinistres', type: 'number', required: true, withKnowledge: true },
    ],
  },
];

/** Le formulaire généré, tel que le courtier le remplit. */
class QuestionnaireTester {
  readonly fixture = TestBed.createComponent(QuestionnaireFormPresentationComponent);
  readonly root = page.elementLocator(this.fixture.nativeElement);
  readonly changes: AnswerChange[] = [];

  constructor() {
    this.fixture.componentInstance.answerChanged.subscribe(change => this.changes.push(change));
    this.setInputs({ sections: SCHEMA });
  }

  setInputs(inputs: {
    sections?: QuestionnaireSection[];
    data?: CanonicalData;
    readonly?: boolean;
    showMissing?: boolean;
    toVerify?: CanonicalPath[];
    reusedFrom?: string | null;
  }): void {
    for (const [name, value] of Object.entries(inputs)) {
      this.fixture.componentRef.setInput(name, value);
    }
  }
}

describe('QuestionnaireFormPresentationComponent', () => {
  let tester: QuestionnaireTester;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
    tester = new QuestionnaireTester();
  });

  it('doit générer une section par bloc du JSON, avec ses questions et la marque des champs obligatoires', async () => {
    // alors
    await expect.element(tester.root.getByRole('heading', { name: 'Véhicule' })).toBeVisible();
    await expect.element(tester.root.getByRole('heading', { name: 'Historique' })).toBeVisible();
    await expect.element(tester.root.getByRole('textbox', { name: 'Immatriculation *' })).toBeVisible();
    await expect.element(tester.root.getByRole('spinbutton', { name: 'Puissance fiscale *' })).toBeVisible();
    // Facultatif : pas d'astérisque.
    await expect.element(tester.root.getByLabelText('Mise en circulation', { exact: true })).toBeVisible();
  });

  describe('étant donné des réponses reprises du dossier précédent, dont une à vérifier', () => {
    beforeEach(() => {
      tester.setInputs({
        data: { 'insuranceHistory.currentlyInsured': true, 'insuranceHistory.previousInsurer': 'MAAF' },
        toVerify: ['insuranceHistory.previousInsurer'],
        reusedFrom: '2026-000003',
      });
    });

    it('doit signaler le dossier repris et les réponses à vérifier', async () => {
      // alors
      const note = tester.root.getByRole('note');
      await expect.element(note).toBeVisible();
      expect(note.element().textContent).toContain('repris du dossier 2026-000003');
      expect(note.element().textContent).toContain('1 antécédent à confirmer ou corriger.');
      await expect.element(tester.root.getByText(/Repris du dossier précédent : à vérifier/)).toBeVisible();
    });

    it("doit ne pas compter une réponse à vérifier masquée par sa condition", async () => {
      // quand
      tester.setInputs({ data: { 'insuranceHistory.currentlyInsured': false, 'insuranceHistory.previousInsurer': 'MAAF' } });

      // alors
      const note = tester.root.getByRole('note');
      await expect.element(note).toBeVisible();
      expect(note.element().textContent).not.toContain('à confirmer');
    });

    it('doit émettre la confirmation de la réponse reprise quand le courtier clique « C’est à jour »', async () => {
      // étant donné
      const verified: CanonicalPath[] = [];
      tester.fixture.componentInstance.answerVerified.subscribe((path) => verified.push(path));

      // quand
      await tester.root.getByRole('button', { name: "C'est à jour" }).click();

      // alors
      expect(verified).toEqual(['insuranceHistory.previousInsurer']);
    });

    it('doit ne pas proposer de confirmer en lecture seule', async () => {
      // quand
      tester.setInputs({ readonly: true });

      // alors
      await expect.element(tester.root.getByRole('button', { name: "C'est à jour" })).not.toBeInTheDocument();
    });
  });

  it('doit afficher la réponse déjà enregistrée', async () => {
    // étant donné
    tester.setInputs({ data: { 'vehicle.registration': 'AB-123-CD', 'vehicle.fiscalPower': 0 } });

    // alors
    await expect.element(tester.root.getByRole('textbox', { name: 'Immatriculation *' })).toHaveValue('AB-123-CD');
    await expect.element(tester.root.getByRole('spinbutton', { name: 'Puissance fiscale *' })).toHaveValue(0);
  });

  it('doit émettre le texte saisi, et `null` quand le champ est vidé', async () => {
    // étant donné
    const field = tester.root.getByRole('textbox', { name: 'Immatriculation *' });

    // quand
    await field.fill('AB-123-CD');

    // alors
    expect(tester.changes.at(-1)).toEqual({ path: 'vehicle.registration', value: 'AB-123-CD' });

    // quand
    await field.fill('');

    // alors
    expect(tester.changes.at(-1)).toEqual({ path: 'vehicle.registration', value: null });
  });

  it('doit émettre un nombre, y compris 0, et `null` quand le champ est vidé', async () => {
    // étant donné
    const field = tester.root.getByRole('spinbutton', { name: 'Puissance fiscale *' });

    // quand
    await field.fill('0');

    // alors
    expect(tester.changes.at(-1)).toEqual({ path: 'vehicle.fiscalPower', value: 0 });

    // quand
    await field.fill('');

    // alors
    expect(tester.changes.at(-1)).toEqual({ path: 'vehicle.fiscalPower', value: null });
  });

  it("doit émettre la valeur d'un choix quand le courtier choisit", async () => {
    // quand
    await tester.root.getByRole('combobox', { name: 'Usage *' }).click();
    await page.getByRole('option', { name: 'Professionnel' }).click();

    // alors
    expect(tester.changes.at(-1)).toEqual({ path: 'vehicle.usage', value: 'professionnel' });
  });

  it('doit permettre de saisir le détail d’un sinistre (type, responsabilité, date)', async () => {
    // étant donné
    tester.setInputs({
      sections: [
        {
          title: 'Détail des sinistres',
          questions: [
            {
              canonicalPath: 'insuranceHistory.claims.1.type',
              label: 'Sinistre 1 : type',
              type: 'choice',
              required: false,
              choices: [
                { value: 'materiel', label: 'Matériel' },
                { value: 'bris_de_glace', label: 'Bris de glace' },
              ],
            },
            {
              canonicalPath: 'insuranceHistory.claims.1.responsibility',
              label: 'Sinistre 1 : responsabilité',
              type: 'choice',
              required: false,
              choices: [
                { value: '0', label: '0 %' },
                { value: '50', label: '50 %' },
                { value: '100', label: '100 %' },
              ],
            },
            { canonicalPath: 'insuranceHistory.claims.1.date', label: 'Sinistre 1 : date', type: 'date', required: false },
          ],
        },
      ],
    });

    // quand
    await tester.root.getByRole('combobox', { name: 'Sinistre 1 : type' }).click();
    await page.getByRole('option', { name: 'Bris de glace' }).click();

    // alors
    expect(tester.changes.at(-1)).toEqual({ path: 'insuranceHistory.claims.1.type', value: 'bris_de_glace' });

    // quand
    await tester.root.getByRole('combobox', { name: 'Sinistre 1 : responsabilité' }).click();
    await page.getByRole('option', { name: '50 %' }).click();

    // alors
    expect(tester.changes.at(-1)).toEqual({ path: 'insuranceHistory.claims.1.responsibility', value: '50' });
    await expect.element(tester.root.getByLabelText('Sinistre 1 : date', { exact: true })).toBeVisible();
  });

  it('doit émettre oui / non pour une question booléenne', async () => {
    // quand
    await tester.root.getByRole('radio', { name: 'Non' }).click();

    // alors
    expect(tester.changes.at(-1)).toEqual({ path: 'insuranceHistory.currentlyInsured', value: false });
  });

  it("doit n'afficher une question conditionnelle que quand sa condition est remplie", async () => {
    // alors
    await expect.element(tester.root.getByRole('textbox', { name: 'Assureur actuel *' })).not.toBeInTheDocument();

    // quand
    tester.setInputs({ data: { 'insuranceHistory.currentlyInsured': false } });

    // alors
    await expect.element(tester.root.getByRole('textbox', { name: 'Assureur actuel *' })).not.toBeInTheDocument();

    // quand
    tester.setInputs({ data: { 'insuranceHistory.currentlyInsured': true } });

    // alors
    await expect.element(tester.root.getByRole('textbox', { name: 'Assureur actuel *' })).toBeVisible();
  });

  describe('étant donné le nombre de sinistres, avec niveau de connaissance', () => {
    const claims = () => tester.root.getByRole('radiogroup', { name: 'Sinistres' });

    it("doit n'afficher le nombre qu'une fois « Valeur connue » choisi, et émettre valeur et niveau", async () => {
      // alors
      await expect.element(tester.root.getByRole('spinbutton', { name: 'Sinistres' })).not.toBeInTheDocument();

      // quand
      await claims().getByRole('radio', { name: 'Valeur connue' }).click();
      await tester.root.getByRole('spinbutton', { name: 'Sinistres' }).fill('2');

      // alors
      expect(tester.changes.at(-1)).toEqual({ path: 'insuranceHistory.claimsCount', value: { value: 2, knowledge: 'KNOWN' } });
    });

    it("doit émettre une réponse sans valeur quand le courtier choisit « Le client ne sait pas »", async () => {
      // quand
      await claims().getByRole('radio', { name: 'Le client ne sait pas' }).click();

      // alors
      expect(tester.changes.at(-1)).toEqual({
        path: 'insuranceHistory.claimsCount',
        value: { value: null, knowledge: 'DECLARED_UNKNOWN' },
      });
    });

    it('doit enregistrer un niveau inconnu quand le courtier choisit « À vérifier »', async () => {
      // quand
      await claims().getByRole('radio', { name: 'À vérifier' }).click();

      // alors
      expect(tester.changes.at(-1)).toEqual({ path: 'insuranceHistory.claimsCount', value: { value: null, knowledge: 'UNKNOWN' } });
    });

    it('doit reprendre le niveau et la valeur déjà enregistrés', async () => {
      // étant donné
      tester.setInputs({ data: { 'insuranceHistory.claimsCount': { value: 3, knowledge: 'KNOWN' } } });

      // alors
      await expect.element(tester.root.getByRole('spinbutton', { name: 'Sinistres' })).toHaveValue(3);
    });

    it("doit effacer la réponse précédente quand le courtier choisit « Valeur connue » sans nombre (rien d'enregistrable)", async () => {
      // étant donné
      tester.setInputs({ data: { 'insuranceHistory.claimsCount': { value: null, knowledge: 'DECLARED_UNKNOWN' } } });

      // quand
      await claims().getByRole('radio', { name: 'Valeur connue' }).click();

      // alors
      expect(tester.changes.at(-1)).toEqual({ path: 'insuranceHistory.claimsCount', value: null });
    });
  });

  it('doit signaler les champs obligatoires vides quand on le demande', async () => {
    // alors
    await expect.element(tester.root.getByText('Ce champ est obligatoire').first()).not.toBeInTheDocument();

    // quand
    tester.setInputs({ showMissing: true, data: { 'vehicle.registration': 'AB-123-CD' } });

    // alors
    // Immatriculation renseignée, mais ni puissance, ni usage, ni assuré actuel, ni sinistres.
    await expect.element(tester.root.getByText('Ce champ est obligatoire').first()).toBeVisible();
    expect(tester.root.getByText('Ce champ est obligatoire').elements()).toHaveLength(4);
  });

  it('doit compter 0 et « Non » comme des réponses', async () => {
    // quand
    tester.setInputs({
      showMissing: true,
      data: {
        'vehicle.registration': 'AB',
        'vehicle.fiscalPower': 0,
        'vehicle.usage': 'prive',
        'insuranceHistory.currentlyInsured': false,
        'insuranceHistory.claimsCount': { value: null, knowledge: 'DECLARED_UNKNOWN' },
      },
    });

    // alors
    await expect.element(tester.root.getByText('Ce champ est obligatoire')).not.toBeInTheDocument();
  });

  describe('étant donné une section facultative (compléments)', () => {
    const OPTIONAL: QuestionnaireSection = {
      title: 'Informations complémentaires (facultatif)',
      optional: true,
      questions: [
        { canonicalPath: 'driver.birthCountry', label: 'Pays de naissance', type: 'text', required: false },
        { canonicalPath: 'vehicle.model', label: 'Modèle', type: 'text', required: false },
      ],
    };
    const header = () => tester.root.getByRole('button', { name: /Informations complémentaires \(facultatif\)/ });

    beforeEach(() => tester.setInputs({ sections: [SCHEMA[0], OPTIONAL] }));

    it('doit être repliée par défaut, avec son explication et le nombre de questions remplies', async () => {
      // alors
      await expect.element(header()).toBeVisible();
      await expect.element(header()).toHaveAttribute('aria-expanded', 'false');
      await expect
        .element(tester.root.getByText("Demandées par d'autres assureurs. Facultatives ici : l'extension vous les demandera si un extranet en a besoin."))
        .toBeVisible();
      await expect.element(tester.root.getByText('2 questions · aucune remplie')).toBeVisible();
      await expect.element(tester.root.getByRole('textbox', { name: 'Pays de naissance' })).not.toBeInTheDocument();
      // La section normale reste affichée comme avant.
      await expect.element(tester.root.getByRole('heading', { name: 'Véhicule' })).toBeVisible();
    });

    it('doit compter les réponses déjà données', async () => {
      // étant donné
      tester.setInputs({ data: { 'vehicle.model': 'Clio' } });

      // alors
      await expect.element(tester.root.getByText('2 questions · 1 remplie')).toBeVisible();
    });

    it('doit laisser remplir ses questions comme les autres quand le courtier l’ouvre', async () => {
      // quand
      await header().click();

      // alors
      await expect.element(header()).toHaveAttribute('aria-expanded', 'true');
      const field = tester.root.getByRole('textbox', { name: 'Pays de naissance' });
      await expect.element(field).toBeVisible();

      // quand
      await field.fill('Maroc');

      // alors
      expect(tester.changes.at(-1)).toEqual({ path: 'driver.birthCountry', value: 'Maroc' });
    });

    it("doit ne ajouter aucun champ obligatoire signalé", async () => {
      // étant donné
      tester.setInputs({ showMissing: true });

      // quand
      await header().click();

      // alors
      // Seuls les 3 obligatoires vides de « Véhicule » sont signalés.
      await expect.element(tester.root.getByText('Ce champ est obligatoire').first()).toBeVisible();
      expect(tester.root.getByText('Ce champ est obligatoire').elements()).toHaveLength(3);
    });
  });

  it('doit ne permettre aucune saisie en lecture seule', async () => {
    // étant donné
    tester.setInputs({ readonly: true, data: { 'vehicle.registration': 'AB-123-CD' } });

    // alors
    await expect.element(tester.root.getByRole('textbox', { name: 'Immatriculation *' })).toHaveAttribute('readonly');
  });
});
