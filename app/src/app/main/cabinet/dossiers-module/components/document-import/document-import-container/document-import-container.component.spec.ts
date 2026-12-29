import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { CanonicalPath, DossierDocument } from '@shared';
import { DocumentImportStore } from '../../../store/document-import.store';
import { DossierStore } from '../../../store/dossier.store';
import { DocumentImportPresentationComponent } from '../document-import-presentation/document-import-presentation.component';
import { DocumentImportContainerComponent } from './document-import-container.component';

const DOC = { id: 'g1', type: 'carte_grise', status: 'uploaded', fileName: 'cg.pdf' } as unknown as DossierDocument;

function fakeStore() {
  return {
    documents: signal([DOC]),
    type: signal('permis'),
    files: signal([]),
    busy: signal<'upload' | 'analyze' | null>(null),
    progress: signal({ done: 0, total: 2 }),
    error: signal<string | null>('Lecture impossible.'),
    message: signal<string | null>(null),
    proposal: signal(null),
    selection: signal({ 'vehicle.brand': true }),
    selectedCount: signal(1),
    anyAnalyzable: signal(true),
    setType: vi.fn(),
    pickFiles: vi.fn(),
    setFileType: vi.fn(),
    removeFile: vi.fn(),
    importFiles: vi.fn(),
    analyze: vi.fn(),
    review: vi.fn(),
    toggle: vi.fn(),
    apply: vi.fn(),
    dismissProposal: vi.fn(),
    download: vi.fn(),
  };
}

describe('DocumentImportContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;
  const labels = new Map([['vehicle.brand', 'Marque']]) as Map<CanonicalPath, string>;
  const answers = { 'vehicle.brand': 'Renault' };

  async function setup(editable = true) {
    store = fakeStore();
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: DossierStore, useValue: { labels: signal(labels), answers: signal(answers) } },
      ],
    });
    TestBed.overrideComponent(DocumentImportContainerComponent, { set: { providers: [{ provide: DocumentImportStore, useValue: store }] } });
    const fixture = TestBed.createComponent(DocumentImportContainerComponent);
    fixture.componentRef.setInput('editable', editable);
    await fixture.whenStable();
    const view = fixture.debugElement.query(By.directive(DocumentImportPresentationComponent)).componentInstance as DocumentImportPresentationComponent;
    return { view };
  }

  it("doit transmettre l'état de l'import, et du dossier les libellés et réponses actuelles", async () => {
    // étant donné
    const { view } = await setup();

    // alors
    expect(view.editable()).toBe(true);
    expect(view.documents()).toEqual([DOC]);
    expect(view.type()).toBe('permis');
    expect(view.progress()).toEqual({ done: 0, total: 2 });
    expect(view.error()).toBe('Lecture impossible.');
    expect(view.selectedCount()).toBe(1);
    expect(view.anyAnalyzable()).toBe(true);
    expect(view.labels()).toBe(labels);
    expect(view.answers()).toBe(answers);
  });

  it('doit transmettre tel quel un dossier non modifiable', async () => {
    // étant donné
    const { view } = await setup(false);

    // alors
    expect(view.editable()).toBe(false);
  });

  it('doit passer chaque action au store quand la vue l’émet', async () => {
    // étant donné
    const { view } = await setup();

    // quand
    view.typeChanged.emit('cin');
    view.filesPicked.emit(null);
    view.fileTypeChanged.emit({ id: 2, type: 'permis' });
    view.fileRemoved.emit(2);
    view.importRequested.emit();
    view.analyzeRequested.emit('g1');
    view.reviewRequested.emit(DOC);
    view.selectionToggled.emit({ path: 'vehicle.brand' as CanonicalPath, checked: false });
    view.applyRequested.emit();
    view.proposalDismissed.emit();
    view.downloadRequested.emit(DOC);

    // alors
    expect(store.setType).toHaveBeenCalledWith('cin');
    expect(store.pickFiles).toHaveBeenCalledWith(null);
    expect(store.setFileType).toHaveBeenCalledWith(2, 'permis');
    expect(store.removeFile).toHaveBeenCalledWith(2);
    expect(store.importFiles).toHaveBeenCalled();
    expect(store.analyze).toHaveBeenCalledWith('g1');
    expect(store.review).toHaveBeenCalledWith(DOC);
    expect(store.toggle).toHaveBeenCalledWith('vehicle.brand', false);
    expect(store.apply).toHaveBeenCalled();
    expect(store.dismissProposal).toHaveBeenCalled();
    expect(store.download).toHaveBeenCalledWith(DOC);
  });
});
