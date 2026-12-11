import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Cabinet } from '@shared';
import { page } from 'vitest/browser';
import { CabinetInfoModel } from '../../../models/cabinet-info.model';
import { CabinetFormPresentationComponent } from './cabinet-form-presentation.component';

const CABINET = { id: 'c1', name: 'Cabinet Martin', orias: '12345678', address: null, phone: '0400000000', email: null } as unknown as Cabinet;

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(CabinetFormPresentationComponent);
  for (const [name, value] of Object.entries({ cabinet: CABINET, ...inputs })) fixture.componentRef.setInput(name, value);
  const saved: CabinetInfoModel[] = [];
  const logos: File[] = [];
  fixture.componentInstance.saved.subscribe(value => saved.push(value));
  fixture.componentInstance.logoSelected.subscribe(file => logos.push(file));
  await fixture.whenStable();
  return { fixture, root: page.elementLocator(fixture.nativeElement), saved, logos };
}

/** Choix d'un fichier dans le sélecteur caché. */
function chooseFile(root: Awaited<ReturnType<typeof setup>>['root'], file: File) {
  const input = root.element().querySelector('input[type=file]') as HTMLInputElement;
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change'));
  return input;
}

describe('CabinetFormPresentationComponent', () => {
  it('reprend les informations du cabinet ; « Enregistrer » attend une modification', async () => {
    const { root } = await setup();
    await expect.element(root.getByRole('textbox', { name: /^Nom du cabinet/ })).toHaveValue('Cabinet Martin');
    await expect.element(root.getByRole('textbox', { name: 'Numéro ORIAS' })).toHaveValue('12345678');
    await expect.element(root.getByRole('textbox', { name: 'Adresse' })).toHaveValue('');
    await expect.element(root.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });

  it('enregistre les champs nettoyés (vide → null)', async () => {
    const { root, saved } = await setup();
    await root.getByRole('textbox', { name: /^Nom du cabinet/ }).fill('  Cabinet Durand  ');
    await root.getByRole('textbox', { name: 'Téléphone' }).fill('   ');
    await root.getByRole('button', { name: 'Enregistrer' }).click();
    expect(saved).toEqual([{ name: 'Cabinet Durand', orias: '12345678', address: null, phone: null, email: null }]);
    await expect.element(root.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });

  it('refuse un nom vide, un ORIAS hors 8 chiffres et un email invalide', async () => {
    const { root, saved } = await setup();
    await root.getByRole('textbox', { name: /^Nom du cabinet/ }).fill('');
    await root.getByRole('textbox', { name: 'Numéro ORIAS' }).fill('1234');
    await root.getByRole('textbox', { name: 'Email de contact' }).fill('pas-un-email');
    await root.getByRole('button', { name: 'Enregistrer' }).click();
    expect(saved).toEqual([]);
    await expect.element(root.getByText('Le nom est obligatoire')).toBeVisible();
    await expect.element(root.getByText('Le numéro ORIAS comporte 8 chiffres')).toBeVisible();
    await expect.element(root.getByText("L'email n'est pas valide")).toBeVisible();
  });

  it("ne remplace pas une saisie en cours quand le cabinet est relu", async () => {
    const { fixture, root } = await setup();
    await root.getByRole('textbox', { name: 'Adresse' }).fill('1 rue Neuve');
    fixture.componentRef.setInput('cabinet', { ...CABINET, name: 'Autre nom' });
    await fixture.whenStable();
    await expect.element(root.getByRole('textbox', { name: 'Adresse' })).toHaveValue('1 rue Neuve');
    await expect.element(root.getByRole('textbox', { name: /^Nom du cabinet/ })).toHaveValue('Cabinet Martin');
  });

  describe('logo', () => {
    it('aperçu du logo enregistré', async () => {
      const { root } = await setup({ cabinet: { ...CABINET, logoPath: 'https://cdn/logo.png' } });
      await expect.element(root.getByRole('img', { name: 'Logo du cabinet' })).toHaveAttribute('src', 'https://cdn/logo.png');
    });

    it('transmet le fichier choisi, et vide le sélecteur pour pouvoir rechoisir le même', async () => {
      const { root, logos } = await setup();
      const file = new File(['png'], 'logo.png', { type: 'image/png' });
      const input = chooseFile(root, file);
      expect(logos).toEqual([file]);
      expect(input.value).toBe('');
    });

    it('refuse un logo de plus de 2 Mo', async () => {
      const { fixture, root, logos } = await setup();
      chooseFile(root, new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'gros.png', { type: 'image/png' }));
      await fixture.whenStable();
      expect(logos).toEqual([]);
      await expect.element(root.getByText('Le logo dépasse 2 Mo.')).toBeVisible();
    });

    it('bouton bloqué pendant un enregistrement', async () => {
      const { root } = await setup({ isPending: true });
      await expect.element(root.getByRole('button', { name: 'Choisir un logo' })).toBeDisabled();
    });
  });
});
