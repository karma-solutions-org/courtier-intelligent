import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { CanonicalPath, DossierDocument } from '@shared';
import { page } from 'vitest/browser';
import { OcrProposal, PickedDocumentFile } from '../../../models/document-import.model';
import { DocumentImportPresentationComponent } from './document-import-presentation.component';

const doc = (id: string, type: string, status: string) =>
  ({ id, type, status, fileName: `${id}.pdf`, createdAt: { toMillis: () => new Date('2026-11-05T10:30:00').getTime() } }) as unknown as DossierDocument;

const picked = (id: number, name: string): PickedDocumentFile => ({ id, file: new File(['x'], name, { type: 'application/pdf' }), type: 'auto' });

const PROPOSAL: OcrProposal = {
  documentId: 'g1',
  fields: [
    { canonicalPath: 'vehicle.brand' as CanonicalPath, value: 'Peugeot', confidence: 0.95 },
    { canonicalPath: 'vehicle.fiscalPower' as CanonicalPath, value: 7, confidence: 0.5 },
  ],
};

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(DocumentImportPresentationComponent);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const events: unknown[] = [];
  const c = fixture.componentInstance;
  c.typeChanged.subscribe(v => events.push(['type', v]));
  c.filesPicked.subscribe(v => events.push(['picked', [...(v ?? [])].map(f => f.name)]));
  c.fileTypeChanged.subscribe(v => events.push(['fileType', v]));
  c.fileRemoved.subscribe(v => events.push(['removed', v]));
  c.importRequested.subscribe(() => events.push(['import']));
  c.analyzeRequested.subscribe(v => events.push(['analyze', v]));
  c.reviewRequested.subscribe(v => events.push(['review', v.id]));
  c.selectionToggled.subscribe(v => events.push(['toggle', v]));
  c.applyRequested.subscribe(() => events.push(['apply']));
  c.proposalDismissed.subscribe(() => events.push(['dismiss']));
  c.downloadRequested.subscribe(v => events.push(['download', v.id]));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), events };
}

describe('DocumentImportPresentationComponent', () => {
  describe("étant donné la zone d'import de documents", () => {
    it('doit transmettre le type proposé pour les prochains fichiers quand le courtier le choisit', async () => {
      // étant donné
      const { root, events } = await setup();

      // quand
      await root.getByRole('combobox', { name: 'Type de document' }).click();
      await page.getByRole('option', { name: 'Permis de conduire' }).click();

      // alors
      expect(events).toEqual([['type', 'permis']]);
    });

    it('doit accepter PDF et images, et transmettre les fichiers choisis puis vider le sélecteur quand le courtier en choisit', async () => {
      // étant donné
      const { root, events } = await setup();
      const input = root.element().querySelector('input[type=file]') as HTMLInputElement;

      // alors
      expect(input.accept).toBe('application/pdf,image/jpeg,image/png');

      // quand
      const transfer = new DataTransfer();
      transfer.items.add(new File(['x'], 'carte-grise.pdf'));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));

      // alors
      expect(events).toEqual([['picked', ['carte-grise.pdf']]]);
      expect(input.value).toBe('');
    });

    it('doit bloquer « Envoyer » tant qu’aucun fichier n’est choisi', async () => {
      // étant donné
      const none = await setup();

      // alors
      await expect.element(none.root.getByRole('button', { name: 'Envoyer' })).toBeDisabled();
    });

    it('doit demander l’import quand le courtier clique « Envoyer et analyser » sur des fichiers analysables', async () => {
      // étant donné
      const some = await setup({ files: [picked(1, 'cg.pdf')], anyAnalyzable: true });

      // quand
      await some.root.getByRole('button', { name: 'Envoyer et analyser' }).click();

      // alors
      expect(some.events).toEqual([['import']]);
    });

    it('doit permettre de changer le type de chaque fichier choisi et de le retirer', async () => {
      // étant donné
      const { root, events } = await setup({ files: [picked(1, 'cg.pdf'), picked(2, 'permis.pdf')] });
      await expect.element(root.getByText('cg.pdf')).toBeVisible();

      // quand
      await root.getByRole('combobox', { name: 'Type de document : permis.pdf' }).click();
      await page.getByRole('option', { name: 'Permis de conduire' }).click();
      await root.getByRole('button', { name: 'Retirer ce fichier' }).first().click();

      // alors
      expect(events).toEqual([['fileType', { id: 2, type: 'permis' }], ['removed', 1]]);
    });

    it('doit afficher la position dans la file et tout bloquer pendant un envoi', async () => {
      // étant donné
      const { root } = await setup({ files: [picked(1, 'cg.pdf')], busy: 'upload', progress: { done: 1, total: 3 } });

      // alors
      await expect.element(root.getByRole('status')).toHaveTextContent('Envoi… (2/3)');
      await expect.element(root.getByRole('button', { name: /Choisir des fichiers/ })).toBeDisabled();
      await expect.element(root.getByRole('button', { name: 'Retirer ce fichier' })).toBeDisabled();
    });

    it('doit ne proposer aucun import, seulement la liste, pour un dossier non modifiable', async () => {
      // étant donné
      const { root } = await setup({ editable: false, documents: [doc('g1', 'carte_grise', 'uploaded')] });

      // alors
      await expect.element(root.getByRole('button', { name: /Choisir des fichiers/ })).not.toBeInTheDocument();
      await expect.element(root.getByRole('button', { name: 'Analyser' })).not.toBeInTheDocument();
      await expect.element(root.getByRole('button', { name: 'Télécharger' })).toBeVisible();
    });
  });

  describe('étant donné la liste des documents du dossier', () => {
    it('doit l’indiquer quand le dossier n’a aucun document', async () => {
      // étant donné
      const { root } = await setup();

      // alors
      await expect.element(root.getByText('Aucun document pour ce dossier.')).toBeVisible();
    });

    it('doit afficher type, nom et statut, et transmettre l’analyse, la revue des valeurs lues ou le téléchargement quand le courtier les demande', async () => {
      // étant donné
      const documents = [doc('g1', 'carte_grise', 'uploaded'), doc('p1', 'permis', 'analyzed'), doc('a1', 'autre', 'uploaded')];
      const { root, events } = await setup({ documents });

      // alors
      await expect.element(root.getByText(/Carte grise · g1\.pdf/)).toBeVisible();
      await expect.element(root.getByText(/Analysé · 5 Nov 2026, 10:30/)).toBeVisible();
      // « Autre » n'est pas lisible automatiquement : un seul bouton « Analyser ».
      expect(root.getByRole('button', { name: 'Analyser' }).elements()).toHaveLength(1);

      // quand
      await root.getByRole('button', { name: 'Analyser' }).click();
      await root.getByRole('button', { name: 'Voir les valeurs lues' }).click();
      await root.getByRole('button', { name: 'Télécharger' }).nth(2).click();

      // alors
      expect(events).toEqual([['analyze', 'g1'], ['review', 'p1'], ['download', 'a1']]);
    });
  });

  describe('étant donné des valeurs lues sur un document', () => {
    const labels = new Map([['vehicle.brand', 'Marque']]) as Map<CanonicalPath, string>;

    it('doit afficher une case par valeur : libellé, confiance, « à confirmer » si incertaine, valeur actuelle du dossier', async () => {
      // étant donné
      const { root } = await setup({
        proposal: PROPOSAL,
        labels,
        selection: { 'vehicle.brand': true },
        answers: { 'vehicle.brand': 'Renault' },
        selectedCount: 1,
      });

      // alors
      await expect.element(root.getByRole('checkbox', { name: /Marque : Peugeot/ })).toBeChecked();
      // Pas de libellé connu : le chemin est affiché.
      await expect.element(root.getByRole('checkbox', { name: /vehicle\.fiscalPower : 7/ })).not.toBeChecked();
      await expect.element(root.getByText(/Confiance 95 %/)).toBeVisible();
      await expect.element(root.getByText(/· Actuel : Renault/)).toBeVisible();
      expect(root.getByText('à confirmer').elements()).toHaveLength(1);
    });

    it('doit transmettre la case cochée, l’application de la sélection et l’annulation quand le courtier les fait', async () => {
      // étant donné
      const { root, events } = await setup({ proposal: PROPOSAL, labels, selectedCount: 1 });

      // quand
      await root.getByRole('checkbox', { name: /vehicle\.fiscalPower/ }).click();
      await root.getByRole('button', { name: 'Appliquer (1)' }).click();
      await root.getByRole('button', { name: 'Annuler' }).click();

      // alors
      expect(events).toEqual([['toggle', { path: 'vehicle.fiscalPower', checked: true }], ['apply'], ['dismiss']]);
    });

    it('doit bloquer « Appliquer » quand rien n’est coché', async () => {
      // étant donné
      const { root } = await setup({ proposal: PROPOSAL, selectedCount: 0 });

      // alors
      await expect.element(root.getByRole('button', { name: 'Appliquer (0)' })).toBeDisabled();
    });

    it('doit l’indiquer, sans « Appliquer », quand aucune valeur n’a été lue', async () => {
      // étant donné
      const { root } = await setup({ proposal: { documentId: 'g1', fields: [] } });

      // alors
      await expect.element(root.getByText("Aucune valeur exploitable n'a été lue sur ce document.")).toBeVisible();
      await expect.element(root.getByRole('button', { name: /Appliquer/ })).not.toBeInTheDocument();
    });
  });

  it("doit afficher l'erreur et le message de réussite", async () => {
    // étant donné
    const { root } = await setup({ error: 'Lecture impossible.', message: 'Valeurs appliquées au dossier.' });

    // alors
    await expect.element(root.getByRole('alert')).toHaveTextContent('Lecture impossible.');
    await expect.element(root.getByRole('status')).toHaveTextContent('Valeurs appliquées au dossier.');
  });
});
