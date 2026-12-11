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
  it('titre et explication', async () => {
    const { root } = await setup();
    await expect.element(root.getByRole('heading', { name: 'Pré-remplir depuis une pièce' })).toBeVisible();
    await expect.element(root.getByText(/Importez les pièces du client/)).toBeVisible();
  });

  it('choix des fichiers : PDF, JPG ou PNG, plusieurs à la fois', async () => {
    const { root, events } = await setup();
    const input = root.element().querySelector('input[type=file]') as HTMLInputElement;
    expect(input.accept).toBe('application/pdf,image/jpeg,image/png');
    expect(input.multiple).toBe(true);
    const transfer = new DataTransfer();
    transfer.items.add(new File(['x'], 'cin.pdf'));
    transfer.items.add(new File(['x'], 'kbis.pdf'));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    expect(events).toEqual([['picked', ['cin.pdf', 'kbis.pdf']]]);
    expect(input.value).toBe('');
  });

  it('« Importer » seulement quand toutes les pièces sont prêtes', async () => {
    const waiting = await setup({ files: [picked(1, 'cin.pdf')], canImport: false });
    await expect.element(waiting.root.getByRole('button', { name: /Importer/ })).toBeDisabled();

    TestBed.resetTestingModule();
    const ready = await setup({ files: [picked(1, 'cin.pdf')], canImport: true });
    await ready.root.getByRole('button', { name: /Importer/ }).click();
    expect(ready.events).toEqual([['import']]);
  });

  it('pièce prête : type corrigeable, retrait possible', async () => {
    const { root, events } = await setup({ files: [picked(1, 'cin.pdf')] });
    await root.getByRole('combobox', { name: 'Type de pièce' }).click();
    await page.getByRole('option', { name: 'Kbis' }).click();
    await root.getByRole('button', { name: 'Retirer ce fichier' }).click();
    expect(events).toEqual([['type', { id: 1, type: 'kbis' }], ['removed', 1]]);
  });

  it('pièce en reconnaissance ou en échec : type non modifiable, état signalé', async () => {
    const { root } = await setup({ files: [picked(1, 'cin.pdf', 'recognizing'), picked(2, 'kbis.pdf', 'failed')] });
    await expect.element(root.getByText('Reconnaissance…')).toBeVisible();
    await expect.element(root.getByText('Envoi impossible : retirez-le et réessayez.')).toBeVisible();
    const selects = root.getByRole('combobox', { name: 'Type de pièce' }).all();
    expect(selects).toHaveLength(2);
    for (const select of selects) {
      await expect.element(select).toHaveAttribute('aria-disabled', 'true');
    }
  });

  it('lecture en cours : tout est bloqué', async () => {
    const { root } = await setup({ files: [picked(1, 'cin.pdf')], busy: true, canImport: true });
    await expect.element(root.getByRole('status')).toHaveTextContent('Lecture du document…');
    await expect.element(root.getByRole('button', { name: /Choisir des pièces/ })).toBeDisabled();
    await expect.element(root.getByRole('button', { name: /Importer/ })).toBeDisabled();
    await expect.element(root.getByRole('button', { name: 'Retirer ce fichier' })).toBeDisabled();
  });

  it('messages : réussite, information, erreur', async () => {
    const { root } = await setup({ done: '3 champ(s) rempli(s).', notice: 'Aucune information reconnue sur : kbis.pdf', error: 'Envoi impossible.' });
    await expect.element(root.getByText(/3 champ\(s\) rempli\(s\)\./)).toBeVisible();
    await expect.element(root.getByText(/Aucune information reconnue sur : kbis\.pdf/)).toBeVisible();
    await expect.element(root.getByRole('alert')).toHaveTextContent('Envoi impossible.');
  });
});
