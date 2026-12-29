import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Dossier, QuestionnaireSection } from '@shared';
import { page } from 'vitest/browser';
import { DossierDraftPresentationComponent } from './dossier-draft-presentation.component';

const DOSSIER = { id: 'd1', reference: '2026-000001', status: 'brouillon', data: {} } as unknown as Dossier;

const LAST: QuestionnaireSection = {
  title: 'Véhicule',
  questions: [{ canonicalPath: 'vehicle.registration', label: 'Immatriculation', type: 'text', required: true }],
};
const OPTIONAL: QuestionnaireSection = {
  title: 'Informations complémentaires (facultatif)',
  optional: true,
  questions: [{ canonicalPath: 'driver.birthCountry', label: 'Pays de naissance', type: 'text', required: false }],
};

/** L'écran du questionnaire, tel que le container le remplit. */
class DraftTester {
  readonly fixture = TestBed.createComponent(DossierDraftPresentationComponent);
  readonly root = page.elementLocator(this.fixture.nativeElement);
  nextCount = 0;

  constructor() {
    this.fixture.componentInstance.nextRequested.subscribe(() => this.nextCount++);
    this.setInputs({ dossier: DOSSIER, view: 'questionnaire', loaded: true });
  }

  setInputs(inputs: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(inputs)) {
      this.fixture.componentRef.setInput(name, value);
    }
  }
}

describe('DossierDraftPresentationComponent', () => {
  let tester: DraftTester;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
    tester = new DraftTester();
  });

  it('doit afficher le nombre de questions à remplir et, à part, les facultatives', async () => {
    // étant donné
    tester.setInputs({ questionCount: { asked: 12, optional: 4 } });

    // alors
    await expect.element(tester.root.getByText(/12 questions à remplir\s*· 4 facultatives/)).toBeVisible();
  });

  it("doit ne pas mentionner les facultatives quand il n'y en a pas", async () => {
    // étant donné
    tester.setInputs({ questionCount: { asked: 1, optional: 0 } });

    // alors
    await expect.element(tester.root.getByText('1 question à remplir')).toBeVisible();
    await expect.element(tester.root.getByText(/facultative/)).not.toBeInTheDocument();
  });

  it('doit signaler les valeurs lues à confirmer, et ouvrir les documents quand le courtier clique « Vérifier »', async () => {
    // étant donné
    const views: string[] = [];
    tester.fixture.componentInstance.viewChanged.subscribe((view) => views.push(view));
    tester.setInputs({ toConfirmCount: 3 });
    await expect.element(tester.root.getByText('3 valeurs lues dans les documents sont à confirmer.')).toBeVisible();

    // quand
    await tester.root.getByRole('button', { name: 'Vérifier' }).click();

    // alors
    expect(views).toEqual(['documents']);
  });

  it("doit ne rien signaler quand aucune valeur n'est à confirmer", async () => {
    // alors
    await expect.element(tester.root.getByText(/à confirmer/)).not.toBeInTheDocument();
  });

  describe('étant donné la dernière étape suivie de la section facultative', () => {
    beforeEach(() =>
      tester.setInputs({ sectionIndex: 1, sectionCount: 2, isLastSection: true, currentSection: [LAST, OPTIONAL] }),
    );

    it('doit compter les étapes sans la section facultative', async () => {
      // alors
      await expect.element(tester.root.getByText(/Section 2 sur\s+2/)).toBeVisible();
    });

    it('doit afficher la section facultative repliée sous la dernière étape', async () => {
      // alors
      await expect.element(tester.root.getByRole('heading', { name: 'Véhicule' })).toBeVisible();
      await expect
        .element(tester.root.getByRole('button', { name: /Informations complémentaires \(facultatif\)/ }))
        .toHaveAttribute('aria-expanded', 'false');
      await expect.element(tester.root.getByRole('textbox', { name: 'Pays de naissance' })).not.toBeInTheDocument();
    });

    it('doit demander la suite sans ouvrir la section facultative quand le courtier clique « Terminer le dossier »', async () => {
      // quand
      await tester.root.getByRole('button', { name: 'Terminer le dossier' }).click();

      // alors
      expect(tester.nextCount).toBe(1);
    });
  });
});
