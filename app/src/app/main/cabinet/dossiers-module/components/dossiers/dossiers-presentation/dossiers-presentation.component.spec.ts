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
  it('doit proposer le lien de création de dossier', async () => {
    // étant donné
    const { root } = await setup();

    // alors
    await expect.element(root.getByRole('link', { name: /Nouveau dossier/ })).toHaveAttribute('href', '/espace/dossiers/nouveau');
  });

  it('doit afficher une ligne par dossier, avec le lien vers la fiche, et « Reprendre » pour un brouillon', async () => {
    // étant donné
    const { root } = await setup({ rows: [row('d1', 'AUTO-0001', 'complet'), row('d2', 'AUTO-0002', 'brouillon')] });

    // alors
    await expect.element(root.getByRole('link', { name: 'AUTO-0001' })).toHaveAttribute('href', '/espace/dossiers/d1');
    await expect.element(root.getByRole('link', { name: 'AUTO-0002' })).toHaveAttribute('href', '/espace/dossiers/d2');
    const resume = root.getByRole('link', { name: 'Reprendre' });
    expect(resume.elements()).toHaveLength(1);
    await expect.element(resume).toHaveAttribute('href', '/espace/dossiers/d2/brouillon');
    await expect.element(root.getByText('Léa Martin').first()).toBeVisible();
  });

  it('doit afficher le chargement tant que la liste n’est pas chargée', async () => {
    // étant donné
    const loading = await setup({ loaded: false });

    // alors
    await expect.element(loading.root.getByText('Chargement des dossiers…')).toBeVisible();
  });

  it('doit indiquer une liste vide quand il n’y a encore aucun dossier', async () => {
    // étant donné
    const empty = await setup({ filter: { ...DEFAULT_FILTER, mine: false } });

    // alors
    await expect.element(empty.root.getByText(/Aucun dossier pour le moment/)).toBeVisible();
  });

  it('doit indiquer qu’aucun dossier ne correspond quand des filtres sont posés', async () => {
    // étant donné
    const filtered = await setup({ filter: { ...DEFAULT_FILTER, query: 'dupont' } });

    // alors
    await expect.element(filtered.root.getByText('Aucun dossier ne correspond à ces filtres.')).toBeVisible();
  });

  it('doit transmettre chaque saisie de la recherche, et la vider quand le courtier appuie sur Échap', async () => {
    // étant donné
    const { root, changes } = await setup();
    const search = root.getByRole('searchbox', { name: 'Rechercher' });

    // quand
    await search.fill('AUTO-12');

    // alors
    expect(changes.at(-1)).toEqual({ query: 'AUTO-12' });

    // quand
    await search.click();
    await search.element().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    // alors
    expect(changes.at(-1)).toEqual({ query: '' });
  });

  it('doit transmettre « Mes dossiers » et le statut quand le courtier les change', async () => {
    // étant donné
    const { root, changes } = await setup();

    // quand
    await root.getByRole('switch', { name: 'Mes dossiers' }).click();

    // alors
    expect(changes.at(-1)).toEqual({ mine: false });

    // quand
    await root.getByRole('combobox', { name: 'Statut' }).click();
    await page.getByRole('option', { name: 'Complet' }).click();

    // alors
    expect(changes.at(-1)).toEqual({ status: 'complet' });
  });

  it('doit désactiver le choix du courtier quand « Mes dossiers » est actif', async () => {
    // étant donné
    const { root } = await setup({ filter: { ...DEFAULT_FILTER, mine: true } });

    // alors
    await expect.element(root.getByRole('combobox', { name: 'Courtier' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('doit ne pas proposer « Réinitialiser les filtres » avec le filtre par défaut', async () => {
    // étant donné
    const byDefault = await setup();

    // alors
    await expect.element(byDefault.root.getByRole('button', { name: 'Réinitialiser les filtres' })).not.toBeInTheDocument();
  });

  it('doit demander la réinitialisation quand le courtier clique « Réinitialiser les filtres » hors filtre par défaut', async () => {
    // étant donné
    const changed = await setup({ filter: { ...DEFAULT_FILTER, productId: 'auto' } });

    // quand
    await changed.root.getByRole('button', { name: 'Réinitialiser les filtres' }).click();

    // alors
    expect(changed.resets()).toBe(1);
  });

  it('doit signaler une recherche avancée en cours', async () => {
    // étant donné
    const searching = await setup({ searching: true });

    // alors
    await expect.element(searching.root.getByText('Recherche…')).toBeVisible();
  });

  it('doit signaler une recherche avancée indisponible', async () => {
    // étant donné
    const down = await setup({ searchUnavailable: true });

    // alors
    await expect.element(down.root.getByText(/Recherche avancée indisponible/)).toBeVisible();
  });

  it("doit l'indiquer en bas de liste quand d'autres dossiers restent à charger", async () => {
    // étant donné
    const { root } = await setup({ rows: [row('d1', 'AUTO-0001', 'complet')], hasMore: true });

    // alors
    await expect.element(root.getByText('Chargement de la suite…')).toBeInTheDocument();
  });
});
