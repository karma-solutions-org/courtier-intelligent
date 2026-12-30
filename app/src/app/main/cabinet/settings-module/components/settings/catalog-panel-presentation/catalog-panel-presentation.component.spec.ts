import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Insurer, Product } from '@shared';
import { CatalogChoicesModel } from '../../../models/catalog-choices.model';
import { CatalogPanelPresentationComponent } from './catalog-panel-presentation.component';

const PRODUCT: Product = { id: 'auto', name: 'Auto', active: true, questionnaireSchema: [], guaranteeCatalog: [] };

const ALLIANZ: Insurer = {
  id: 'allianz',
  name: 'Allianz',
  logo: 'insurers/allianz.webp',
  extranetUrl: 'https://authentification-courtage.allianz.fr/am/XUI/?realm=courtiers',
  extranetDomains: ['authentification-courtage.allianz.fr'],
  productsSupported: ['auto'],
};

const HABITATION: Product = { ...PRODUCT, id: 'habitation', name: 'Habitation' };

async function setup() {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(CatalogPanelPresentationComponent);
  fixture.componentRef.setInput('products', [PRODUCT]);
  fixture.componentRef.setInput('insurers', [ALLIANZ, { ...ALLIANZ, id: 'luxior', name: 'Luxior', logo: null }]);
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

describe('CatalogPanelPresentationComponent', () => {
  it("doit présenter le catalogue en lecture seule : ni ajout, ni modification, ni retrait d'assureur ou de produit", async () => {
    // étant donné
    const { element } = await setup();

    // alors
    expect(element.querySelector('form')).toBeNull();
    expect(element.querySelector('[aria-label^="Modifier"]')).toBeNull();
    expect(element.querySelector('[aria-label^="Retirer"]')).toBeNull();
    expect(element.textContent).not.toContain('Ajouter un assureur');
    expect(element.textContent).not.toContain('Nouveau produit');
  });

  it("doit afficher pour chaque assureur son logo (ou son initiale) et un lien vers son extranet", async () => {
    // étant donné
    const { element } = await setup();

    // alors
    expect(element.querySelector<HTMLImageElement>('img.logo')?.getAttribute('src')).toBe('insurers/allianz.webp');
    expect(element.querySelector('.initial')?.textContent?.trim()).toBe('L');
    const link = element.querySelector<HTMLAnchorElement>('[aria-label="Ouvrir l\'extranet de Allianz"]');
    expect(link?.href).toBe(ALLIANZ.extranetUrl);
    expect(link?.rel).toBe('noopener noreferrer');
  });

  it("doit n'enregistrer que les choix encore au catalogue (un assureur ou produit retiré est oublié)", async () => {
    // étant donné
    const { fixture } = await setup();
    fixture.componentRef.setInput('insurersByProduct', { auto: ['allianz', 'assureur-a'], habitation: ['allianz'] });
    fixture.componentRef.setInput('enabledProducts', ['auto', 'habitation']);
    await fixture.whenStable();

    const sent: CatalogChoicesModel[] = [];
    fixture.componentInstance.saved.subscribe(choices => sent.push(choices));

    // quand
    (fixture.componentInstance as unknown as { save(): void }).save();

    // alors
    expect(sent).toEqual([{ insurersByProduct: { auto: ['allianz'] }, enabledProducts: ['auto'], autoSubmitInsurers: [] }]);
  });

  describe('étant donné un extranet Auto, un extranet Habitation et un extranet qui gère les deux', () => {
    const insurers: Insurer[] = [
      { ...ALLIANZ, id: 'auto-seul', name: 'Auto seul', productsSupported: ['auto'] },
      { ...ALLIANZ, id: 'habitation-seule', name: 'Habitation seule', productsSupported: ['habitation'] },
      { ...ALLIANZ, id: 'mixte', name: 'Mixte', productsSupported: ['auto', 'habitation'] },
    ];

    async function withProducts(enabledProducts: string[], insurersByProduct: Record<string, string[]> = {}) {
      const { fixture, element } = await setup();
      fixture.componentRef.setInput('products', [PRODUCT, HABITATION]);
      fixture.componentRef.setInput('insurers', insurers);
      fixture.componentRef.setInput('enabledProducts', enabledProducts);
      fixture.componentRef.setInput('insurersByProduct', insurersByProduct);
      await fixture.whenStable();
      const sent: CatalogChoicesModel[] = [];
      fixture.componentInstance.saved.subscribe(choices => sent.push(choices));
      const boxes = (insurer: string) =>
        [...element.querySelectorAll<HTMLInputElement>(`[aria-label="${insurer}"] mat-checkbox input`)];
      const save = () => [...element.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes('Enregistrer'))!.click();
      return { fixture, element, sent, boxes, save };
    }

    it("doit montrer tous les extranets, et ne laisser cocher que les produits que chacun gère", async () => {
      // étant donné
      const { boxes } = await withProducts(['auto', 'habitation']);

      // alors
      expect(boxes('Auto seul').map(box => box.disabled)).toEqual([false, true]);
      expect(boxes('Habitation seule').map(box => box.disabled)).toEqual([true, false]);
      expect(boxes('Mixte').map(box => box.disabled)).toEqual([false, false]);
    });

    it("doit enregistrer une liste par produit quand l'admin coche un extranet pour l'Habitation seulement", async () => {
      // étant donné
      const { fixture, sent, boxes, save } = await withProducts(['auto', 'habitation'], { auto: ['auto-seul'] });

      // quand
      boxes('Mixte')[1].click();
      await fixture.whenStable();
      save();

      // alors
      expect(boxes('Mixte').map(box => box.checked)).toEqual([false, true]);
      expect(sent[0].insurersByProduct).toEqual({ auto: ['auto-seul'], habitation: ['mixte'] });
    });

    it("doit ne montrer que les cases des produits cochés, et garder les choix des autres quand l'admin enregistre", async () => {
      // étant donné
      const { sent, boxes, save } = await withProducts(['auto'], { auto: ['mixte'], habitation: ['mixte'] });
      expect(boxes('Mixte')).toHaveLength(1);

      // quand
      save();

      // alors
      expect(sent[0].insurersByProduct).toEqual({ auto: ['mixte'], habitation: ['mixte'] });
    });

    it("doit bloquer l'enregistrement tant que le catalogue n'est pas lu, pour ne pas effacer les choix", async () => {
      // étant donné
      const { fixture, sent, save } = await withProducts(['auto'], { auto: ['mixte'] });

      // quand
      fixture.componentRef.setInput('insurers', []);
      await fixture.whenStable();
      save();

      // alors
      expect(sent).toEqual([]);
    });
  });

  describe('étant donné un assureur dont le catalogue autorise le clic final automatique', () => {
    const DEMO: Insurer = { ...ALLIANZ, id: 'demo', name: 'Démo', logo: null, autoSubmitAllowed: true };

    async function withDemo(enabled: string[], autoSubmit: string[] = []) {
      const { fixture, element } = await setup();
      fixture.componentRef.setInput('insurers', [ALLIANZ, DEMO]);
      fixture.componentRef.setInput('insurersByProduct', { auto: enabled });
      fixture.componentRef.setInput('autoSubmitInsurers', autoSubmit);
      await fixture.whenStable();
      const sent: CatalogChoicesModel[] = [];
      fixture.componentInstance.saved.subscribe(choices => sent.push(choices));
      const save = () => (fixture.componentInstance as unknown as { save(): void }).save();
      return { fixture, element, sent, save };
    }

    it("doit proposer le clic final automatique seulement pour cet assureur quand il est actif (CGU)", async () => {
      // étant donné
      const { element } = await withDemo(['allianz', 'demo']);

      // alors
      const toggles = element.querySelectorAll('mat-slide-toggle');
      expect(toggles).toHaveLength(1);
      expect(toggles[0].closest('.row')?.textContent).toContain('Démo');
      expect(element.textContent).toContain('conditions d\'utilisation');
    });

    it("doit ne pas afficher d'interrupteur quand il est inactif, et ne pas réenregistrer son réglage quand l'admin enregistre", async () => {
      // étant donné
      const { element, sent, save } = await withDemo(['allianz'], ['demo']);
      expect(element.querySelector('mat-slide-toggle')).toBeNull();

      // quand
      save();

      // alors
      expect(sent[0].autoSubmitInsurers).toEqual([]);
    });

    it("doit enregistrer le choix de l'admin quand il active l'interrupteur", async () => {
      // étant donné
      const { fixture, element, sent, save } = await withDemo(['allianz', 'demo']);

      // quand
      element.querySelector<HTMLButtonElement>('mat-slide-toggle button')!.click();
      await fixture.whenStable();
      save();

      // alors
      expect(sent).toEqual([
        { insurersByProduct: { auto: ['allianz', 'demo'] }, enabledProducts: [], autoSubmitInsurers: ['demo'] },
      ]);
    });
  });
});
