import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Assure, Dossier, DossierStatus } from '@shared';
import { page } from 'vitest/browser';
import { STATUS_ORDER } from '../../../../dossiers-module/util/dossiers.utils';
import { DashboardStore } from '../../../store/dashboard.store';
import { ConversionRate } from '../../../util/dashboard.utils';
import { DashboardPresentationComponent } from '../dashboard-presentation/dashboard-presentation.component';
import { DashboardContainerComponent } from './dashboard-container.component';

const COUNTS = Object.fromEntries(STATUS_ORDER.map(status => [status, 1])) as Record<DossierStatus, number>;
const dossier = (id: string, assureId: string, productId: string) => ({ id, assureId, productId, status: 'complet' }) as unknown as Dossier;
const rate = (key: string): ConversionRate => ({ key, closed: 2, souscrit: 1, rate: 0.5 });

function fakeStore() {
  return {
    error: signal<string | null>(null),
    loaded: signal(true),
    isAdmin: signal(true),
    counts: signal(COUNTS),
    toProcess: signal([dossier('d1', 'a1', 'auto'), dossier('d2', 'gone', 'mrh')]),
    toFollowUp: signal([dossier('d3', 'a1', 'auto')]),
    conversionByCourtier: signal([rate('u1'), rate('u9'), rate('')]),
    conversionByProduct: signal([rate('auto')]),
    assureById: signal(new Map([['a1', { id: 'a1', type: 'pro', companyName: 'ACME SAS' } as unknown as Assure]])),
    productNames: signal(new Map([['auto', 'Auto']])),
    memberNames: signal(new Map([['u1', 'Léa']])),
  };
}

describe('DashboardContainerComponent', () => {
  let store: ReturnType<typeof fakeStore>;

  async function setup() {
    store = fakeStore();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.overrideComponent(DashboardContainerComponent, { set: { providers: [{ provide: DashboardStore, useValue: store }] } });
    const fixture = TestBed.createComponent(DashboardContainerComponent);
    await fixture.whenStable();
    const view = fixture.debugElement.query(By.directive(DashboardPresentationComponent)).componentInstance as DashboardPresentationComponent;
    return { fixture, view, root: page.elementLocator(fixture.nativeElement) };
  }

  it('doit transmettre les compteurs, le rôle et les liens', async () => {
    // étant donné
    const { view } = await setup();

    // alors
    expect(view.loaded()).toBe(true);
    expect(view.isAdmin()).toBe(true);
    expect(view.counts()).toBe(COUNTS);
    expect(view.dossiersUrl()).toBe('/espace/dossiers');
    expect(view.toProcessUrl()).toBe('/espace/dossiers/a-traiter');
  });

  it('doit résoudre le nom du client et du produit des dossiers à traiter et à relancer (« — » / identifiant à défaut)', async () => {
    // étant donné
    const { view } = await setup();

    // alors
    expect(view.toProcess().map(row => [row.dossier.id, row.assureName, row.productName])).toEqual([
      ['d1', 'ACME SAS', 'Auto'],
      ['d2', '—', 'mrh'],
    ]);
    expect(view.toFollowUp().map(row => row.assureName)).toEqual(['ACME SAS']);
  });

  it('doit nommer les taux de conversion par courtier ou produit, sinon par sa clé, sinon « — »', async () => {
    // étant donné
    const { view } = await setup();

    // alors
    expect(view.conversionByCourtier().map(row => row.name)).toEqual(['Léa', 'u9', '—']);
    expect(view.conversionByProduct()).toEqual([{ ...rate('auto'), name: 'Auto' }]);
  });

  it("doit afficher l'erreur quand le store en signale une", async () => {
    // étant donné
    const { fixture, root } = await setup();

    // quand
    store.error.set('Lecture impossible.');
    await fixture.whenStable();

    // alors
    await expect.element(root.getByRole('alert')).toHaveTextContent('Lecture impossible.');
  });
});
