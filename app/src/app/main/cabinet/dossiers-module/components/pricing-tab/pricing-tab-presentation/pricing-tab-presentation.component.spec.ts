import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { page } from 'vitest/browser';
import { Insurer } from '@shared';
import { PricingSummary } from '../../../store/pricing.store';
import { PricingTabPresentationComponent } from './pricing-tab-presentation.component';

/** « Tarifer sur tous les extranets » (phase 3) : le bouton et le bandeau d'avancement. */
function render(inputs: { canPrice?: boolean; extensionMissing?: boolean; launchableCount?: number; launchingAll?: boolean; summary?: PricingSummary | null; manualInsurers?: Insurer[]; productWithoutInsurer?: string | null; awaitingCoverage?: boolean }) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(PricingTabPresentationComponent);
  fixture.componentRef.setInput('loaded', true);
  fixture.componentRef.setInput('canPrice', inputs.canPrice ?? true);
  fixture.componentRef.setInput('extensionMissing', inputs.extensionMissing ?? false);
  fixture.componentRef.setInput('launchableCount', inputs.launchableCount ?? 0);
  fixture.componentRef.setInput('launchingAll', inputs.launchingAll ?? false);
  fixture.componentRef.setInput('productWithoutInsurer', inputs.productWithoutInsurer ?? null);
  fixture.componentRef.setInput('awaitingCoverage', inputs.awaitingCoverage ?? false);
  fixture.componentRef.setInput('manualInsurers', inputs.manualInsurers ?? []);
  fixture.componentRef.setInput('summary', inputs.summary ?? null);
  const launchAll = vi.fn();
  fixture.componentInstance.launchAll.subscribe(launchAll);
  fixture.detectChanges();
  return { root: page.elementLocator(fixture.nativeElement), launchAll };
}

const BUTTON = { name: /Tarifer sur tous les extranets/ };

describe('PricingTabPresentationComponent', () => {
  it('doit proposer de tarifer partout dès 2 assureurs à lancer, avec leur nombre, et lancer quand le courtier clique', async () => {
    // étant donné
    const { root, launchAll } = render({ launchableCount: 3 });

    // alors
    const button = root.getByRole('button', BUTTON);
    await expect.element(button).toBeVisible();
    expect(button.element().textContent).toContain('Tarifer sur tous les extranets (3)');

    // quand
    await button.click();

    // alors
    expect(launchAll).toHaveBeenCalledOnce();
  });

  it.each([
    ['un seul assureur à lancer', { launchableCount: 1 }],
    ['extension absente', { launchableCount: 3, extensionMissing: true }],
    ['couverture pas encore validée', { launchableCount: 3, canPrice: false }],
  ])('doit ne pas proposer le bouton : %s', async (_case, inputs) => {
    // étant donné
    const { root } = render(inputs);

    // alors
    await expect.element(root.getByRole('button', BUTTON)).not.toBeInTheDocument();
  });

  it('doit griser le bouton pendant le lancement', async () => {
    // étant donné
    const { root } = render({ launchableCount: 3, launchingAll: true });

    // alors
    await expect.element(root.getByRole('button', BUTTON)).toBeDisabled();
  });

  it("doit alerter quand aucun extranet n'est coché pour le produit, en laissant la saisie à la main", async () => {
    // étant donné
    const { root } = render({ productWithoutInsurer: 'Habitation', manualInsurers: [{ id: 'beta', name: 'Beta' } as Insurer] });

    // alors
    await expect.element(root.getByRole('alert').getByText(/Aucun extranet n'est coché pour le produit Habitation/)).toBeVisible();
    await expect.element(root.getByRole('button', { name: /Saisir le devis d'un autre assureur/ })).toBeVisible();
  });

  it.each([
    ['couverture pas encore validée', { canPrice: false, awaitingCoverage: true }, true],
    ['tarification terminée', { canPrice: false }, false],
  ])("doit n'alerter que si le dossier reste à tarifer : %s", async (_case, inputs, alerted) => {
    // étant donné
    const { root } = render({ ...inputs, productWithoutInsurer: 'Habitation' });

    // alors
    await expect.element(root.getByRole('status')).toBeVisible();
    expect(root.getByRole('alert').elements()).toHaveLength(alerted ? 1 : 0);
  });

  it.each([
    ['couverture pas encore validée', { canPrice: false, manualInsurers: [{ id: 'beta', name: 'Beta' } as Insurer] }],
    ['aucun autre assureur pour ce produit', { manualInsurers: [] }],
  ])("doit ne pas proposer la saisie du devis d'un autre assureur : %s", async (_case, inputs) => {
    // étant donné
    const { root } = render(inputs);

    // alors
    await expect.element(root.getByRole('button', { name: /Saisir le devis d'un autre assureur/ })).not.toBeInTheDocument();
  });

  it("doit afficher l'avancement : tarifs obtenus sur le total, et le détail non nul", async () => {
    // étant donné
    const { root } = render({
      summary: { total: 3, obtained: 2, toReview: 2, inProgress: 1, needsAction: 0, failed: 0 },
    });

    // alors
    const status = root.getByRole('status');
    await expect.element(status).toBeVisible();
    const text = status.element().textContent ?? '';
    expect(text).toContain('2/3 tarifs obtenus');
    expect(text).toContain('2 à vérifier · 1 en cours');
    expect(text).not.toContain('échec');
  });

  it("doit ne pas afficher de bandeau d'avancement quand rien n'est lancé", async () => {
    // étant donné
    const { root } = render({ summary: null });

    // alors
    await expect.element(root.getByText(/tarifs? obtenus?/)).not.toBeInTheDocument();
  });
});
