import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { NoExtranetAlertPresentationComponent } from './no-extranet-alert-presentation.component';

function render(isAdmin: boolean) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
  const fixture = TestBed.createComponent(NoExtranetAlertPresentationComponent);
  fixture.componentRef.setInput('product', 'Habitation');
  fixture.componentRef.setInput('isAdmin', isAdmin);
  return page.elementLocator(fixture.nativeElement);
}

describe('NoExtranetAlertPresentationComponent', () => {
  it("doit nommer le produit et mener l'admin aux cases des extranets, dans Paramètres", async () => {
    // étant donné
    const root = render(true);

    // alors
    await expect.element(root.getByRole('alert').getByText(/Aucun extranet n'est coché pour le produit Habitation/)).toBeVisible();
    await expect
      .element(root.getByRole('link', { name: 'Choisir les extranets' }))
      .toHaveAttribute('href', '/espace/parametres?tab=2');
  });

  it("doit renvoyer un courtier vers son administrateur, sans lien vers les paramètres", async () => {
    // étant donné
    const root = render(false);

    // alors
    await expect.element(root.getByRole('alert').getByText(/Demandez à un administrateur/)).toBeVisible();
    await expect.element(root.getByRole('link')).not.toBeInTheDocument();
  });
});
