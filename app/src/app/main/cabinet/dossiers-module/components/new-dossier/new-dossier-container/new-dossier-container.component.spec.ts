import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { Assure, Product } from '@shared';
import { page } from 'vitest/browser';
import { DossiersStore } from '../../../store/dossiers.store';
import { NewDossierContainerComponent } from './new-dossier-container.component';

const ASSURES = [
  { id: 'a1', type: 'particulier', firstName: 'Léa', lastName: 'Martin', email: 'lea@b.fr' },
  { id: 'a2', type: 'pro', companyName: 'ACME SAS', phone: '0400000000' },
] as unknown as Assure[];
const AUTO = { id: 'auto', name: 'Auto' } as Product;
const MRH = { id: 'mrh', name: 'Habitation' } as Product;

function fakeStore(products: Product[]) {
  return {
    error: signal<string | null>(null),
    assureQuery: signal(''),
    assureResults: signal(ASSURES),
    availableProducts: signal(products),
    isPending: signal(false),
    createdId: signal<string | null>(null),
    resetStatus: vi.fn(),
    setAssureQuery: vi.fn(),
    create: vi.fn(),
  };
}

describe('NewDossierContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  async function setup(products: Product[] = [AUTO, MRH], assure?: string) {
    store = fakeStore(products);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }, { provide: DossiersStore, useValue: store }],
    });
    const router = TestBed.inject(Router);
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(NewDossierContainerComponent);
    if (assure) fixture.componentRef.setInput('assure', assure);
    await fixture.whenStable();
    // Un seul composant monté : on cherche dans toute la page. (Le localisateur de l'hôte s'appuie sur son texte, qui change d'une étape à l'autre.)
    const root = page;
    const step = () => root.getByRole('list', { name: 'Étapes de création du dossier' }).element().querySelector('[aria-current="step"] .label')?.textContent;
    return { fixture, root, step };
  }

  it('doit faire rechercher et choisir le client à l’étape 1, puis passer au produit quand le courtier clique « Continuer »', async () => {
    // étant donné
    const { root, step } = await setup();

    // alors
    expect(store.resetStatus).toHaveBeenCalled();
    expect(step()).toBe('Client');
    const next = root.getByRole('button', { name: 'Continuer' });
    await expect.element(next).toBeDisabled();

    // quand
    await root.getByRole('searchbox').fill('mart');

    // alors
    expect(store.setAssureQuery).toHaveBeenLastCalledWith('mart');
    await expect.element(root.getByRole('radio', { name: /ACME SAS/ })).toBeInTheDocument();

    // quand
    await root.getByRole('radio', { name: /Léa Martin/ }).click();
    await next.click();

    // alors
    expect(step()).toBe('Produit');
  });

  it('doit indiquer qu’aucun client n’est trouvé et proposer le lien de création de client', async () => {
    // étant donné
    const { fixture, root } = await setup();

    // quand
    store.assureResults.set([]);
    await fixture.whenStable();

    // alors
    await expect.element(root.getByText('Aucun client trouvé.')).toBeVisible();
    await expect.element(root.getByRole('link', { name: /Créer un nouveau client/ })).toHaveAttribute('href', '/espace/clients/nouveau');
  });

  it('doit créer le brouillon puis ouvrir son questionnaire quand le courtier choisit le produit à l’étape 2', async () => {
    // étant donné
    const { fixture, root } = await setup();
    await root.getByRole('radio', { name: /Léa Martin/ }).click();
    await root.getByRole('button', { name: 'Continuer' }).click();
    await expect.element(root.getByRole('button', { name: 'Continuer' })).toBeDisabled();

    // quand
    await root.getByRole('radio', { name: 'Habitation' }).click();
    await root.getByRole('button', { name: 'Continuer' }).click();

    // alors
    expect(store.create).toHaveBeenCalledWith({ assureId: 'a1', productId: 'mrh' });

    // quand
    store.createdId.set('d9');
    await fixture.whenStable();

    // alors
    expect(navigate).toHaveBeenCalledWith(['/espace/dossiers', 'd9', 'brouillon']);
  });

  it('doit bloquer le bouton avec un libellé d’attente pendant la création', async () => {
    // étant donné
    const { fixture, root } = await setup([AUTO], 'a1');

    // quand
    store.isPending.set(true);
    await fixture.whenStable();

    // alors
    await expect.element(root.getByRole('button', { name: 'Création du dossier…' })).toBeDisabled();
  });

  it('doit présélectionner le seul produit disponible', async () => {
    // étant donné
    const { root } = await setup([AUTO], 'a1');

    // alors
    await expect.element(root.getByRole('radio', { name: 'Auto' })).toBeChecked();

    // quand
    await root.getByRole('button', { name: 'Continuer' }).click();

    // alors
    expect(store.create).toHaveBeenCalledWith({ assureId: 'a1', productId: 'auto' });
  });

  it("doit expliquer qu'aucun produit n'est disponible", async () => {
    // étant donné
    const { root } = await setup([], 'a1');

    // alors
    await expect.element(root.getByText(/Aucun produit n'est disponible/)).toBeVisible();
  });

  it("doit revenir au choix du client avec « Retour » à l'étape 2, puis aux clients avec « Annuler » à l'étape 1", async () => {
    // étant donné
    const { root, step } = await setup();
    await root.getByRole('radio', { name: /Léa Martin/ }).click();
    await root.getByRole('button', { name: 'Continuer' }).click();

    // quand
    await root.getByRole('button', { name: 'Retour' }).click();

    // alors
    expect(step()).toBe('Client');

    // quand
    await root.getByRole('button', { name: 'Annuler' }).click();

    // alors
    expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients');
  });

  it("doit aller directement au produit pour un client présélectionné (depuis sa fiche), et ramener à sa fiche quand le courtier annule", async () => {
    // étant donné
    const { root, step } = await setup([AUTO, MRH], 'a1');

    // alors
    expect(step()).toBe('Produit');

    // quand
    await root.getByRole('button', { name: 'Annuler' }).click();

    // alors
    expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients/a1');
  });

  it("doit afficher l'erreur du store", async () => {
    // étant donné
    const { fixture, root } = await setup();

    // quand
    store.error.set('Création impossible.');
    await fixture.whenStable();

    // alors
    await expect.element(root.getByRole('alert')).toHaveTextContent('Création impossible.');
  });
});
