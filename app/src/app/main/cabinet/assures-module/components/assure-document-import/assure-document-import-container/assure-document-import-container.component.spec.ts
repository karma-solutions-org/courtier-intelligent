import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { PickedFile, ReadPiece } from '../../../models/assure-document-import.model';
import { AssureDocumentImportStore } from '../../../store/assure-document-import.store';
import { AssureDocumentImportPresentationComponent } from '../assure-document-import-presentation/assure-document-import-presentation.component';
import { AssureDocumentImportContainerComponent } from './assure-document-import-container.component';

const piece = (type: ReadPiece['type']): ReadPiece => ({ type, values: {}, storagePath: `tmp/${type}.pdf`, fileName: `${type}.pdf` });

function fakeStore() {
  const readPieces = signal<ReadPiece[]>([]);
  return {
    readPieces,
    takeReadPieces: vi.fn(() => {
      const pieces = readPieces();
      readPieces.set([]);
      return pieces;
    }),
    files: signal<PickedFile[]>([]),
    busy: signal(true),
    canImport: signal(true),
    done: signal<string | null>('2 champ(s) rempli(s).'),
    notice: signal<string | null>(null),
    error: signal<string | null>('Envoi impossible.'),
    pick: vi.fn(),
    setType: vi.fn(),
    remove: vi.fn(),
    read: vi.fn(),
  };
}

describe('AssureDocumentImportContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;

  async function setup() {
    store = fakeStore();
    TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
    TestBed.overrideComponent(AssureDocumentImportContainerComponent, {
      set: { providers: [{ provide: AssureDocumentImportStore, useValue: store }] },
    });
    const fixture = TestBed.createComponent(AssureDocumentImportContainerComponent);
    const read: ReadPiece[] = [];
    fixture.componentInstance.pieceRead.subscribe(p => read.push(p));
    await fixture.whenStable();
    const view = fixture.debugElement.query(By.directive(AssureDocumentImportPresentationComponent))
      .componentInstance as AssureDocumentImportPresentationComponent;
    return { fixture, view, read };
  }

  it('transmet l’état du store à l’affichage', async () => {
    const { view } = await setup();
    expect(view.busy()).toBe(true);
    expect(view.canImport()).toBe(true);
    expect(view.done()).toBe('2 champ(s) rempli(s).');
    expect(view.error()).toBe('Envoi impossible.');
  });

  it('choix, type, retrait et lecture passent au store', async () => {
    const { view } = await setup();
    view.filesPicked.emit(null);
    view.typeChanged.emit({ id: 3, type: 'kbis' });
    view.removed.emit(3);
    view.importRequested.emit();
    expect(store.pick).toHaveBeenCalledWith(null);
    expect(store.setType).toHaveBeenCalledWith(3, 'kbis');
    expect(store.remove).toHaveBeenCalledWith(3);
    expect(store.read).toHaveBeenCalled();
  });

  it('chaque pièce lue est transmise une seule fois, dans l’ordre de lecture', async () => {
    const { fixture, read } = await setup();
    const cin = piece('cin');
    const kbis = piece('kbis');
    store.readPieces.set([cin, kbis]);
    await fixture.whenStable();
    expect(read).toEqual([cin, kbis]);
    expect(store.takeReadPieces).toHaveBeenCalledTimes(1);
  });
});
