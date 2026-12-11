import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Assure, Dossier } from '@shared';
import { DashboardStore } from '../../../store/dashboard.store';
import { DossiersToProcessPresentationComponent } from '../dossiers-to-process-presentation/dossiers-to-process-presentation.component';
import { DossiersToProcessContainerComponent } from './dossiers-to-process-container.component';

const dossier = (id: string, assureId: string) => ({ id, assureId, productId: 'auto', status: 'complet' }) as unknown as Dossier;

describe('DossiersToProcessContainerComponent', () => {
  it('liste complète des dossiers à traiter, noms résolus ; état et erreur du store', async () => {
    const store = {
      toProcess: signal([dossier('d1', 'a1'), dossier('d2', 'gone')]),
      assureById: signal(new Map([['a1', { id: 'a1', type: 'particulier', firstName: 'Léa', lastName: 'Martin' } as unknown as Assure]])),
      productNames: signal(new Map([['auto', 'Auto']])),
      loaded: signal(true),
      error: signal<string | null>('Lecture impossible.'),
    };
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.overrideComponent(DossiersToProcessContainerComponent, { set: { providers: [{ provide: DashboardStore, useValue: store }] } });
    const fixture = TestBed.createComponent(DossiersToProcessContainerComponent);
    await fixture.whenStable();
    const view = fixture.debugElement.query(By.directive(DossiersToProcessPresentationComponent))
      .componentInstance as DossiersToProcessPresentationComponent;

    expect(view.rows().map(row => [row.dossier.id, row.assureName, row.productName])).toEqual([
      ['d1', 'Léa Martin', 'Auto'],
      ['d2', '—', 'Auto'],
    ]);
    expect(view.loaded()).toBe(true);
    expect(view.error()).toBe('Lecture impossible.');
    expect(view.dossiersUrl()).toBe('/espace/dossiers');
  });
});
