import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { CanonicalData, MissingField, Question } from '@shared';
import { page } from 'vitest/browser';
import { MissingFieldsFormPresentationComponent } from './missing-fields-form-presentation.component';

const PROFESSION: MissingField = { canonicalPath: 'driver.profession', label: 'Profession exercée', type: 'text' } as MissingField;
const BRAND: MissingField = { canonicalPath: 'vehicle.brand', label: 'Marque du véhicule (extranet)', type: 'text' } as MissingField;

/** Question du produit : son libellé remplace celui de l'extranet ; facultative et conditionnelle dans le questionnaire. */
const BRAND_QUESTION: Question = {
  canonicalPath: 'vehicle.brand',
  label: 'Marque',
  type: 'text',
  required: false,
  visibleIf: { path: 'vehicle.registration', equals: 'inconnue' },
} as Question;

async function setup(fields: MissingField[], options: { initial?: CanonicalData; busy?: boolean } = {}) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(MissingFieldsFormPresentationComponent);
  fixture.componentRef.setInput('fields', fields);
  fixture.componentRef.setInput('schemaQuestions', [BRAND_QUESTION]);
  fixture.componentRef.setInput('initial', options.initial ?? {});
  fixture.componentRef.setInput('busy', options.busy ?? false);
  const sent: CanonicalData[] = [];
  fixture.componentInstance.submitted.subscribe(answers => sent.push(answers));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), sent };
}

describe('MissingFieldsFormPresentationComponent', () => {
  it("pose chaque champ une fois, obligatoire ; une question du produit garde son libellé et s'affiche toujours", async () => {
    const { root } = await setup([PROFESSION, BRAND, PROFESSION]);

    await expect.element(root.getByRole('textbox', { name: 'Profession exercée *' })).toBeVisible();
    await expect.element(root.getByRole('textbox', { name: 'Marque *' })).toBeVisible();
    expect(root.getByRole('textbox').elements()).toHaveLength(2);
  });

  it("n'envoie rien tant qu'un champ est vide, et le signale", async () => {
    const { root, sent } = await setup([PROFESSION, BRAND]);
    await root.getByRole('textbox', { name: 'Marque *' }).fill('Peugeot');
    await root.getByRole('button', { name: "Envoyer à l'extension" }).click();

    expect(sent).toEqual([]);
    await expect.element(root.getByText('Ce champ est obligatoire')).toBeVisible();
  });

  it('envoie seulement les réponses aux champs demandés, pré-remplies par le dossier', async () => {
    const { root, sent } = await setup([PROFESSION, BRAND], {
      initial: { 'vehicle.brand': 'Renault', 'driver.lastName': 'Martin' },
    });
    await expect.element(root.getByRole('textbox', { name: 'Marque *' })).toHaveValue('Renault');

    await root.getByRole('textbox', { name: 'Profession exercée *' }).fill('Infirmière');
    await root.getByRole('button', { name: "Envoyer à l'extension" }).click();

    expect(sent).toEqual([{ 'driver.profession': 'Infirmière', 'vehicle.brand': 'Renault' }]);
  });

  it("pendant l'envoi : bouton désactivé", async () => {
    const { root } = await setup([PROFESSION], { busy: true });
    await expect.element(root.getByRole('button', { name: "Envoyer à l'extension" })).toBeDisabled();
  });
});
