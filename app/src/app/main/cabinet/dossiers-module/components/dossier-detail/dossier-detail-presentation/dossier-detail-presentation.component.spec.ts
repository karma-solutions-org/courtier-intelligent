import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { Assure, Dossier, Member, Product } from '@shared';
import { page } from 'vitest/browser';
import { DossierDetailPresentationComponent } from './dossier-detail-presentation.component';

const dossier = (overrides: Partial<Dossier> = {}) =>
  ({
    id: 'd1',
    reference: 'AUTO-2026-0042',
    status: 'tarification',
    productId: 'auto',
    assignedTo: 'u1',
    needAnalysis: { validatedAt: { toMillis: () => 1 } },
    createdAt: { toMillis: () => new Date('2026-11-05T10:00:00').getTime() },
    ...overrides,
  }) as unknown as Dossier;

const MEMBERS = [
  { id: 'u1', displayName: 'Léa', email: 'lea@b.fr' },
  { id: 'u2', displayName: '', email: 'paul@b.fr' },
] as unknown as Member[];

/**
 * La fiche est testée sur la vue « Historique » : les autres vues embarquent des conteneurs autonomes (tarification,
 * documents…) testés à part.
 */
async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
  const fixture = TestBed.createComponent(DossierDetailPresentationComponent);
  const all = {
    dossier: dossier(),
    assure: { type: 'particulier', firstName: 'Léa', lastName: 'Martin' } as unknown as Assure,
    product: { id: 'auto', name: 'Auto' } as Product,
    loaded: true,
    backUrl: '/espace/clients/cl1',
    selected: 'history',
    currentStage: 'pricing',
    activeMembers: MEMBERS,
    ...inputs,
  };
  for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
  const events: unknown[] = [];
  const c = fixture.componentInstance;
  c.selectedChanged.subscribe(v => events.push(['view', v]));
  c.assignRequested.subscribe(v => events.push(['assign', v]));
  c.closeRequested.subscribe(v => events.push(['close', v]));
  c.confirmingDeleteChanged.subscribe(v => events.push(['confirmDelete', v]));
  c.removeRequested.subscribe(v => events.push(['remove', v]));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), events };
}

describe('DossierDetailPresentationComponent', () => {
  it('doit afficher en en-tête la référence, le statut, le client, le produit, et le retour à l’espace client', async () => {
    // étant donné
    const { root } = await setup();

    // alors
    await expect.element(root.getByRole('heading', { name: 'AUTO-2026-0042' })).toBeVisible();
    await expect.element(root.getByText('Tarification').first()).toBeVisible();
    await expect.element(root.getByText(/Léa Martin · Auto ·/)).toBeVisible();
    await expect.element(root.getByRole('link', { name: /Retour à l'espace client/ })).toHaveAttribute('href', '/espace/clients/cl1');
  });

  describe('étant donné la frise des étapes', () => {
    const step = (root: Awaited<ReturnType<typeof setup>>['root'], label: string) =>
      root.getByRole('list', { name: 'Étapes du dossier' }).getByRole('button', { name: new RegExp(label) });

    it('doit ouvrir les étapes déjà atteintes, pas les suivantes', async () => {
      // étant donné
      const { root } = await setup();

      // alors
      await expect.element(step(root, 'Informations')).toBeEnabled();
      await expect.element(step(root, 'Couverture')).toBeEnabled();
      await expect.element(step(root, 'Tarification')).toBeEnabled();
      await expect.element(step(root, 'Comparatif')).toBeEnabled();
      await expect.element(step(root, 'Proposition')).toBeDisabled();
    });

    it('doit ne donner accès qu’aux informations pour un brouillon', async () => {
      // étant donné
      const { root } = await setup({ dossier: dossier({ status: 'brouillon', needAnalysis: null }) });

      // alors
      await expect.element(step(root, 'Informations')).toBeEnabled();
      await expect.element(step(root, 'Couverture')).toBeDisabled();
    });

    it('doit demander une étape quand le courtier la clique', async () => {
      // étant donné
      const { root, events } = await setup();

      // quand
      await step(root, 'Couverture').click();

      // alors
      expect(events).toEqual([['view', 'need']]);
    });
  });

  it("doit revenir à l'étape en cours quand le courtier referme « Historique »", async () => {
    // étant donné
    const { root, events } = await setup({ selected: 'history', currentStage: 'pricing' });

    // quand
    await root.getByRole('button', { name: /Historique/ }).click();

    // alors
    expect(events).toEqual([['view', 'pricing']]);
  });

  it('doit demander le changement du courtier en charge quand on en choisit un autre', async () => {
    // étant donné
    const { root, events } = await setup();

    // quand
    await root.getByRole('combobox', { name: 'Courtier en charge' }).click();
    await page.getByRole('option', { name: 'paul@b.fr' }).click();

    // alors
    expect(events).toEqual([['assign', 'u2']]);
  });

  it('doit demander le classement sans suite quand le courtier le choisit sur un dossier pas encore clos', async () => {
    // étant donné
    const { root, events } = await setup();

    // quand
    await root.getByRole('button', { name: /Classer sans suite/ }).click();

    // alors
    expect(events).toEqual([['close', { id: 'd1', reference: 'AUTO-2026-0042' }]]);
  });

  it('doit retirer le bouton de classement et rappeler le motif pour un dossier clos', async () => {
    // étant donné
    const { root } = await setup({
      dossier: dossier({ status: 'sans_suite', outcome: { motif: 'Client injoignable' } } as unknown as Partial<Dossier>),
    });

    // alors
    await expect.element(root.getByRole('button', { name: /Classer sans suite/ })).not.toBeInTheDocument();
    await expect.element(root.getByText(/Dossier classé sans suite : Client injoignable/)).toBeVisible();
  });

  it('doit ne proposer la suppression qu’à l’administrateur', async () => {
    // étant donné
    const { root } = await setup({ isAdmin: false });

    // alors
    await expect.element(root.getByRole('button', { name: /Supprimer le dossier/ })).not.toBeInTheDocument();
  });

  it('doit demander une confirmation quand l’administrateur clique « Supprimer le dossier »', async () => {
    // étant donné
    const first = await setup({ isAdmin: true });

    // quand
    await first.root.getByRole('button', { name: /Supprimer le dossier/ }).click();

    // alors
    expect(first.events).toEqual([['confirmDelete', true]]);
  });

  it('doit mettre à la corbeille ou annuler quand l’administrateur répond à la confirmation', async () => {
    // étant donné
    const confirm = await setup({ isAdmin: true, confirmingDelete: true });
    await expect.element(confirm.root.getByText(/Mettre ce dossier dans la corbeille \?/)).toBeVisible();

    // quand
    await confirm.root.getByRole('button', { name: 'Supprimer', exact: true }).click();
    await confirm.root.getByRole('button', { name: 'Annuler' }).click();

    // alors
    expect(confirm.events).toEqual([['remove', 'd1'], ['confirmDelete', false]]);
  });

  it('doit signaler un dossier déjà dans la corbeille, sans suppression ni classement', async () => {
    // étant donné
    const { root } = await setup({ isAdmin: true, dossier: dossier({ deletedAt: { toMillis: () => 1 } } as unknown as Partial<Dossier>) });

    // alors
    await expect.element(root.getByText(/Ce dossier est dans la corbeille/)).toBeVisible();
    await expect.element(root.getByRole('button', { name: /Supprimer le dossier/ })).not.toBeInTheDocument();
    await expect.element(root.getByRole('button', { name: /Classer sans suite/ })).not.toBeInTheDocument();
  });

  it('doit proposer de reprendre un brouillon', async () => {
    // étant donné
    const { root } = await setup({ dossier: dossier({ status: 'brouillon', needAnalysis: null }) });

    // alors
    await expect.element(root.getByRole('link', { name: 'Reprendre le brouillon' })).toHaveAttribute('href', '/espace/dossiers/d1/brouillon');
  });

  it("doit afficher l'erreur", async () => {
    // étant donné
    const { root } = await setup({ error: 'Enregistrement impossible.' });

    // alors
    await expect.element(root.getByRole('alert')).toHaveTextContent('Enregistrement impossible.');
  });
});
