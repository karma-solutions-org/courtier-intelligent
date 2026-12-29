import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { Assure } from '@shared';
import { page } from 'vitest/browser';
import { AssureFilters } from '../../../store/assures.store';
import { AssuresPresentationComponent } from './assures-presentation.component';

const LEA = {
  id: 'a1',
  type: 'particulier',
  firstName: 'Léa',
  lastName: 'Martin',
  email: 'lea@b.fr',
  phone: '0612345678',
  address: { city: 'Lyon' },
} as unknown as Assure;
const ACME = { id: 'a2', type: 'pro', firstName: 'Paul', lastName: 'Durand', companyName: 'ACME SAS', siret: '12345678901234' } as unknown as Assure;

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
  const fixture = TestBed.createComponent(AssuresPresentationComponent);
  const all = { loaded: true, createUrl: '/espace/clients/nouveau', detailBaseUrl: '/espace/clients', ...inputs };
  for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
  const events: unknown[] = [];
  const c = fixture.componentInstance;
  c.queryChanged.subscribe(v => events.push(['query', v]));
  c.filtersChanged.subscribe((v: Partial<AssureFilters>) => events.push(['filters', v]));
  c.filtersCleared.subscribe(() => events.push(['cleared']));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), events };
}

describe('AssuresPresentationComponent', () => {
  it('doit afficher en en-tête le total (avec « + » s’il en reste à charger) et le lien de création', async () => {
    // étant donné
    const { root } = await setup({ assures: [LEA], total: 1, hasMore: true });

    // alors
    await expect.element(root.getByRole('heading', { level: 1 })).toHaveTextContent('Devis (1+)');
    await expect.element(root.getByRole('link', { name: /Nouveau devis/ })).toHaveAttribute('href', '/espace/clients/nouveau');
  });

  it('doit afficher une ligne par devis : nom affiché (raison sociale pour un pro), type, produit, téléphone, ville', async () => {
    // étant donné
    const { root } = await setup({ assures: [LEA, ACME], total: 2, productsByAssure: new Map([['a1', ['Auto', 'Habitation']]]) });

    // alors
    await expect.element(root.getByRole('columnheader', { name: 'Produit' })).toBeVisible();
    await expect.element(root.getByRole('columnheader', { name: 'SIRET' })).not.toBeInTheDocument();
    await expect.element(root.getByRole('link', { name: 'Léa Martin' })).toHaveAttribute('href', '/espace/clients/a1');
    await expect.element(root.getByRole('link', { name: 'ACME SAS' })).toHaveAttribute('href', '/espace/clients/a2');
    await expect.element(root.getByText('lea@b.fr')).toBeVisible();
    await expect.element(root.getByRole('cell', { name: 'Professionnel' })).toBeVisible();
    await expect.element(root.getByRole('cell', { name: 'Auto, Habitation' })).toBeVisible();
    // Sans dossier : pas de produit.
    await expect.element(root.getByRole('row', { name: /ACME SAS/ }).getByRole('cell', { name: '—' }).first()).toBeVisible();
    await expect.element(root.getByText('12345678901234')).not.toBeInTheDocument();
    await expect.element(root.getByText('0612345678')).toBeVisible();
    await expect.element(root.getByText('Lyon')).toBeVisible();
  });

  it('doit signaler le chargement en cours', async () => {
    // étant donné
    const loading = await setup({ loaded: false });

    // alors
    await expect.element(loading.root.getByText('Chargement des devis…')).toBeVisible();
    await expect.element(loading.root.getByRole('heading', { level: 1 })).toHaveTextContent('Devis');
  });

  it('doit signaler un portefeuille vide', async () => {
    // étant donné
    const empty = await setup();

    // alors
    await expect.element(empty.root.getByText(/Aucun devis pour le moment/)).toBeVisible();
  });

  it('doit signaler qu’aucun devis ne correspond aux filtres', async () => {
    // étant donné
    const filtered = await setup({ hasFilters: true });

    // alors
    await expect.element(filtered.root.getByText('Aucun devis ne correspond à votre recherche.')).toBeVisible();
  });

  describe('filtres', () => {
    it('doit transmettre la recherche, le type et le tri', async () => {
      // étant donné
      const { root, events } = await setup();

      // quand
      await root.getByRole('searchbox', { name: 'Rechercher un devis' }).fill('martin');
      await root.getByRole('combobox', { name: 'Type' }).selectOptions('pro');
      await root.getByRole('combobox', { name: 'Trier par' }).selectOptions('recent');

      // alors
      expect(events.at(-3)).toEqual(['query', 'martin']);
      expect(events.at(-2)).toEqual(['filters', { type: 'pro' }]);
      expect(events.at(-1)).toEqual(['filters', { sort: 'recent' }]);
    });

    it('doit reprendre les filtres en cours', async () => {
      // étant donné
      const { root } = await setup({ query: 'lea', filters: { type: 'particulier', sort: 'recent' } });

      // alors
      await expect.element(root.getByRole('searchbox')).toHaveValue('lea');
      await expect.element(root.getByRole('combobox', { name: 'Type' })).toHaveValue('particulier');
      await expect.element(root.getByRole('combobox', { name: 'Trier par' })).toHaveValue('recent');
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

  it("doit l'indiquer en bas de liste quand d'autres clients restent à charger", async () => {
    // étant donné
    const { root } = await setup({ assures: [LEA], hasMore: true });

    // alors
    await expect.element(root.getByText('Chargement de la suite…')).toBeInTheDocument();
  });
});
