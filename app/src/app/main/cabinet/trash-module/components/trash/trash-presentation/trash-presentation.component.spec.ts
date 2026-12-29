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
  it('doit afficher un groupe par type : titre avec total (« + » s’il en reste), titre et date de suppression de chaque élément', async () => {
    // étant donné
    const { root } = await setup({ groups: [group({ rows: [row('a1', 'Léa Martin')], hasMore: true })] });

    // alors
    await expect.element(root.getByRole('heading', { name: 'Clients (1+)' })).toBeVisible();
    await expect.element(root.getByText('Léa Martin')).toBeVisible();
    await expect.element(root.getByText(/Particulier · Supprimé le 05\/11\/2026 à 10:00/)).toBeVisible();
    await expect.element(root.getByText('Chargement de la suite…')).toBeInTheDocument();
  });

  describe('étant donné un groupe vide', () => {
    it('doit afficher son message', async () => {
      // étant donné
      const empty = await setup();

      // alors
      await expect.element(empty.root.getByText('Aucun client dans la corbeille.')).toBeVisible();
    });

    it('doit afficher « aucun élément » quand des filtres sont actifs', async () => {
      // étant donné
      const filtered = await setup({ hasFilters: true });

      // alors
      await expect.element(filtered.root.getByText('Aucun élément ne correspond aux filtres.')).toBeVisible();
    });

    it('doit signaler le chargement en cours', async () => {
      // étant donné
      const loading = await setup({ groups: [group({ loading: true })] });

      // alors
      await expect.element(loading.root.getByRole('status')).toHaveTextContent('Chargement…');
    });
  });

  describe('filtres', () => {
    it('doit émettre la recherche (Échap la vide), le type et la période choisis', async () => {
      // étant donné
      const { root, events } = await setup();
      const search = root.getByRole('searchbox', { name: 'Rechercher' });

      // quand
      await search.fill('martin');

      // alors
      expect(events.at(-1)).toEqual(['query', 'martin']);

      // quand
      await search.element().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      // alors
      expect(events.at(-1)).toEqual(['query', '']);

      // quand
      await root.getByRole('combobox', { name: 'Afficher' }).click();
      await page.getByRole('option', { name: 'Dossiers' }).click();

      // alors
      expect(events.at(-1)).toEqual(['kind', 'dossier']);

      // quand
      await root.getByRole('combobox', { name: 'Supprimé' }).click();
      await page.getByRole('option', { name: 'Ces 7 derniers jours' }).click();

      // alors
      expect(events.at(-1)).toEqual(['period', 7]);
    });

    it('doit ne pas proposer « Effacer les filtres » quand aucun filtre n’est actif', async () => {
      // étant donné
      const none = await setup();

      // alors
      await expect.element(none.root.getByRole('button', { name: /Effacer les filtres/ })).not.toBeInTheDocument();
    });

    it('doit effacer les filtres quand un filtre est actif et que le courtier clique « Effacer les filtres »', async () => {
      // étant donné
      const some = await setup({ hasFilters: true });

      // quand
      await some.root.getByRole('button', { name: /Effacer les filtres/ }).click();

      // alors
      expect(some.events).toEqual([['cleared']]);
    });
  });

  it('doit afficher les bandeaux d’erreur de lecture et de recherche avancée indisponible', async () => {
    // étant donné
    const { root } = await setup({ loadError: 'Lecture impossible.', searchUnavailable: true });

    // alors
    await expect.element(root.getByRole('alert')).toHaveTextContent('error_outlineLecture impossible.');
    await expect.element(root.getByText(/Recherche avancée indisponible/)).toBeVisible();
  });

  describe('actions sur un élément', () => {
    it('doit demander la restauration quand le courtier clique « Restaurer »', async () => {
      // étant donné
      const { root, events } = await setup({ groups: [group({ rows: [row('a1', 'Léa Martin')] })] });

      // quand
      await root.getByRole('button', { name: 'Restaurer Léa Martin' }).click();

      // alors
      expect(events).toEqual([['restore', 'a1']]);
    });

    it('doit bloquer la restauration et en afficher la raison quand elle est impossible', async () => {
      // étant donné
      const blocked = await setup({ groups: [group({ rows: [row('d1', 'AUTO-0001', { blocked: 'Restaurez d’abord le client.' })] })] });

      // alors
      await expect.element(blocked.root.getByText('Restaurez d’abord le client.')).toBeVisible();
      await expect.element(blocked.root.getByRole('button', { name: 'Restaurer AUTO-0001' })).toBeDisabled();
    });

    it('doit tout bloquer pendant une opération', async () => {
      // étant donné
      const busy = await setup({ busy: true, groups: [group({ rows: [row('a1', 'Léa Martin')] })] });

      // alors
      await expect.element(busy.root.getByRole('button', { name: 'Restaurer Léa Martin' })).toBeDisabled();
      await expect.element(busy.root.getByRole('button', { name: 'Supprimer définitivement Léa Martin' })).toBeDisabled();
    });

    it('doit conserver un élément dont la proposition est envoyée, sans suppression définitive', async () => {
      // étant donné
      const { root } = await setup({ groups: [group({ rows: [row('d1', 'AUTO-0001', { protected: true })] })] });

      // alors
      await expect.element(root.getByText(/Proposition envoyée : conservé/)).toBeVisible();
      await expect.element(root.getByRole('button', { name: 'Supprimer définitivement AUTO-0001' })).not.toBeInTheDocument();
    });

    it('doit demander confirmation quand le courtier clique « Supprimer définitivement »', async () => {
      // étant donné
      const ask = await setup({ groups: [group({ rows: [row('a1', 'Léa Martin')] })] });

      // quand
      await ask.root.getByRole('button', { name: 'Supprimer définitivement Léa Martin' }).click();

      // alors
      expect(ask.events).toEqual([['confirming', 'a1']]);
    });

    it('doit confirmer en ligne avec le focus sur « Annuler », puis supprimer ou annuler', async () => {
      // étant donné
      const confirm = await setup({ confirming: 'a1', groups: [group({ rows: [row('a1', 'Léa Martin')] })] });

      // alors
      await expect.element(confirm.root.getByText(/Supprimer définitivement « Léa Martin » \? Action irréversible\./)).toBeVisible();
      const cancel = confirm.root.getByRole('button', { name: 'Annuler la suppression définitive de Léa Martin' });
      await expect.element(cancel).toHaveFocus();

      // quand
      await confirm.root.getByRole('button', { name: 'Confirmer la suppression définitive de Léa Martin' }).click();
      await cancel.click();

      // alors
      expect(confirm.events).toEqual([['delete', 'a1'], ['confirming', null]]);
    });
  });
});
