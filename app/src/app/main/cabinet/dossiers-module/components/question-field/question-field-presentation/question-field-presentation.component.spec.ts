import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { CanonicalValue, Question } from '@shared';
import { page } from 'vitest/browser';
import { provideIsoDates } from '../../../../../../core/providers/iso-date-adapter';
import { QuestionFieldPresentationComponent } from './question-field-presentation.component';

const q = (overrides: Partial<Question>): Question =>
  ({ canonicalPath: 'vehicle.brand', label: 'Marque', type: 'text', required: false, ...overrides }) as Question;

async function setup(question: Question, inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({
    providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }, provideIsoDates()],
  });
  const fixture = TestBed.createComponent(QuestionFieldPresentationComponent);
  fixture.componentRef.setInput('question', question);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const changes: (CanonicalValue | null)[] = [];
  let verified = 0;
  fixture.componentInstance.changed.subscribe(value => changes.push(value));
  fixture.componentInstance.verified.subscribe(() => verified++);
  await fixture.whenStable();
  return { fixture, root: page.elementLocator(fixture.nativeElement), changes, verified: () => verified };
}

describe('QuestionFieldPresentationComponent', () => {
  describe('étant donné une question texte', () => {
    it('doit émettre la saisie, et effacer la réponse (null) quand le champ est vidé', async () => {
      // étant donné
      const { root, changes } = await setup(q({}));
      const field = root.getByRole('textbox', { name: 'Marque' });

      // quand
      await field.fill('Peugeot');
      await field.fill('');

      // alors
      expect(changes.at(-2)).toBe('Peugeot');
      expect(changes.at(-1)).toBeNull();
    });

    it("doit marquer d'un astérisque une question obligatoire, sans la signaler vide tant qu'on ne le demande pas", async () => {
      // étant donné
      const quiet = await setup(q({ required: true }));

      // alors
      await expect.element(quiet.root.getByRole('textbox', { name: 'Marque *' })).toBeVisible();
      await expect.element(quiet.root.getByRole('alert')).not.toBeInTheDocument();
    });

    it('doit signaler une question obligatoire vide quand on demande les champs manquants', async () => {
      // étant donné
      const shown = await setup(q({ required: true }), { showMissing: true });

      // alors
      await expect.element(shown.root.getByRole('alert')).toHaveTextContent('Ce champ est obligatoire');
    });

    it('doit ne pas signaler une question obligatoire remplie quand on demande les champs manquants', async () => {
      // étant donné
      const filled = await setup(q({ required: true }), { showMissing: true, value: 'Renault' });

      // alors
      await expect.element(filled.root.getByRole('alert')).not.toBeInTheDocument();
    });

    it("doit appliquer la longueur imposée par l'extranet, et la lecture seule", async () => {
      // étant donné
      const { root } = await setup(q({ maxLength: 9 }), { readonly: true, value: 'AB123CD' });

      // alors
      const field = root.getByRole('textbox', { name: 'Marque' });
      await expect.element(field).toHaveAttribute('maxlength', '9');
      await expect.element(field).toHaveAttribute('readonly');
      await expect.element(field).toHaveValue('AB123CD');
    });
  });

  describe('étant donné une question nombre (puissance fiscale)', () => {
    const power = q({ canonicalPath: 'vehicle.fiscalPower', label: 'Puissance fiscale', type: 'number' });

    it('doit émettre un nombre, et effacer la réponse quand le champ est vidé', async () => {
      // étant donné
      const { root, changes } = await setup(power);
      const field = root.getByRole('spinbutton', { name: 'Puissance fiscale' });

      // quand
      await field.fill('7');
      await field.fill('');

      // alors
      expect(changes).toContain(7);
      expect(changes.at(-1)).toBeNull();
    });

    it('doit poser les bornes métier sur le champ, et signaler tout de suite une valeur hors bornes', async () => {
      // étant donné
      const { root } = await setup(power, { value: 150 });

      // alors
      const field = root.getByRole('spinbutton', { name: 'Puissance fiscale' });
      await expect.element(field).toHaveAttribute('min', '1');
      await expect.element(field).toHaveAttribute('max', '100');
      await expect.element(root.getByRole('alert')).toHaveTextContent('« Puissance fiscale » : 100 maximum.');
    });

    it("doit retenir le maximum le plus strict quand l'extranet impose une longueur", async () => {
      // étant donné
      const { root } = await setup({ ...power, maxLength: 2 });

      // alors
      await expect.element(root.getByRole('spinbutton')).toHaveAttribute('max', '99');
    });
  });

  describe('étant donné une question oui / non', () => {
    it('doit émettre true ou false quand le courtier répond', async () => {
      // étant donné
      const { root, changes } = await setup(q({ canonicalPath: 'insuranceHistory.currentlyInsured', label: 'Assuré actuellement ?', type: 'boolean' }));

      // quand
      await root.getByRole('radio', { name: 'Oui' }).click();
      await root.getByRole('radio', { name: 'Non' }).click();

      // alors
      expect(changes).toEqual([true, false]);
    });
  });

  describe('étant donné une question à choix', () => {
    it('doit émettre la valeur du choix (pas son libellé) quand le courtier choisit', async () => {
      // étant donné
      const { root, changes } = await setup(
        q({
          canonicalPath: 'vehicle.usage',
          label: 'Usage',
          type: 'choice',
          choices: [
            { value: 'prive', label: 'Privé' },
            { value: 'professionnel', label: 'Professionnel' },
          ],
        }),
      );

      // quand
      await root.getByRole('combobox').click();
      await page.getByRole('option', { name: 'Professionnel' }).click();

      // alors
      expect(changes).toEqual(['professionnel']);
    });
  });

  describe('étant donné une question date (date de naissance)', () => {
    const birth = q({ canonicalPath: 'driver.birthDate', label: 'Date de naissance', type: 'date' });

    it('doit enregistrer en AAAA-MM-JJ une saisie jj/mm/aaaa', async () => {
      // étant donné
      const { root, changes } = await setup(birth);
      const field = root.getByRole('textbox', { name: 'Date de naissance' });

      // quand
      await field.fill('14/07/1985');
      await field.element().dispatchEvent(new Event('change'));

      // alors
      expect(changes.at(-1)).toBe('1985-07-14');
    });

    it('doit refuser une date future pour une naissance', async () => {
      // étant donné
      const { root } = await setup(birth, { value: '2999-01-01' });

      // alors
      await expect.element(root.getByRole('alert')).toHaveTextContent('« Date de naissance » : la date ne peut pas être dans le futur.');
    });
  });

  describe('étant donné un nombre avec niveau de connaissance (bonus-malus)', () => {
    const crm = q({ canonicalPath: 'insuranceHistory.bonusMalus', label: 'Bonus-malus', type: 'number', withKnowledge: true });

    it('doit émettre « Le client ne sait pas » et « À vérifier » comme des réponses à part entière', async () => {
      // étant donné
      const { root, changes } = await setup(crm);

      // quand
      await root.getByRole('radio', { name: 'Le client ne sait pas' }).click();
      await root.getByRole('radio', { name: 'À vérifier' }).click();

      // alors
      expect(changes).toEqual([
        { value: null, knowledge: 'DECLARED_UNKNOWN' },
        { value: null, knowledge: 'UNKNOWN' },
      ]);
    });

    it('doit enregistrer comme connu le nombre saisi quand le courtier choisit « Valeur connue »', async () => {
      // étant donné
      const { root, changes } = await setup(crm);

      // quand
      await root.getByRole('radio', { name: 'Valeur connue' }).click();

      // alors
      expect(changes).toEqual([null]);

      // quand
      await root.getByRole('spinbutton', { name: 'Bonus-malus' }).fill('0.5');

      // alors
      expect(changes.at(-1)).toEqual({ value: 0.5, knowledge: 'KNOWN' });
    });

    it('doit reprendre le mode de la réponse enregistrée', async () => {
      // étant donné
      const { root } = await setup(crm, { value: { value: 0.85, knowledge: 'KNOWN' } });

      // alors
      await expect.element(root.getByRole('radio', { name: 'Valeur connue' })).toBeChecked();
      await expect.element(root.getByRole('spinbutton', { name: 'Bonus-malus' })).toHaveValue(0.85);
    });

    it('doit exiger un chiffre, sans choix « ne sait pas », quand les assureurs l’exigent', async () => {
      // étant donné
      const { root } = await setup({ ...crm, mustBeKnown: true });

      // alors
      await expect.element(root.getByText('Exigé par les assureurs : un chiffre est nécessaire.')).toBeVisible();
      await expect.element(root.getByRole('radio', { name: 'Le client ne sait pas' })).not.toBeInTheDocument();
      await expect.element(root.getByRole('spinbutton', { name: 'Bonus-malus' })).toBeVisible();
    });
  });

  describe('étant donné une question texte répondue « Peugeot »', () => {
    it('doit faire confirmer une réponse reprise du dossier précédent quand le courtier clique « C’est à jour »', async () => {
      // étant donné
      const { root, verified } = await setup(q({}), { value: 'Peugeot', toVerify: true });
      await expect.element(root.getByText(/Repris du dossier précédent/)).toBeVisible();

      // quand
      await root.getByRole('button', { name: "C'est à jour" }).click();

      // alors
      expect(verified()).toBe(1);
    });

    it('doit ne pas proposer de confirmation en lecture seule', async () => {
      // étant donné
      const { root } = await setup(q({}), { value: 'Peugeot', toVerify: true, readonly: true });

      // alors
      await expect.element(root.getByRole('button', { name: "C'est à jour" })).not.toBeInTheDocument();
    });

    it("doit signaler une valeur pré-remplie d'après l'immatriculation", async () => {
      // étant donné
      const { root } = await setup(q({}), { value: 'Peugeot', prefilled: true });

      // alors
      await expect.element(root.getByText(/Pré-rempli d'après l'immatriculation/)).toBeVisible();
    });
  });
});
