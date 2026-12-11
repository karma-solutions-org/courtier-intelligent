import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Insurer } from '@shared';
import { page } from 'vitest/browser';
import { ExtranetPickerPresentationComponent } from './extranet-picker-presentation.component';

const INSURERS = [
  { id: 'axa', name: 'AXA', logo: '/logos/axa.png' },
  { id: 'zephir', name: 'Zephir' },
] as unknown as Insurer[];

async function setup(insurers: Insurer[], checked: string[] = []) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(ExtranetPickerPresentationComponent);
  fixture.componentRef.setInput('insurers', insurers);
  fixture.componentRef.setInput('checked', checked);
  const toggles: { insurerId: string; checked: boolean }[] = [];
  fixture.componentInstance.toggled.subscribe(event => toggles.push(event));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), toggles };
}

describe('ExtranetPickerPresentationComponent', () => {
  it('une case par extranet, cochée selon la sélection', async () => {
    const { root } = await setup(INSURERS, ['axa']);
    await expect.element(root.getByRole('checkbox', { name: 'AXA' })).toBeChecked();
    await expect.element(root.getByRole('checkbox', { name: /Zephir/ })).not.toBeChecked();
  });

  it('logo, ou initiale à défaut', async () => {
    const { root } = await setup(INSURERS);
    expect(root.element().querySelector('img.logo')?.getAttribute('src')).toBe('/logos/axa.png');
    await expect.element(root.getByText('Z', { exact: true })).toBeVisible();
  });

  it('cocher ou décocher est transmis', async () => {
    const { root, toggles } = await setup(INSURERS, ['axa']);
    await root.getByRole('checkbox', { name: 'AXA' }).click();
    await root.getByRole('checkbox', { name: /Zephir/ }).click();
    expect(toggles).toEqual([
      { insurerId: 'axa', checked: false },
      { insurerId: 'zephir', checked: true },
    ]);
  });

  it('aucun extranet disponible', async () => {
    const { root } = await setup([]);
    await expect.element(root.getByText(/Aucun extranet n'est disponible pour ce produit/)).toBeVisible();
  });
});
