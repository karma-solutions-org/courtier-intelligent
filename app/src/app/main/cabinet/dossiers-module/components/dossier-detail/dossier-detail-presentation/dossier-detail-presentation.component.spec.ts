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
  it('en-tête : référence, statut, client, produit, et retour à l’espace client', async () => {
    const { root } = await setup();
    await expect.element(root.getByRole('heading', { name: 'AUTO-2026-0042' })).toBeVisible();
    await expect.element(root.getByText('Tarification').first()).toBeVisible();
    await expect.element(root.getByText(/Léa Martin · Auto ·/)).toBeVisible();
    await expect.element(root.getByRole('link', { name: /Retour à l'espace client/ })).toHaveAttribute('href', '/espace/clients/cl1');
  });

  describe('frise des étapes', () => {
    const step = (root: Awaited<ReturnType<typeof setup>>['root'], label: string) =>
      root.getByRole('list', { name: 'Étapes du dossier' }).getByRole('button', { name: new RegExp(label) });

    it('ouvre les étapes déjà atteintes, pas les suivantes', async () => {
      const { root } = await setup();
      await expect.element(step(root, 'Informations')).toBeEnabled();
      await expect.element(step(root, 'Couverture')).toBeEnabled();
      await expect.element(step(root, 'Tarification')).toBeEnabled();
      await expect.element(step(root, 'Comparatif')).toBeEnabled();
      await expect.element(step(root, 'Proposition')).toBeDisabled();
    });

    it('un brouillon ne donne accès qu’aux informations', async () => {
      const { root } = await setup({ dossier: dossier({ status: 'brouillon', needAnalysis: null }) });
      await expect.element(step(root, 'Informations')).toBeEnabled();
      await expect.element(step(root, 'Couverture')).toBeDisabled();
    });

    it('cliquer une étape la demande', async () => {
      const { root, events } = await setup();
      await step(root, 'Couverture').click();
      expect(events).toEqual([['view', 'need']]);
    });
  });

  it("« Historique » se referme sur l'étape en cours", async () => {
    const { root, events } = await setup({ selected: 'history', currentStage: 'pricing' });
    await root.getByRole('button', { name: /Historique/ }).click();
    expect(events).toEqual([['view', 'pricing']]);
  });

  it('change le courtier en charge', async () => {
    const { root, events } = await setup();
    await root.getByRole('combobox', { name: 'Courtier en charge' }).click();
    await page.getByRole('option', { name: 'paul@b.fr' }).click();
    expect(events).toEqual([['assign', 'u2']]);
  });

  describe('classement sans suite', () => {
    it('possible tant que le dossier n’est pas clos', async () => {
      const { root, events } = await setup();
      await root.getByRole('button', { name: /Classer sans suite/ }).click();
      expect(events).toEqual([['close', { id: 'd1', reference: 'AUTO-2026-0042' }]]);
    });

    it('dossier clos : plus de bouton, et le motif est rappelé', async () => {
      const { root } = await setup({
        dossier: dossier({ status: 'sans_suite', outcome: { motif: 'Client injoignable' } } as unknown as Partial<Dossier>),
      });
      await expect.element(root.getByRole('button', { name: /Classer sans suite/ })).not.toBeInTheDocument();
      await expect.element(root.getByText(/Dossier classé sans suite : Client injoignable/)).toBeVisible();
    });
  });

  describe('suppression', () => {
    it('réservée à l’administrateur', async () => {
      const { root } = await setup({ isAdmin: false });
      await expect.element(root.getByRole('button', { name: /Supprimer le dossier/ })).not.toBeInTheDocument();
    });

    it('demande une confirmation avant de mettre à la corbeille', async () => {
      const first = await setup({ isAdmin: true });
      await first.root.getByRole('button', { name: /Supprimer le dossier/ }).click();
      expect(first.events).toEqual([['confirmDelete', true]]);

      TestBed.resetTestingModule();
      const confirm = await setup({ isAdmin: true, confirmingDelete: true });
      await expect.element(confirm.root.getByText(/Mettre ce dossier dans la corbeille \?/)).toBeVisible();
      await confirm.root.getByRole('button', { name: 'Supprimer', exact: true }).click();
      await confirm.root.getByRole('button', { name: 'Annuler' }).click();
      expect(confirm.events).toEqual([['remove', 'd1'], ['confirmDelete', false]]);
    });

    it('dossier déjà dans la corbeille : signalé, ni suppression ni classement', async () => {
      const { root } = await setup({ isAdmin: true, dossier: dossier({ deletedAt: { toMillis: () => 1 } } as unknown as Partial<Dossier>) });
      await expect.element(root.getByText(/Ce dossier est dans la corbeille/)).toBeVisible();
      await expect.element(root.getByRole('button', { name: /Supprimer le dossier/ })).not.toBeInTheDocument();
      await expect.element(root.getByRole('button', { name: /Classer sans suite/ })).not.toBeInTheDocument();
    });
  });

  it('brouillon : propose de le reprendre', async () => {
    const { root } = await setup({ dossier: dossier({ status: 'brouillon', needAnalysis: null }) });
    await expect.element(root.getByRole('link', { name: 'Reprendre le brouillon' })).toHaveAttribute('href', '/espace/dossiers/d1/brouillon');
  });

  it("affiche l'erreur", async () => {
    const { root } = await setup({ error: 'Enregistrement impossible.' });
    await expect.element(root.getByRole('alert')).toHaveTextContent('Enregistrement impossible.');
  });
});
