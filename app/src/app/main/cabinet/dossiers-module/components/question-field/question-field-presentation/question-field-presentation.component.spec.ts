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
  describe('texte', () => {
    it('émet la saisie ; un champ vidé efface la réponse (null)', async () => {
      const { root, changes } = await setup(q({}));
      const field = root.getByRole('textbox', { name: 'Marque' });
      await field.fill('Peugeot');
      await field.fill('');
      expect(changes.at(-2)).toBe('Peugeot');
      expect(changes.at(-1)).toBeNull();
    });

    it("obligatoire : astérisque, et signalé vide seulement quand on le demande", async () => {
      const quiet = await setup(q({ required: true }));
      await expect.element(quiet.root.getByRole('textbox', { name: 'Marque *' })).toBeVisible();
      await expect.element(quiet.root.getByRole('alert')).not.toBeInTheDocument();

      TestBed.resetTestingModule();
      const shown = await setup(q({ required: true }), { showMissing: true });
      await expect.element(shown.root.getByRole('alert')).toHaveTextContent('Ce champ est obligatoire');

      TestBed.resetTestingModule();
      const filled = await setup(q({ required: true }), { showMissing: true, value: 'Renault' });
      await expect.element(filled.root.getByRole('alert')).not.toBeInTheDocument();
    });

    it("longueur imposée par l'extranet ; lecture seule", async () => {
      const { root } = await setup(q({ maxLength: 9 }), { readonly: true, value: 'AB123CD' });
      const field = root.getByRole('textbox', { name: 'Marque' });
      await expect.element(field).toHaveAttribute('maxlength', '9');
      await expect.element(field).toHaveAttribute('readonly');
      await expect.element(field).toHaveValue('AB123CD');
    });
  });

  describe('nombre', () => {
    const power = q({ canonicalPath: 'vehicle.fiscalPower', label: 'Puissance fiscale', type: 'number' });

    it('émet un nombre ; un champ vidé efface la réponse', async () => {
      const { root, changes } = await setup(power);
      const field = root.getByRole('spinbutton', { name: 'Puissance fiscale' });
      await field.fill('7');
      await field.fill('');
      expect(changes).toContain(7);
      expect(changes.at(-1)).toBeNull();
    });

    it('bornes métier sur le champ, et valeur hors bornes signalée tout de suite', async () => {
      const { root } = await setup(power, { value: 150 });
      const field = root.getByRole('spinbutton', { name: 'Puissance fiscale' });
      await expect.element(field).toHaveAttribute('min', '1');
      await expect.element(field).toHaveAttribute('max', '100');
      await expect.element(root.getByRole('alert')).toHaveTextContent('« Puissance fiscale » : 100 maximum.');
    });

    it("longueur imposée par l'extranet : maximum le plus strict des deux", async () => {
      const { root } = await setup({ ...power, maxLength: 2 });
      await expect.element(root.getByRole('spinbutton')).toHaveAttribute('max', '99');
    });
  });

  describe('oui / non', () => {
    it('émet true ou false', async () => {
      const { root, changes } = await setup(q({ canonicalPath: 'insuranceHistory.currentlyInsured', label: 'Assuré actuellement ?', type: 'boolean' }));
      await root.getByRole('radio', { name: 'Oui' }).click();
      await root.getByRole('radio', { name: 'Non' }).click();
      expect(changes).toEqual([true, false]);
    });
  });

  describe('choix', () => {
    it('émet la valeur du choix (pas son libellé)', async () => {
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
      await root.getByRole('combobox').click();
      await page.getByRole('option', { name: 'Professionnel' }).click();
      expect(changes).toEqual(['professionnel']);
    });
  });

  describe('date', () => {
    const birth = q({ canonicalPath: 'driver.birthDate', label: 'Date de naissance', type: 'date' });

    it('saisie jj/mm/aaaa enregistrée en AAAA-MM-JJ', async () => {
      const { root, changes } = await setup(birth);
      const field = root.getByRole('textbox', { name: 'Date de naissance' });
      await field.fill('14/07/1985');
      await field.element().dispatchEvent(new Event('change'));
      expect(changes.at(-1)).toBe('1985-07-14');
    });

    it('date future refusée pour une naissance', async () => {
      const { root } = await setup(birth, { value: '2999-01-01' });
      await expect.element(root.getByRole('alert')).toHaveTextContent('« Date de naissance » : la date ne peut pas être dans le futur.');
    });
  });

  describe('nombre avec niveau de connaissance', () => {
    const crm = q({ canonicalPath: 'insuranceHistory.bonusMalus', label: 'Bonus-malus', type: 'number', withKnowledge: true });

    it('« Le client ne sait pas » et « À vérifier » sont des réponses à part entière', async () => {
      const { root, changes } = await setup(crm);
      await root.getByRole('radio', { name: 'Le client ne sait pas' }).click();
      await root.getByRole('radio', { name: 'À vérifier' }).click();
      expect(changes).toEqual([
        { value: null, knowledge: 'DECLARED_UNKNOWN' },
        { value: null, knowledge: 'UNKNOWN' },
      ]);
    });

    it('« Valeur connue » : le nombre saisi est enregistré comme connu', async () => {
      const { root, changes } = await setup(crm);
      await root.getByRole('radio', { name: 'Valeur connue' }).click();
      expect(changes).toEqual([null]);
      await root.getByRole('spinbutton', { name: 'Bonus-malus' }).fill('0.5');
      expect(changes.at(-1)).toEqual({ value: 0.5, knowledge: 'KNOWN' });
    });

    it('reprend le mode de la réponse enregistrée', async () => {
      const { root } = await setup(crm, { value: { value: 0.85, knowledge: 'KNOWN' } });
      await expect.element(root.getByRole('radio', { name: 'Valeur connue' })).toBeChecked();
      await expect.element(root.getByRole('spinbutton', { name: 'Bonus-malus' })).toHaveValue(0.85);
    });

    it('exigé par les assureurs : un chiffre est obligatoire, pas de choix « ne sait pas »', async () => {
      const { root } = await setup({ ...crm, mustBeKnown: true });
      await expect.element(root.getByText('Exigé par les assureurs : un chiffre est nécessaire.')).toBeVisible();
      await expect.element(root.getByRole('radio', { name: 'Le client ne sait pas' })).not.toBeInTheDocument();
      await expect.element(root.getByRole('spinbutton', { name: 'Bonus-malus' })).toBeVisible();
    });
  });

  describe('signalements', () => {
    it('réponse reprise du dossier précédent : à confirmer', async () => {
      const { root, verified } = await setup(q({}), { value: 'Peugeot', toVerify: true });
      await expect.element(root.getByText(/Repris du dossier précédent/)).toBeVisible();
      await root.getByRole('button', { name: "C'est à jour" }).click();
      expect(verified()).toBe(1);
    });

    it('en lecture seule, pas de confirmation possible', async () => {
      const { root } = await setup(q({}), { value: 'Peugeot', toVerify: true, readonly: true });
      await expect.element(root.getByRole('button', { name: "C'est à jour" })).not.toBeInTheDocument();
    });

    it("valeur pré-remplie d'après l'immatriculation", async () => {
      const { root } = await setup(q({}), { value: 'Peugeot', prefilled: true });
      await expect.element(root.getByText(/Pré-rempli d'après l'immatriculation/)).toBeVisible();
    });
  });
});
