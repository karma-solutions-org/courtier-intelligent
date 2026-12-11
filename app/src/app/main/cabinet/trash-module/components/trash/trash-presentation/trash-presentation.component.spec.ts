import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { page } from 'vitest/browser';
import { TrashGroup, TrashRow } from '../../../models/trash.model';
import { TrashPresentationComponent } from './trash-presentation.component';

const row = (id: string, title: string, overrides: Partial<TrashRow> = {}): TrashRow => ({
  kind: 'assure',
  id,
  title,
  detail: 'Particulier',
  deletedAt: { toMillis: () => new Date('2026-11-05T10:00:00').getTime() } as TrashRow['deletedAt'],
  blocked: null,
  protected: false,
  ...overrides,
});

const group = (overrides: Partial<TrashGroup> = {}): TrashGroup => ({
  kind: 'assure',
  title: 'Clients',
  rows: [],
  empty: 'Aucun client dans la corbeille.',
  hasMore: false,
  loading: false,
  loadingMore: false,
  loadedCount: 0,
  ...overrides,
});

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(TrashPresentationComponent);
  const all = { groups: [group()], query: '', kind: 'all', period: 0, hasFilters: false, ...inputs };
  for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
  const events: unknown[] = [];
  const c = fixture.componentInstance;
  c.queryChanged.subscribe(v => events.push(['query', v]));
  c.kindChanged.subscribe(v => events.push(['kind', v]));
  c.periodChanged.subscribe(v => events.push(['period', v]));
  c.filtersCleared.subscribe(() => events.push(['cleared']));
  c.confirmingChanged.subscribe(v => events.push(['confirming', v]));
  c.restoreRequested.subscribe(v => events.push(['restore', v.id]));
  c.deleteRequested.subscribe(v => events.push(['delete', v.id]));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), events };
}

describe('TrashPresentationComponent', () => {
  it('un groupe par type : titre avec total (« + » s’il en reste), titre et date de suppression de chaque élément', async () => {
    const { root } = await setup({ groups: [group({ rows: [row('a1', 'Léa Martin')], hasMore: true })] });
    await expect.element(root.getByRole('heading', { name: 'Clients (1+)' })).toBeVisible();
    await expect.element(root.getByText('Léa Martin')).toBeVisible();
    await expect.element(root.getByText(/Particulier · Supprimé le 05\/11\/2026 à 10:00/)).toBeVisible();
    await expect.element(root.getByText('Chargement de la suite…')).toBeInTheDocument();
  });

  it('groupe vide : son message, ou « aucun élément » quand des filtres sont actifs ; chargement en cours', async () => {
    const empty = await setup();
    await expect.element(empty.root.getByText('Aucun client dans la corbeille.')).toBeVisible();

    TestBed.resetTestingModule();
    const filtered = await setup({ hasFilters: true });
    await expect.element(filtered.root.getByText('Aucun élément ne correspond aux filtres.')).toBeVisible();

    TestBed.resetTestingModule();
    const loading = await setup({ groups: [group({ loading: true })] });
    await expect.element(loading.root.getByRole('status')).toHaveTextContent('Chargement…');
  });

  describe('filtres', () => {
    it('recherche (Échap la vide), type et période', async () => {
      const { root, events } = await setup();
      const search = root.getByRole('searchbox', { name: 'Rechercher' });
      await search.fill('martin');
      expect(events.at(-1)).toEqual(['query', 'martin']);
      await search.element().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(events.at(-1)).toEqual(['query', '']);

      await root.getByRole('combobox', { name: 'Afficher' }).click();
      await page.getByRole('option', { name: 'Dossiers' }).click();
      expect(events.at(-1)).toEqual(['kind', 'dossier']);

      await root.getByRole('combobox', { name: 'Supprimé' }).click();
      await page.getByRole('option', { name: 'Ces 7 derniers jours' }).click();
      expect(events.at(-1)).toEqual(['period', 7]);
    });

    it('« Effacer les filtres » seulement si un filtre est actif', async () => {
      const none = await setup();
      await expect.element(none.root.getByRole('button', { name: /Effacer les filtres/ })).not.toBeInTheDocument();

      TestBed.resetTestingModule();
      const some = await setup({ hasFilters: true });
      await some.root.getByRole('button', { name: /Effacer les filtres/ }).click();
      expect(some.events).toEqual([['cleared']]);
    });
  });

  it('bandeaux : erreur de lecture, recherche avancée indisponible', async () => {
    const { root } = await setup({ loadError: 'Lecture impossible.', searchUnavailable: true });
    await expect.element(root.getByRole('alert')).toHaveTextContent('error_outlineLecture impossible.');
    await expect.element(root.getByText(/Recherche avancée indisponible/)).toBeVisible();
  });

  describe('actions sur un élément', () => {
    it('restaurer', async () => {
      const { root, events } = await setup({ groups: [group({ rows: [row('a1', 'Léa Martin')] })] });
      await root.getByRole('button', { name: 'Restaurer Léa Martin' }).click();
      expect(events).toEqual([['restore', 'a1']]);
    });

    it('restauration bloquée (raison affichée), ou tout bloqué pendant une opération', async () => {
      const blocked = await setup({ groups: [group({ rows: [row('d1', 'AUTO-0001', { blocked: 'Restaurez d’abord le client.' })] })] });
      await expect.element(blocked.root.getByText('Restaurez d’abord le client.')).toBeVisible();
      await expect.element(blocked.root.getByRole('button', { name: 'Restaurer AUTO-0001' })).toBeDisabled();

      TestBed.resetTestingModule();
      const busy = await setup({ busy: true, groups: [group({ rows: [row('a1', 'Léa Martin')] })] });
      await expect.element(busy.root.getByRole('button', { name: 'Restaurer Léa Martin' })).toBeDisabled();
      await expect.element(busy.root.getByRole('button', { name: 'Supprimer définitivement Léa Martin' })).toBeDisabled();
    });

    it('proposition envoyée : conservé, pas de suppression définitive', async () => {
      const { root } = await setup({ groups: [group({ rows: [row('d1', 'AUTO-0001', { protected: true })] })] });
      await expect.element(root.getByText(/Proposition envoyée : conservé/)).toBeVisible();
      await expect.element(root.getByRole('button', { name: 'Supprimer définitivement AUTO-0001' })).not.toBeInTheDocument();
    });

    it('suppression définitive : demandée, puis confirmée en ligne avec le focus sur « Annuler »', async () => {
      const ask = await setup({ groups: [group({ rows: [row('a1', 'Léa Martin')] })] });
      await ask.root.getByRole('button', { name: 'Supprimer définitivement Léa Martin' }).click();
      expect(ask.events).toEqual([['confirming', 'a1']]);

      TestBed.resetTestingModule();
      const confirm = await setup({ confirming: 'a1', groups: [group({ rows: [row('a1', 'Léa Martin')] })] });
      await expect.element(confirm.root.getByText(/Supprimer définitivement « Léa Martin » \? Action irréversible\./)).toBeVisible();
      const cancel = confirm.root.getByRole('button', { name: 'Annuler la suppression définitive de Léa Martin' });
      await expect.element(cancel).toHaveFocus();
      await confirm.root.getByRole('button', { name: 'Confirmer la suppression définitive de Léa Martin' }).click();
      await cancel.click();
      expect(confirm.events).toEqual([['delete', 'a1'], ['confirming', null]]);
    });
  });
});
