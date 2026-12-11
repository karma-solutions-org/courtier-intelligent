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

  it('étape 1 : recherche et choix du client, puis « Continuer »', async () => {
    const { root, step } = await setup();
    expect(store.resetStatus).toHaveBeenCalled();
    expect(step()).toBe('Client');
    const next = root.getByRole('button', { name: 'Continuer' });
    await expect.element(next).toBeDisabled();

    await root.getByRole('searchbox').fill('mart');
    expect(store.setAssureQuery).toHaveBeenLastCalledWith('mart');
    await expect.element(root.getByRole('radio', { name: /ACME SAS/ })).toBeInTheDocument();
    await root.getByRole('radio', { name: /Léa Martin/ }).click();
    await next.click();
    expect(step()).toBe('Produit');
  });

  it('aucun client trouvé ; lien de création de client', async () => {
    const { fixture, root } = await setup();
    store.assureResults.set([]);
    await fixture.whenStable();
    await expect.element(root.getByText('Aucun client trouvé.')).toBeVisible();
    await expect.element(root.getByRole('link', { name: /Créer un nouveau client/ })).toHaveAttribute('href', '/espace/clients/nouveau');
  });

  it('étape 2 : choix du produit, création du brouillon, puis ouverture de son questionnaire', async () => {
    const { fixture, root } = await setup();
    await root.getByRole('radio', { name: /Léa Martin/ }).click();
    await root.getByRole('button', { name: 'Continuer' }).click();
    await expect.element(root.getByRole('button', { name: 'Continuer' })).toBeDisabled();

    await root.getByRole('radio', { name: 'Habitation' }).click();
    await root.getByRole('button', { name: 'Continuer' }).click();
    expect(store.create).toHaveBeenCalledWith({ assureId: 'a1', productId: 'mrh' });

    store.createdId.set('d9');
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/espace/dossiers', 'd9', 'brouillon']);
  });

  it('création en cours : bouton bloqué et libellé d’attente', async () => {
    const { fixture, root } = await setup([AUTO], 'a1');
    store.isPending.set(true);
    await fixture.whenStable();
    await expect.element(root.getByRole('button', { name: 'Création du dossier…' })).toBeDisabled();
  });

  it('un seul produit disponible : présélectionné', async () => {
    const { root } = await setup([AUTO], 'a1');
    await expect.element(root.getByRole('radio', { name: 'Auto' })).toBeChecked();
    await root.getByRole('button', { name: 'Continuer' }).click();
    expect(store.create).toHaveBeenCalledWith({ assureId: 'a1', productId: 'auto' });
  });

  it('aucun produit : expliqué', async () => {
    const { root } = await setup([], 'a1');
    await expect.element(root.getByText(/Aucun produit n'est disponible/)).toBeVisible();
  });

  describe('retour', () => {
    it("étape 2 : « Retour » revient au choix du client ; étape 1 : « Annuler » revient aux clients", async () => {
      const { root, step } = await setup();
      await root.getByRole('radio', { name: /Léa Martin/ }).click();
      await root.getByRole('button', { name: 'Continuer' }).click();
      await root.getByRole('button', { name: 'Retour' }).click();
      expect(step()).toBe('Client');

      await root.getByRole('button', { name: 'Annuler' }).click();
      expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients');
    });

    it("client présélectionné (depuis sa fiche) : directement au produit, « Annuler » ramène à sa fiche", async () => {
      const { root, step } = await setup([AUTO, MRH], 'a1');
      expect(step()).toBe('Produit');
      await root.getByRole('button', { name: 'Annuler' }).click();
      expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients/a1');
    });
  });

  it("affiche l'erreur du store", async () => {
    const { fixture, root } = await setup();
    store.error.set('Création impossible.');
    await fixture.whenStable();
    await expect.element(root.getByRole('alert')).toHaveTextContent('Création impossible.');
  });
});
