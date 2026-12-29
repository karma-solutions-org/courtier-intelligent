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
    fixture.componentRef.setInput('enabledInsurers', ['allianz', 'assureur-a']);
    fixture.componentRef.setInput('enabledProducts', ['auto', 'habitation']);
    await fixture.whenStable();

    const sent: CatalogChoicesModel[] = [];
    fixture.componentInstance.saved.subscribe(choices => sent.push(choices));

    // quand
    (fixture.componentInstance as unknown as { save(): void }).save();

    // alors
    expect(sent).toEqual([{ enabledInsurers: ['allianz'], enabledProducts: ['auto'], autoSubmitInsurers: [] }]);
  });

  describe('étant donné un assureur dont le catalogue autorise le clic final automatique', () => {
    const DEMO: Insurer = { ...ALLIANZ, id: 'demo', name: 'Démo', logo: null, autoSubmitAllowed: true };

    async function withDemo(enabled: string[], autoSubmit: string[] = []) {
      const { fixture, element } = await setup();
      fixture.componentRef.setInput('insurers', [ALLIANZ, DEMO]);
      fixture.componentRef.setInput('enabledInsurers', enabled);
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
      expect(sent).toEqual([{ enabledInsurers: ['allianz', 'demo'], enabledProducts: [], autoSubmitInsurers: ['demo'] }]);
    });
  });
});
