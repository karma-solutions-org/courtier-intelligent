import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dossier, DossierStatus } from '@shared';
import { page } from 'vitest/browser';
import { DashboardDossierRow } from '../../../models/dashboard-row.model';
import { DossiersToProcessPresentationComponent } from './dossiers-to-process-presentation.component';

registerLocaleData(localeFr);

const at = (iso: string) => ({ toMillis: () => new Date(iso).getTime() });
const row = (id: string, status: DossierStatus, reference: string, extra: Record<string, unknown> = {}): DashboardDossierRow => ({
  dossier: { id, status, reference, createdAt: at('2026-10-01T10:00:00'), ...extra } as unknown as Dossier,
  assureName: 'Léa Martin',
  productName: 'Auto',
});

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: LOCALE_ID, useValue: 'fr-FR' }] });
  const fixture = TestBed.createComponent(DossiersToProcessPresentationComponent);
  for (const [name, value] of Object.entries({ loaded: true, dossiersUrl: '/espace/dossiers', ...inputs })) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  return page.elementLocator(fixture.nativeElement);
}

describe('DossiersToProcessPresentationComponent', () => {
  it('chargement : pas encore de total', async () => {
    const root = await setup({ loaded: false });
    await expect.element(root.getByRole('heading', { level: 1 })).toHaveTextContent('Mes dossiers à traiter');
    await expect.element(root.getByText('Chargement…')).toBeInTheDocument();
  });

  it('liste vide', async () => {
    const root = await setup({ rows: [] });
    await expect.element(root.getByRole('heading', { level: 1 })).toHaveTextContent('Mes dossiers à traiter (0)');
    await expect.element(root.getByText('Aucun dossier ne vous attend. Bravo !')).toBeVisible();
  });

  it('une ligne par dossier : référence, client, produit, dernière activité (création à défaut)', async () => {
    const root = await setup({
      rows: [row('d1', 'complet', 'AUTO-0001', { updatedAt: at('2026-11-05T10:00:00') }), row('d2', 'brouillon', '')],
    });
    await expect.element(root.getByRole('heading', { level: 1 })).toHaveTextContent('Mes dossiers à traiter (2)');
    await expect.element(root.getByText('AUTO-0001')).toBeVisible();
    await expect.element(root.getByText('—', { exact: true })).toBeVisible();
    await expect.element(root.getByText('Léa Martin').first()).toBeVisible();
    await expect.element(root.getByText('5 nov. 2026')).toBeVisible();
    await expect.element(root.getByText('1 oct. 2026')).toBeVisible();
  });

  it("affiche l'erreur", async () => {
    const root = await setup({ error: 'Chargement impossible.' });
    await expect.element(root.getByRole('alert')).toHaveTextContent('Chargement impossible.');
  });
});
