import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dossier, DossierStatus } from '@shared';
import { page } from 'vitest/browser';
import { STATUS_ORDER } from '../../../../dossiers-module/util/dossiers.utils';
import { DashboardDossierRow } from '../../../models/dashboard-row.model';
import { DashboardPresentationComponent } from './dashboard-presentation.component';

registerLocaleData(localeFr);

const COUNTS = Object.fromEntries(STATUS_ORDER.map(status => [status, 0])) as Record<DossierStatus, number>;

const row = (id: string, status: DossierStatus, reference = '', extra: Partial<Dossier> = {}): DashboardDossierRow => ({
  dossier: { id, status, reference, ...extra } as Dossier,
  assureName: 'Léa Martin',
  productName: 'Auto',
});

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: LOCALE_ID, useValue: 'fr-FR' }] });
  const fixture = TestBed.createComponent(DashboardPresentationComponent);
  const all = { loaded: true, counts: COUNTS, dossiersUrl: '/espace/dossiers', toProcessUrl: '/espace/dossiers/a-traiter', ...inputs };
  for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return page.elementLocator(fixture.nativeElement);
}

describe('DashboardPresentationComponent', () => {
  it('doit afficher le chargement sans les compteurs pendant le chargement', async () => {
    // étant donné
    const root = await setup({ loaded: false });

    // alors
    await expect.element(root.getByText('Chargement du tableau de bord…')).toBeVisible();
    await expect.element(root.getByRole('heading', { name: 'Dossiers du cabinet par statut' })).not.toBeInTheDocument();
  });

  it('doit afficher un compteur par statut, qui ouvre la liste filtrée', async () => {
    // étant donné
    const root = await setup({ counts: { ...COUNTS, tarification: 4 } });

    // alors
    const counters = root.getByRole('link', { name: /— Voir les dossiers$/ });
    expect(counters.elements()).toHaveLength(STATUS_ORDER.length);
    await expect
      .element(root.getByRole('link', { name: '4 Tarification — Voir les dossiers' }))
      .toHaveAttribute('href', '/espace/dossiers?statut=tarification');
  });

  describe('mes dossiers à traiter', () => {
    it('doit afficher un aperçu des 5 premiers, reprendre le brouillon dans le questionnaire et lier la liste complète', async () => {
      // étant donné
      const rows = [row('d0', 'brouillon', 'AUTO-0000'), ...[1, 2, 3, 4, 5, 6].map(n => row(`d${n}`, 'complet', `AUTO-000${n}`))];
      const root = await setup({ toProcess: rows });

      // alors
      await expect.element(root.getByRole('link', { name: 'AUTO-0000' })).toHaveAttribute('href', '/espace/dossiers/d0/brouillon');
      await expect.element(root.getByRole('link', { name: 'AUTO-0001' })).toHaveAttribute('href', '/espace/dossiers/d1');
      await expect.element(root.getByRole('link', { name: 'AUTO-0005' })).not.toBeInTheDocument();
      await expect.element(root.getByRole('link', { name: /Voir tous \(7\)/ })).toHaveAttribute('href', '/espace/dossiers/a-traiter');
    });

    it("doit l'indiquer, sans lien vers la liste, quand rien n'est à traiter", async () => {
      // étant donné
      const root = await setup();

      // alors
      await expect.element(root.getByText('Aucun dossier ne vous attend. Bravo !')).toBeVisible();
      await expect.element(root.getByRole('link', { name: /Voir tous/ })).not.toBeInTheDocument();
    });
  });

  describe('propositions à relancer', () => {
    it("doit afficher la date d'envoi de la proposition, et « — » quand elle n'a pas de référence", async () => {
      // étant donné
      const sentAt = { toMillis: () => new Date('2026-11-05T10:00:00').getTime() };
      const root = await setup({ toFollowUp: [row('d1', 'proposition_envoyee', '', { proposal: { sentAt } } as unknown as Partial<Dossier>)] });

      // alors
      await expect.element(root.getByRole('link', { name: '—' })).toHaveAttribute('href', '/espace/dossiers/d1');
      await expect.element(root.getByText(/Envoyée le 5 nov\. 2026/)).toBeVisible();
    });

    it("doit l'indiquer quand rien n'est à relancer", async () => {
      // étant donné
      const root = await setup();

      // alors
      await expect.element(root.getByText('Aucune proposition à relancer.')).toBeVisible();
    });
  });

  describe('étant donné des taux de conversion par courtier', () => {
    const byCourtier = [{ key: 'u1', name: 'Léa', closed: 4, souscrit: 2, rate: 0.5 }];

    it("doit les masquer quand l'utilisateur n'est pas administrateur", async () => {
      // étant donné
      const root = await setup({ isAdmin: false, conversionByCourtier: byCourtier });

      // alors
      await expect.element(root.getByRole('heading', { name: /Taux de conversion/ })).not.toBeInTheDocument();
    });

    it("doit les afficher par courtier et par produit, en pourcentage, et signaler le tableau vide quand l'utilisateur est administrateur", async () => {
      // étant donné
      const root = await setup({ isAdmin: true, conversionByCourtier: byCourtier });

      // alors
      await expect.element(root.getByRole('heading', { name: 'Par courtier' })).toBeVisible();
      const cells = root.getByRole('row', { name: /Léa/ }).getByRole('cell');
      expect(cells.elements().map(cell => cell.textContent?.trim().replace(/\s/g, ' '))).toEqual(['Léa', '4', '2', '50 %']);
      await expect.element(root.getByText('Aucun dossier clos pour le moment.')).toBeVisible();
    });
  });
});
