import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { CanonicalPath, Dossier, Insurer, QuestionnaireSection } from '@shared';
import { page } from 'vitest/browser';
import { AuthStore } from '../../../../../commons/authentication-module/store/auth.store';
import { DossierStore } from '../../../store/dossier.store';
import { DossierDraftContainerComponent } from './dossier-draft-container.component';

const SCHEMA: QuestionnaireSection[] = [
  {
    title: 'Conducteur',
    questions: [{ canonicalPath: 'driver.lastName', label: 'Nom', type: 'text', required: true }],
  },
  {
    title: 'Véhicule',
    questions: [{ canonicalPath: 'vehicle.registration', label: 'Immatriculation', type: 'text', required: true }],
  },
  {
    title: 'Informations complémentaires (facultatif)',
    optional: true,
    questions: [
      { canonicalPath: 'driver.birthCountry', label: 'Pays de naissance', type: 'text', required: false },
      { canonicalPath: 'vehicle.model', label: 'Modèle', type: 'text', required: false },
    ],
  },
];

/** Faux DossierStore : seulement ce que le brouillon lit et appelle. */
function fakeStore(sectionIndex: number, status: Dossier['status']) {
  return {
    dossier: signal({ id: 'd1', reference: '2026-000001', status, data: {} } as unknown as Dossier),
    editable: signal(true),
    product: signal(null),
    loaded: signal(true),
    error: signal<string | null>(null),
    notice: signal(null),
    saveStatus: signal('idle'),
    clientPiecesReading: signal(false),
    availableInsurers: signal([]),
    productWithoutInsurer: signal<string | null>(null),
    selectedInsurers: signal<string[]>([]),
    sectionIndex: signal(sectionIndex),
    schema: signal(SCHEMA),
    missing: signal<CanonicalPath[]>([]),
    answers: signal({}),
    toVerify: signal([]),
    toConfirm: signal([]),
    hasPendingEdits: () => false,
    select: vi.fn(),
    setAutosave: vi.fn(),
    clearMessages: vi.fn(),
    clearNotice: vi.fn(),
    takeClientPieces: vi.fn(),
    chooseInsurers: vi.fn(),
    edit: vi.fn(),
    confirmVerified: vi.fn(),
    goToSection: vi.fn(),
    saveNow: vi.fn(),
    changeStatus: vi.fn(),
  };
}

describe('DossierDraftContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;

  /** Ouvre le brouillon au questionnaire, à l'étape enregistrée (un brouillon à l'étape 0 s'ouvrirait aux extranets). */
  function open(sectionIndex: number, status: Dossier['status'] = 'brouillon') {
    store = fakeStore(sectionIndex, status);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: DossierStore, useValue: store },
        { provide: AuthStore, useValue: { role: signal('admin') } },
      ],
    });
    const fixture = TestBed.createComponent(DossierDraftContainerComponent);
    fixture.componentRef.setInput('id', 'd1');
    return page.elementLocator(fixture.nativeElement);
  }

  it("doit replier la section facultative sous la dernière étape, sans en faire une étape", async () => {
    // étant donné
    const root = open(1);

    // alors
    await expect.element(root.getByText(/Section 2 sur\s+2/)).toBeVisible();
    await expect.element(root.getByRole('heading', { name: 'Véhicule' })).toBeVisible();
    await expect
      .element(root.getByRole('button', { name: /Informations complémentaires \(facultatif\)/ }))
      .toHaveAttribute('aria-expanded', 'false');
    await expect.element(root.getByText(/2 questions à remplir\s*· 2 facultatives/)).toBeVisible();
  });

  it('doit ne pas montrer la section facultative sur une étape intermédiaire', async () => {
    // étant donné
    const root = open(0, 'complet');

    // alors
    await expect.element(root.getByRole('heading', { name: 'Conducteur' })).toBeVisible();
    await expect.element(root.getByRole('button', { name: /Informations complémentaires/ })).not.toBeInTheDocument();
    await expect.element(root.getByRole('button', { name: 'Suivant' })).toBeVisible();
  });

  it('doit passer le dossier en complet sans ouvrir la section facultative quand le courtier clique « Terminer le dossier »', async () => {
    // étant donné
    const root = open(1);

    // quand
    await root.getByRole('button', { name: 'Terminer le dossier' }).click();

    // alors
    expect(store.changeStatus).toHaveBeenCalledWith('complet');
  });

  it("doit revenir à la dernière étape (pas à la section facultative) quand la reprise est enregistrée au-delà des étapes", async () => {
    // étant donné
    const root = open(2);

    // alors
    await expect.element(root.getByText(/Section 2 sur\s+2/)).toBeVisible();
    await expect.element(root.getByRole('heading', { name: 'Véhicule' })).toBeVisible();
  });

  describe('étant donné un brouillon ouvert dont on suit la navigation', () => {
    let navigate: ReturnType<typeof vi.spyOn>;
    let navigateByUrl: ReturnType<typeof vi.spyOn>;

    /** Comme open(), avec un store ajusté avant la création du composant. */
    function openWith(sectionIndex: number, adjust: (s: ReturnType<typeof fakeStore>) => void, status: Dossier['status'] = 'brouillon') {
      store = fakeStore(sectionIndex, status);
      adjust(store);
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
          { provide: DossierStore, useValue: store },
          { provide: AuthStore, useValue: { role: signal('admin') } },
        ],
      });
      const router = TestBed.inject(Router);
      navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const fixture = TestBed.createComponent(DossierDraftContainerComponent);
      fixture.componentRef.setInput('id', 'd1');
      return { fixture, root: page.elementLocator(fixture.nativeElement) };
    }

    it('doit ouvrir le dossier demandé et activer la sauvegarde automatique', async () => {
      // étant donné
      const { fixture } = openWith(1, () => undefined);

      // quand
      await fixture.whenStable();

      // alors
      expect(store.select).toHaveBeenCalledWith('d1');
      expect(store.setAutosave).toHaveBeenCalledWith(true);
    });

    it('doit bloquer « Suivant » tant que la section a des champs obligatoires vides', async () => {
      // étant donné
      const { root } = openWith(0, (s) => s.missing.set(['driver.lastName']), 'complet');

      // quand
      await root.getByRole('button', { name: 'Suivant' }).click();

      // alors
      expect(store.goToSection).not.toHaveBeenCalled();
      await expect.element(root.getByText('Renseignez les champs obligatoires de cette section pour continuer.')).toBeVisible();
    });

    it('doit passer à la section suivante quand le courtier clique « Suivant » sur une section remplie', async () => {
      // étant donné
      const { root } = openWith(0, (s) => s.missing.set(['vehicle.registration']), 'complet');

      // quand
      await root.getByRole('button', { name: 'Suivant' }).click();

      // alors
      expect(store.goToSection).toHaveBeenCalledWith(1);
    });

    it('doit renvoyer à la première section incomplète au lieu de terminer quand le courtier termine depuis la dernière section', async () => {
      // étant donné
      const { root } = openWith(1, (s) => s.missing.set(['driver.lastName']));

      // quand
      await root.getByRole('button', { name: 'Terminer le dossier' }).click();

      // alors
      expect(store.goToSection).toHaveBeenCalledWith(0);
      expect(store.changeStatus).not.toHaveBeenCalled();
    });

    it('doit enregistrer et ouvrir la fiche quand le courtier termine un dossier déjà complet', async () => {
      // étant donné
      const { root } = openWith(1, () => undefined, 'complet');

      // quand
      await root.getByRole('button', { name: 'Terminer le dossier' }).click();

      // alors
      expect(store.saveNow).toHaveBeenCalledWith({ sectionIndex: 1 });
      expect(store.changeStatus).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/espace/dossiers', 'd1']);
    });

    it('doit ouvrir la fiche du dossier quand la validation aboutit (dossier passé en complet)', async () => {
      // étant donné
      const { fixture, root } = openWith(1, () => undefined);

      // quand
      await root.getByRole('button', { name: 'Terminer le dossier' }).click();
      store.dossier.set({ id: 'd1', reference: '2026-000001', status: 'complet', data: {} } as unknown as Dossier);
      await fixture.whenStable();

      // alors
      expect(navigate).toHaveBeenCalledWith(['/espace/dossiers', 'd1']);
    });

    it("doit enregistrer l'étape et revenir à l'espace du client quand le courtier clique « Enregistrer et quitter »", async () => {
      // étant donné
      const { root } = openWith(1, (s) =>
        s.dossier.set({ id: 'd1', reference: '2026-000001', status: 'brouillon', data: {}, assureId: 'cl1' } as unknown as Dossier),
      );

      // quand
      await root.getByRole('button', { name: 'Enregistrer et quitter' }).click();

      // alors
      expect(store.saveNow).toHaveBeenCalledWith({ sectionIndex: 1 });
      expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients/cl1');
    });

    it("doit ouvrir la fiche d'un dossier qui n'est plus modifiable, sans brouillon", async () => {
      // étant donné
      const { fixture } = openWith(0, (s) => s.editable.set(false), 'souscrit');

      // quand
      await fixture.whenStable();

      // alors
      expect(navigate).toHaveBeenCalledWith(['/espace/dossiers', 'd1']);
    });

    it('doit envoyer tout de suite une saisie en attente quand le courtier quitte la page', async () => {
      // étant donné
      const { fixture } = openWith(1, (s) => s.saveStatus.set('dirty'));
      await fixture.whenStable();

      // quand
      fixture.destroy();

      // alors
      expect(store.saveNow).toHaveBeenCalledWith({ sectionIndex: 1 });
    });

    it("doit alerter mais laisser continuer le dossier quand aucun extranet n'est coché pour le produit", async () => {
      // étant donné
      const { root } = openWith(0, (s) => {
        s.productWithoutInsurer.set('Habitation');
        s.dossier.set({ id: 'd1', reference: '2026-000001', status: 'brouillon', data: { 'driver.lastName': 'Martin' } } as unknown as Dossier);
      });
      await expect.element(root.getByRole('alert').getByText(/Aucun extranet n'est coché pour le produit Habitation/)).toBeVisible();

      // quand
      await root.getByRole('button', { name: 'Valider mon choix' }).click();

      // alors
      expect(store.chooseInsurers).toHaveBeenCalledWith([]);
      expect(store.goToSection).toHaveBeenCalledWith(0);
    });

    describe("étant donné l'extranet Allianz disponible", () => {
      const ALLIANZ = { id: 'allianz', name: 'Allianz', productsSupported: ['auto'] } as unknown as Insurer;

      it('doit exiger au moins un extranet quand le courtier valide sans en cocher', async () => {
        // étant donné
        const { root } = openWith(0, (s) => (s.availableInsurers as ReturnType<typeof signal<Insurer[]>>).set([ALLIANZ]));

        // quand
        await root.getByRole('button', { name: 'Valider mon choix' }).click();

        // alors
        expect(store.chooseInsurers).not.toHaveBeenCalled();
        await expect.element(root.getByText('Choisissez au moins un extranet pour continuer.')).toBeVisible();
      });

      it('doit retenir les extranets cochés et aller droit au questionnaire quand le courtier valide un dossier pré-rempli', async () => {
        // étant donné
        const { root } = openWith(0, (s) => {
          (s.availableInsurers as ReturnType<typeof signal<Insurer[]>>).set([ALLIANZ]);
          s.selectedInsurers.set(['allianz']);
          s.dossier.set({ id: 'd1', reference: '2026-000001', status: 'brouillon', data: { 'driver.lastName': 'Martin' } } as unknown as Dossier);
        });

        // quand
        await root.getByRole('button', { name: 'Valider mon choix' }).click();

        // alors
        expect(store.chooseInsurers).toHaveBeenCalledWith(['allianz']);
        expect(store.goToSection).toHaveBeenCalledWith(0);
        await expect.element(root.getByRole('heading', { name: 'Conducteur' })).toBeVisible();
      });
    });
  });
});
