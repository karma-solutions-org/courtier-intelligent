import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { Dossier } from '@shared';
import { page } from 'vitest/browser';
import { DEFAULT_FILTER, DossierFilter } from '../../../util/dossiers.utils';
import { DossierRow, DossiersPresentationComponent } from './dossiers-presentation.component';

const row = (id: string, reference: string, status: Dossier['status']): DossierRow => ({
  dossier: { id, reference, status, createdAt: { toMillis: () => new Date('2026-11-05T10:00:00').getTime() } } as unknown as Dossier,
  assureName: 'Léa Martin',
  productName: 'Auto',
  courtierName: 'Paul',
});

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
  const fixture = TestBed.createComponent(DossiersPresentationComponent);
  const all = {
    filter: DEFAULT_FILTER,
    loaded: true,
    createUrl: '/espace/dossiers/nouveau',
    baseUrl: '/espace/dossiers',
    products: [{ id: 'auto', label: 'Auto' }],
    courtiers: [{ id: 'u2', label: 'Paul' }],
    ...inputs,
  };
  for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
  const changes: Partial<DossierFilter>[] = [];
  let resets = 0;
  fixture.componentInstance.filterChanged.subscribe(change => changes.push(change));
  fixture.componentInstance.filterReset.subscribe(() => resets++);
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), changes, resets: () => resets };
}

describe('DossiersPresentationComponent', () => {
  it('lien de création de dossier', async () => {
    const { root } = await setup();
    await expect.element(root.getByRole('link', { name: /Nouveau dossier/ })).toHaveAttribute('href', '/espace/dossiers/nouveau');
  });

  it('une ligne par dossier : lien vers la fiche, et « Reprendre » pour un brouillon', async () => {
    const { root } = await setup({ rows: [row('d1', 'AUTO-0001', 'complet'), row('d2', 'AUTO-0002', 'brouillon')] });

    await expect.element(root.getByRole('link', { name: 'AUTO-0001' })).toHaveAttribute('href', '/espace/dossiers/d1');
    await expect.element(root.getByRole('link', { name: 'AUTO-0002' })).toHaveAttribute('href', '/espace/dossiers/d2');
    const resume = root.getByRole('link', { name: 'Reprendre' });
    expect(resume.elements()).toHaveLength(1);
    await expect.element(resume).toHaveAttribute('href', '/espace/dossiers/d2/brouillon');
    await expect.element(root.getByText('Léa Martin').first()).toBeVisible();
  });

  it('chargement, liste vide, ou aucun résultat pour ces filtres', async () => {
    const loading = await setup({ loaded: false });
    await expect.element(loading.root.getByText('Chargement des dossiers…')).toBeVisible();

    TestBed.resetTestingModule();
    const empty = await setup({ filter: { ...DEFAULT_FILTER, mine: false } });
    await expect.element(empty.root.getByText(/Aucun dossier pour le moment/)).toBeVisible();

    TestBed.resetTestingModule();
    const filtered = await setup({ filter: { ...DEFAULT_FILTER, query: 'dupont' } });
    await expect.element(filtered.root.getByText('Aucun dossier ne correspond à ces filtres.')).toBeVisible();
  });

  describe('filtres', () => {
    it('recherche : chaque saisie est transmise, Échap la vide', async () => {
      const { root, changes } = await setup();
      const search = root.getByRole('searchbox', { name: 'Rechercher' });
      await search.fill('AUTO-12');
      expect(changes.at(-1)).toEqual({ query: 'AUTO-12' });

      await search.click();
      await search.element().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(changes.at(-1)).toEqual({ query: '' });
    });

    it('« Mes dossiers » et le statut', async () => {
      const { root, changes } = await setup();
      await root.getByRole('switch', { name: 'Mes dossiers' }).click();
      expect(changes.at(-1)).toEqual({ mine: false });

      await root.getByRole('combobox', { name: 'Statut' }).click();
      await page.getByRole('option', { name: 'Complet' }).click();
      expect(changes.at(-1)).toEqual({ status: 'complet' });
    });

    it('« Mes dossiers » actif : le choix du courtier est désactivé', async () => {
      const { root } = await setup({ filter: { ...DEFAULT_FILTER, mine: true } });
      await expect.element(root.getByRole('combobox', { name: 'Courtier' })).toHaveAttribute('aria-disabled', 'true');
    });

    it('« Réinitialiser les filtres » seulement hors filtre par défaut', async () => {
      const byDefault = await setup();
      await expect.element(byDefault.root.getByRole('button', { name: 'Réinitialiser les filtres' })).not.toBeInTheDocument();

      TestBed.resetTestingModule();
      const changed = await setup({ filter: { ...DEFAULT_FILTER, productId: 'auto' } });
      await changed.root.getByRole('button', { name: 'Réinitialiser les filtres' }).click();
      expect(changed.resets()).toBe(1);
    });
  });

  it('recherche avancée en cours ou indisponible : signalée', async () => {
    const searching = await setup({ searching: true });
    await expect.element(searching.root.getByText('Recherche…')).toBeVisible();

    TestBed.resetTestingModule();
    const down = await setup({ searchUnavailable: true });
    await expect.element(down.root.getByText(/Recherche avancée indisponible/)).toBeVisible();
  });

  it("d'autres dossiers à charger : l'indique en bas de liste", async () => {
    const { root } = await setup({ rows: [row('d1', 'AUTO-0001', 'complet')], hasMore: true });
    await expect.element(root.getByText('Chargement de la suite…')).toBeInTheDocument();
  });
});
