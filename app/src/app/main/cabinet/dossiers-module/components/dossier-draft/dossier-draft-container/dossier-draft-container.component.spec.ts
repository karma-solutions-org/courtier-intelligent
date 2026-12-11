import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { CanonicalPath, Dossier, Insurer, QuestionnaireSection } from '@shared';
import { page } from 'vitest/browser';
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
    selectedInsurers: signal<string[]>([]),
    sectionIndex: signal(sectionIndex),
    schema: signal(SCHEMA),
    missing: signal<CanonicalPath[]>([]),
    answers: signal({}),
    toVerify: signal([]),
    hasPendingEdits: () => false,
    select: vi.fn(),
    setAutosave: vi.fn(),
    clearMessages: vi.fn(),
    clearNotice: vi.fn(),
    takeClientPieces: vi.fn(),
    selectInsurers: vi.fn(),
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
      ],
    });
    const fixture = TestBed.createComponent(DossierDraftContainerComponent);
    fixture.componentRef.setInput('id', 'd1');
    return page.elementLocator(fixture.nativeElement);
  }

  it("la section facultative n'est pas une étape : elle est repliée sous la dernière", async () => {
    const root = open(1);

    await expect.element(root.getByText(/Section 2 sur\s+2/)).toBeVisible();
    await expect.element(root.getByRole('heading', { name: 'Véhicule' })).toBeVisible();
    await expect
      .element(root.getByRole('button', { name: /Informations complémentaires \(facultatif\)/ }))
      .toHaveAttribute('aria-expanded', 'false');
    await expect.element(root.getByText(/2 questions à remplir\s*· 2 facultatives/)).toBeVisible();
  });

  it('une étape intermédiaire ne montre pas la section facultative', async () => {
    const root = open(0, 'complet');

    await expect.element(root.getByRole('heading', { name: 'Conducteur' })).toBeVisible();
    await expect.element(root.getByRole('button', { name: /Informations complémentaires/ })).not.toBeInTheDocument();
    await expect.element(root.getByRole('button', { name: 'Suivant' })).toBeVisible();
  });

  it('« Terminer le dossier » passe le dossier en complet sans ouvrir la section facultative', async () => {
    const root = open(1);

    await root.getByRole('button', { name: 'Terminer le dossier' }).click();

    expect(store.changeStatus).toHaveBeenCalledWith('complet');
  });

  it("une reprise enregistrée au-delà des étapes revient à la dernière étape (pas à la section facultative)", async () => {
    const root = open(2);

    await expect.element(root.getByText(/Section 2 sur\s+2/)).toBeVisible();
    await expect.element(root.getByRole('heading', { name: 'Véhicule' })).toBeVisible();
  });

  describe('navigation et enregistrement', () => {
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
        ],
      });
      const router = TestBed.inject(Router);
      navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const fixture = TestBed.createComponent(DossierDraftContainerComponent);
      fixture.componentRef.setInput('id', 'd1');
      return { fixture, root: page.elementLocator(fixture.nativeElement) };
    }

    it('ouvre le dossier demandé et active la sauvegarde automatique', async () => {
      const { fixture } = openWith(1, () => undefined);
      await fixture.whenStable();
      expect(store.select).toHaveBeenCalledWith('d1');
      expect(store.setAutosave).toHaveBeenCalledWith(true);
    });

    it('« Suivant » reste bloqué tant que la section a des champs obligatoires vides', async () => {
      const { root } = openWith(0, (s) => s.missing.set(['driver.lastName']), 'complet');
      await root.getByRole('button', { name: 'Suivant' }).click();

      expect(store.goToSection).not.toHaveBeenCalled();
      await expect.element(root.getByText('Renseignez les champs obligatoires de cette section pour continuer.')).toBeVisible();
    });

    it('section remplie : « Suivant » passe à la section suivante', async () => {
      const { root } = openWith(0, (s) => s.missing.set(['vehicle.registration']), 'complet');
      await root.getByRole('button', { name: 'Suivant' }).click();
      expect(store.goToSection).toHaveBeenCalledWith(1);
    });

    it('dernière section : renvoie à la première section incomplète au lieu de terminer', async () => {
      const { root } = openWith(1, (s) => s.missing.set(['driver.lastName']));
      await root.getByRole('button', { name: 'Terminer le dossier' }).click();

      expect(store.goToSection).toHaveBeenCalledWith(0);
      expect(store.changeStatus).not.toHaveBeenCalled();
    });

    it('dossier déjà complet : « Terminer » enregistre et ouvre sa fiche', async () => {
      const { root } = openWith(1, () => undefined, 'complet');
      await root.getByRole('button', { name: 'Terminer le dossier' }).click();

      expect(store.saveNow).toHaveBeenCalledWith({ sectionIndex: 1 });
      expect(store.changeStatus).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/espace/dossiers', 'd1']);
    });

    it('validation aboutie (dossier passé en complet) : ouvre la fiche du dossier', async () => {
      const { fixture, root } = openWith(1, () => undefined);
      await root.getByRole('button', { name: 'Terminer le dossier' }).click();
      store.dossier.set({ id: 'd1', reference: '2026-000001', status: 'complet', data: {} } as unknown as Dossier);
      await fixture.whenStable();

      expect(navigate).toHaveBeenCalledWith(['/espace/dossiers', 'd1']);
    });

    it("« Enregistrer et quitter » enregistre l'étape et revient à l'espace du client", async () => {
      const { root } = openWith(1, (s) =>
        s.dossier.set({ id: 'd1', reference: '2026-000001', status: 'brouillon', data: {}, assureId: 'cl1' } as unknown as Dossier),
      );
      await root.getByRole('button', { name: 'Enregistrer et quitter' }).click();

      expect(store.saveNow).toHaveBeenCalledWith({ sectionIndex: 1 });
      expect(navigateByUrl).toHaveBeenCalledWith('/espace/clients/cl1');
    });

    it("un dossier qui n'est plus modifiable n'a plus de brouillon : ouvre sa fiche", async () => {
      const { fixture } = openWith(0, (s) => s.editable.set(false), 'souscrit');
      await fixture.whenStable();
      expect(navigate).toHaveBeenCalledWith(['/espace/dossiers', 'd1']);
    });

    it('quitter la page avec une saisie en attente : envoyée tout de suite', async () => {
      const { fixture } = openWith(1, (s) => s.saveStatus.set('dirty'));
      await fixture.whenStable();
      fixture.destroy();
      expect(store.saveNow).toHaveBeenCalledWith({ sectionIndex: 1 });
    });

    describe('choix des extranets', () => {
      const ALLIANZ = { id: 'allianz', name: 'Allianz', productsSupported: ['auto'] } as unknown as Insurer;

      it('au moins un extranet exigé quand il y en a de disponibles', async () => {
        const { root } = openWith(0, (s) => (s.availableInsurers as ReturnType<typeof signal<Insurer[]>>).set([ALLIANZ]));
        await root.getByRole('button', { name: 'Valider mon choix' }).click();

        expect(store.selectInsurers).not.toHaveBeenCalled();
        await expect.element(root.getByText('Choisissez au moins un extranet pour continuer.')).toBeVisible();
      });

      it('dossier pré-rempli : retient les extranets cochés et va droit au questionnaire', async () => {
        const { root } = openWith(0, (s) => {
          (s.availableInsurers as ReturnType<typeof signal<Insurer[]>>).set([ALLIANZ]);
          s.selectedInsurers.set(['allianz']);
          s.dossier.set({ id: 'd1', reference: '2026-000001', status: 'brouillon', data: { 'driver.lastName': 'Martin' } } as unknown as Dossier);
        });
        await root.getByRole('button', { name: 'Valider mon choix' }).click();

        expect(store.selectInsurers).toHaveBeenCalledWith(['allianz']);
        expect(store.goToSection).toHaveBeenCalledWith(0);
        await expect.element(root.getByRole('heading', { name: 'Conducteur' })).toBeVisible();
      });
    });
  });
});
