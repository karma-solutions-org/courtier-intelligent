import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { page } from 'vitest/browser';
import { PickedFile } from '../../../models/assure-document-import.model';
import { AssureDocumentImportPresentationComponent } from './assure-document-import-presentation.component';

const picked = (id: number, name: string, status: PickedFile['status'] = 'ready'): PickedFile => ({
  id,
  file: new File(['x'], name),
  type: 'cin',
  storagePath: `tmp/${name}`,
  status,
});

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(AssureDocumentImportPresentationComponent);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const events: unknown[] = [];
  const c = fixture.componentInstance;
  c.filesPicked.subscribe(v => events.push(['picked', [...(v ?? [])].map(f => f.name)]));
  c.typeChanged.subscribe(v => events.push(['type', v]));
  c.removed.subscribe(v => events.push(['removed', v]));
  c.importRequested.subscribe(() => events.push(['import']));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), events };
}

describe('AssureDocumentImportPresentationComponent', () => {
  it('doit afficher le titre et l’explication', async () => {
    // étant donné
    const { root } = await setup();

    // alors
    await expect.element(root.getByRole('heading', { name: 'Pièces du devis' })).toBeVisible();
    await expect.element(root.getByText(/Importez le permis, la carte grise/)).toBeVisible();
  });

  it('doit accepter des fichiers PDF, JPG ou PNG, plusieurs à la fois', async () => {
    // étant donné
    const { root, events } = await setup();
    const input = root.element().querySelector('input[type=file]') as HTMLInputElement;

    // alors
    expect(input.accept).toBe('application/pdf,image/jpeg,image/png');
    expect(input.multiple).toBe(true);

    // quand
    const transfer = new DataTransfer();
    transfer.items.add(new File(['x'], 'cin.pdf'));
    transfer.items.add(new File(['x'], 'kbis.pdf'));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));

    // alors
    expect(events).toEqual([['picked', ['cin.pdf', 'kbis.pdf']]]);
    expect(input.value).toBe('');
  });

  it('doit bloquer « Importer » tant que toutes les pièces ne sont pas prêtes', async () => {
    // étant donné
    const waiting = await setup({ files: [picked(1, 'cin.pdf')], canImport: false });

    // alors
    await expect.element(waiting.root.getByRole('button', { name: /Importer/ })).toBeDisabled();
  });

  it('doit demander l’import quand toutes les pièces sont prêtes et que le courtier clique « Importer »', async () => {
    // étant donné
    const ready = await setup({ files: [picked(1, 'cin.pdf')], canImport: true });

    // quand
    await ready.root.getByRole('button', { name: /Importer/ }).click();

    // alors
    expect(ready.events).toEqual([['import']]);
  });

  it('doit permettre de corriger le type d’une pièce prête et de la retirer', async () => {
    // étant donné
    const { root, events } = await setup({ files: [picked(1, 'cin.pdf')] });

    // quand
    await root.getByRole('combobox', { name: 'Type de pièce' }).click();
    await page.getByRole('option', { name: 'Kbis' }).click();
    await root.getByRole('button', { name: 'Retirer ce fichier' }).click();

    // alors
    expect(events).toEqual([['type', { id: 1, type: 'kbis' }], ['removed', 1]]);
  });

  it('doit signaler une pièce en reconnaissance ou en échec, sans en laisser modifier le type', async () => {
    // étant donné
    const { root } = await setup({ files: [picked(1, 'cin.pdf', 'recognizing'), picked(2, 'kbis.pdf', 'failed')] });

    // alors
    await expect.element(root.getByText('Reconnaissance…')).toBeVisible();
    await expect.element(root.getByText('Envoi impossible : retirez-le et réessayez.')).toBeVisible();
    const selects = root.getByRole('combobox', { name: 'Type de pièce' }).all();
    expect(selects).toHaveLength(2);
    for (const select of selects) {
      await expect.element(select).toHaveAttribute('aria-disabled', 'true');
    }
  });

  it('doit tout bloquer pendant la lecture', async () => {
    // étant donné
    const { root } = await setup({ files: [picked(1, 'cin.pdf')], busy: true, canImport: true });

    // alors
    await expect.element(root.getByRole('status')).toHaveTextContent('Lecture du document…');
    await expect.element(root.getByRole('button', { name: /Choisir des pièces/ })).toBeDisabled();
    await expect.element(root.getByRole('button', { name: /Importer/ })).toBeDisabled();
    await expect.element(root.getByRole('button', { name: 'Retirer ce fichier' })).toBeDisabled();
  });

  it('doit afficher les messages de réussite, d’information et d’erreur', async () => {
    // étant donné
    const { root } = await setup({ done: '3 champ(s) rempli(s).', notice: 'Aucune information reconnue sur : kbis.pdf', error: 'Envoi impossible.' });

    // alors
    await expect.element(root.getByText(/3 champ\(s\) rempli\(s\)\./)).toBeVisible();
    await expect.element(root.getByText(/Aucune information reconnue sur : kbis\.pdf/)).toBeVisible();
    await expect.element(root.getByRole('alert')).toHaveTextContent('Envoi impossible.');
  });
});
