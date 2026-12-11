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
  it('carte d’identité : initiales, nom, type, coordonnées, et nouveau dossier pour ce client', async () => {
    const { root } = await setup();
    await expect.element(root.getByRole('link', { name: /Retour aux clients/ })).toHaveAttribute('href', '/espace/clients');
    await expect.element(root.getByText('LM', { exact: true })).toBeVisible();
    await expect.element(root.getByRole('heading', { name: 'Léa Martin' })).toBeVisible();
    await expect.element(root.getByText('Particulier')).toBeVisible();
    await expect.element(root.getByText('lea@b.fr').first()).toBeVisible();
    await expect.element(root.getByRole('link', { name: /Nouveau dossier/ })).toHaveAttribute('href', '/espace/dossiers/nouveau?assure=a1');
  });

  it('un professionnel est affiché sous sa raison sociale, société en tête des détails', async () => {
    const { root } = await setup({ assure: { ...LEA, type: 'pro', companyName: 'ACME SAS', siret: '12345678901234' } });
    await expect.element(root.getByRole('heading', { name: 'ACME SAS' })).toBeVisible();
    const terms = root.getByRole('term').elements().map(dt => dt.textContent?.trim());
    expect(terms.slice(0, 2)).toEqual(['Raison sociale', 'SIRET']);
  });

  it('informations : compteurs et détails en lecture (date au format français, « — » si vide)', async () => {
    const { root } = await setup({
      assure: { ...LEA, phone: '' },
      dossiers: [dossier('d1', 'tarification'), dossier('d2', 'souscrit'), dossier('d3', 'refuse')],
    });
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

  it('« Modifier la fiche » ouvre le formulaire, qui peut être annulé', async () => {
    const reading = await setup();
    await reading.root.getByRole('button', { name: /Modifier la fiche/ }).click();
    expect(reading.events).toEqual([['edit']]);

    TestBed.resetTestingModule();
    const editing = await setup({ editing: true });
    await expect.element(editing.root.getByRole('button', { name: /Modifier la fiche/ })).toBeDisabled();
    await expect.element(editing.root.getByRole('heading', { name: 'Modifier la fiche' })).toBeVisible();
    expect(editing.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    await editing.root.getByRole('button', { name: 'Annuler' }).click();
    expect(editing.events).toEqual([['cancel']]);
  });

  describe('suppression', () => {
    it('réservée à l’administrateur', async () => {
      const { root } = await setup({ isAdmin: false });
      await expect.element(root.getByRole('button', { name: /Supprimer le client/ })).not.toBeInTheDocument();
    });

    it('demande confirmation, en rappelant le nombre de dossiers emportés', async () => {
      const first = await setup({ isAdmin: true });
      await first.root.getByRole('button', { name: /Supprimer le client/ }).click();
      expect(first.events).toEqual([['confirmDelete', true]]);

      TestBed.resetTestingModule();
      const confirm = await setup({ isAdmin: true, confirmingDelete: true, dossiers: [dossier('d1', 'complet'), dossier('d2', 'brouillon')] });
      await expect
        .element(confirm.root.getByText(/Mettre ce client et ses 2 dossier\(s\) dans la corbeille \? Ils pourront être restaurés\./))
        .toBeVisible();
      await confirm.root.getByRole('button', { name: 'Supprimer', exact: true }).click();
      await confirm.root.getByRole('button', { name: 'Annuler' }).click();
      expect(confirm.events).toEqual([['delete', 'a1'], ['confirmDelete', false]]);
    });

    it('sans dossier : message simple ; bouton bloqué pendant la suppression', async () => {
      const { root } = await setup({ isAdmin: true, confirmingDelete: true, isPending: true });
      await expect.element(root.getByText(/Mettre ce client dans la corbeille \? Il pourra être restauré\./)).toBeVisible();
      await expect.element(root.getByRole('button', { name: 'Supprimer', exact: true })).toBeDisabled();
    });
  });

  it("affiche l'erreur hors édition", async () => {
    const { root } = await setup({ error: 'Suppression impossible.' });
    await expect.element(root.getByRole('alert')).toHaveTextContent('Suppression impossible.');
  });

  it('onglet dossiers : brouillon à reprendre, autres à ouvrir', async () => {
    const { root } = await setup({ dossiers: [dossier('d1', 'complet', 'AUTO-0001'), dossier('d2', 'brouillon')] });
    await root.getByRole('tab', { name: 'Dossiers (2)' }).click();
    await expect.element(root.getByText('AUTO-0001')).toBeVisible();
    await expect.element(root.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute('href', '/espace/dossiers/d1');
    await expect.element(root.getByRole('link', { name: 'Reprendre' })).toHaveAttribute('href', '/espace/dossiers/d2/brouillon');
  });

  it('onglet dossiers vide', async () => {
    const { root } = await setup();
    await root.getByRole('tab', { name: 'Dossiers (0)' }).click();
    await expect.element(root.getByText(/Aucun dossier pour ce client/)).toBeVisible();
  });

  it('onglet pièces : type, nom du fichier, et ouverture', async () => {
    const documents = [{ id: 'p1', type: 'cin', fileName: 'cin.pdf', createdAt: at('2026-11-05T10:00:00') }] as unknown as AssureDocument[];
    const { root, events } = await setup({ documents });
    await root.getByRole('tab', { name: 'Pièces (1)' }).click();
    await expect.element(root.getByText("Carte d'identité (CIN) · cin.pdf")).toBeVisible();
    await root.getByRole('button', { name: 'Ouvrir' }).click();
    expect(events).toEqual([['open', 'p1']]);
  });

  it('client introuvable (chargé, mais absent)', async () => {
    const { root } = await setup({ assure: null });
    await expect.element(root.getByText('Client introuvable.')).toBeVisible();
  });
});
