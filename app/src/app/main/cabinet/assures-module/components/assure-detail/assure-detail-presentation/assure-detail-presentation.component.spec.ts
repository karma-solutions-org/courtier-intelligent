import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { Assure, AssureDocument, Dossier } from '@shared';
import { page } from 'vitest/browser';
import { AssureDetailPresentationComponent } from './assure-detail-presentation.component';

const at = (iso: string) => ({ toMillis: () => new Date(iso).getTime() });

const LEA = {
  id: 'a1',
  type: 'particulier',
  civilite: 'Mme',
  firstName: 'Léa',
  lastName: 'Martin',
  birthDate: '1985-04-12',
  email: 'lea@b.fr',
  phone: '0612345678',
  address: { street: '1 rue Neuve', postalCode: '69001', city: 'Lyon' },
  createdAt: at('2026-03-02T10:00:00'),
} as unknown as Assure;

const dossier = (id: string, status: Dossier['status'], reference = '') =>
  ({ id, status, reference, productId: 'auto', createdAt: at('2026-11-05T10:00:00') }) as unknown as Dossier;

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
  // L'onglet choisi est reporté dans l'URL : sans intérêt ici.
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(AssureDetailPresentationComponent);
  for (const [name, value] of Object.entries({ assure: LEA, loaded: true, ...inputs })) fixture.componentRef.setInput(name, value);
  const events: unknown[] = [];
  const c = fixture.componentInstance;
  c.editStarted.subscribe(() => events.push(['edit']));
  c.editCancelled.subscribe(() => events.push(['cancel']));
  c.confirmingDeleteChanged.subscribe(v => events.push(['confirmDelete', v]));
  c.deleteRequested.subscribe(v => events.push(['delete', v]));
  c.documentOpened.subscribe(v => events.push(['open', v.id]));
  await fixture.whenStable();
  return { fixture, root: page.elementLocator(fixture.nativeElement), events };
}

describe('AssureDetailPresentationComponent', () => {
  it('doit afficher la carte d’identité (initiales, nom, type, coordonnées) et un nouveau dossier pour ce client', async () => {
    // étant donné
    const { root } = await setup();

    // alors
    await expect.element(root.getByRole('link', { name: /Retour aux clients/ })).toHaveAttribute('href', '/espace/clients');
    await expect.element(root.getByText('LM', { exact: true })).toBeVisible();
    await expect.element(root.getByRole('heading', { name: 'Léa Martin' })).toBeVisible();
    await expect.element(root.getByText('Particulier')).toBeVisible();
    await expect.element(root.getByText('lea@b.fr').first()).toBeVisible();
    await expect.element(root.getByRole('link', { name: /Nouveau dossier/ })).toHaveAttribute('href', '/espace/dossiers/nouveau?assure=a1');
  });

  it('doit afficher un professionnel sous sa raison sociale, société en tête des détails', async () => {
    // étant donné
    const { root } = await setup({ assure: { ...LEA, type: 'pro', companyName: 'ACME SAS', siret: '12345678901234' } });

    // alors
    await expect.element(root.getByRole('heading', { name: 'ACME SAS' })).toBeVisible();
    const terms = root.getByRole('term').elements().map(dt => dt.textContent?.trim());
    expect(terms.slice(0, 2)).toEqual(['Raison sociale', 'SIRET']);
  });

  it('doit afficher les compteurs et les détails en lecture (date au format français, « — » si vide)', async () => {
    // étant donné
    const { root } = await setup({
      assure: { ...LEA, phone: '' },
      dossiers: [dossier('d1', 'tarification'), dossier('d2', 'souscrit'), dossier('d3', 'refuse')],
    });

    // alors
    await expect.element(root.getByText('02/03/2026')).toBeVisible();
    await expect.element(root.getByText('12/04/1985')).toBeVisible();
    const stats = root
      .getByText(/^(Dossiers|En cours|Souscrits)$/)
      .elements()
      .map(label => label.nextElementSibling?.textContent);
    expect(stats).toEqual(['3', '1', '1']);
    const phone = root.getByRole('term').elements().find(dt => dt.textContent === 'Téléphone');
    expect(phone?.nextElementSibling?.textContent).toBe('—');
  });

  it('doit demander l’édition quand le courtier clique « Modifier la fiche »', async () => {
    // étant donné
    const reading = await setup();

    // quand
    await reading.root.getByRole('button', { name: /Modifier la fiche/ }).click();

    // alors
    expect(reading.events).toEqual([['edit']]);
  });

  it('doit afficher le formulaire en édition, qui peut être annulé', async () => {
    // étant donné
    const editing = await setup({ editing: true });

    // alors
    await expect.element(editing.root.getByRole('button', { name: /Modifier la fiche/ })).toBeDisabled();
    await expect.element(editing.root.getByRole('heading', { name: 'Modifier la fiche' })).toBeVisible();
    expect(editing.fixture.componentInstance.hasUnsavedChanges()).toBe(false);

    // quand
    await editing.root.getByRole('button', { name: 'Annuler' }).click();

    // alors
    expect(editing.events).toEqual([['cancel']]);
  });

  describe('suppression', () => {
    it('doit être réservée à l’administrateur', async () => {
      // étant donné
      const { root } = await setup({ isAdmin: false });

      // alors
      await expect.element(root.getByRole('button', { name: /Supprimer le client/ })).not.toBeInTheDocument();
    });

    it('doit demander confirmation quand l’administrateur clique « Supprimer le client »', async () => {
      // étant donné
      const first = await setup({ isAdmin: true });

      // quand
      await first.root.getByRole('button', { name: /Supprimer le client/ }).click();

      // alors
      expect(first.events).toEqual([['confirmDelete', true]]);
    });

    it('doit rappeler le nombre de dossiers emportés dans la confirmation, puis supprimer ou annuler', async () => {
      // étant donné
      const confirm = await setup({ isAdmin: true, confirmingDelete: true, dossiers: [dossier('d1', 'complet'), dossier('d2', 'brouillon')] });

      // alors
      await expect
        .element(confirm.root.getByText(/Mettre ce client et ses 2 dossier\(s\) dans la corbeille \? Ils pourront être restaurés\./))
        .toBeVisible();

      // quand
      await confirm.root.getByRole('button', { name: 'Supprimer', exact: true }).click();
      await confirm.root.getByRole('button', { name: 'Annuler' }).click();

      // alors
      expect(confirm.events).toEqual([['delete', 'a1'], ['confirmDelete', false]]);
    });

    it('doit afficher un message simple sans dossier et bloquer le bouton pendant la suppression', async () => {
      // étant donné
      const { root } = await setup({ isAdmin: true, confirmingDelete: true, isPending: true });

      // alors
      await expect.element(root.getByText(/Mettre ce client dans la corbeille \? Il pourra être restauré\./)).toBeVisible();
      await expect.element(root.getByRole('button', { name: 'Supprimer', exact: true })).toBeDisabled();
    });
  });

  it("doit afficher l'erreur hors édition", async () => {
    // étant donné
    const { root } = await setup({ error: 'Suppression impossible.' });

    // alors
    await expect.element(root.getByRole('alert')).toHaveTextContent('Suppression impossible.');
  });

  it('doit proposer de reprendre un brouillon et d’ouvrir les autres dossiers dans l’onglet dossiers', async () => {
    // étant donné
    const { root } = await setup({ dossiers: [dossier('d1', 'complet', 'AUTO-0001'), dossier('d2', 'brouillon')] });

    // quand
    await root.getByRole('tab', { name: 'Dossiers (2)' }).click();

    // alors
    await expect.element(root.getByText('AUTO-0001')).toBeVisible();
    await expect.element(root.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute('href', '/espace/dossiers/d1');
    await expect.element(root.getByRole('link', { name: 'Reprendre' })).toHaveAttribute('href', '/espace/dossiers/d2/brouillon');
  });

  it('doit signaler un onglet dossiers vide', async () => {
    // étant donné
    const { root } = await setup();

    // quand
    await root.getByRole('tab', { name: 'Dossiers (0)' }).click();

    // alors
    await expect.element(root.getByText(/Aucun dossier pour ce client/)).toBeVisible();
  });

  it('doit afficher le type et le nom du fichier de chaque pièce, et l’ouvrir', async () => {
    // étant donné
    const documents = [{ id: 'p1', type: 'cin', fileName: 'cin.pdf', createdAt: at('2026-11-05T10:00:00') }] as unknown as AssureDocument[];
    const { root, events } = await setup({ documents });

    // quand
    await root.getByRole('tab', { name: 'Pièces (1)' }).click();

    // alors
    await expect.element(root.getByText("Carte d'identité (CIN) · cin.pdf")).toBeVisible();

    // quand
    await root.getByRole('button', { name: 'Ouvrir' }).click();

    // alors
    expect(events).toEqual([['open', 'p1']]);
  });

  it('doit signaler un client introuvable (chargé, mais absent)', async () => {
    // étant donné
    const { root } = await setup({ assure: null });

    // alors
    await expect.element(root.getByText('Client introuvable.')).toBeVisible();
  });
});
