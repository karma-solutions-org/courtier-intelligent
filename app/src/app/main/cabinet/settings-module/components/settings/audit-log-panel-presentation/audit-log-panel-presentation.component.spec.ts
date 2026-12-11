import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuditLogEntry, Member } from '@shared';
import { page } from 'vitest/browser';
import { AuditLogPanelPresentationComponent } from './audit-log-panel-presentation.component';

const at = { toMillis: () => new Date('2026-11-05T10:30:00').getTime() };
const entry = (id: string, type: AuditLogEntry['type'], uid: string, data?: Record<string, unknown>) =>
  ({ id, type, uid, by: uid, at, data }) as AuditLogEntry;

const MEMBERS = [
  { id: 'u1', displayName: 'Léa', email: 'lea@b.fr' },
  { id: 'u2', displayName: '', email: 'paul@b.fr' },
] as unknown as Member[];

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(AuditLogPanelPresentationComponent);
  for (const [name, value] of Object.entries({ members: MEMBERS, ...inputs })) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return page.elementLocator(fixture.nativeElement);
}

const cellsOf = (root: Awaited<ReturnType<typeof setup>>, index: number) =>
  root
    .getByRole('row')
    .nth(index)
    .getByRole('cell')
    .elements()
    .map(cell => cell.textContent?.trim().replace(/\s+/g, ' '));

describe('AuditLogPanelPresentationComponent', () => {
  it('titre et explication', async () => {
    const root = await setup();
    await expect.element(root.getByRole('heading', { name: 'Journal des connexions et des appareils' })).toBeVisible();
    await expect.element(root.getByText(/Les 50 dernières actions/)).toBeVisible();
  });

  it('une ligne par action : date, membre (nom, email à défaut), événement et appareil', async () => {
    const root = await setup({
      entries: [entry('e1', 'connexion', 'u1', { appareil: 'Chrome · Windows' }), entry('e2', 'appareil_lie', 'u2')],
    });
    // Libellé et appareil sont deux blocs l'un sous l'autre (pas d'espace entre eux dans le texte brut).
    expect(cellsOf(root, 1)).toEqual(['5 Nov 2026 10:30', 'Léa', 'ConnexionAppareil : Chrome · Windows']);
    await expect.element(root.getByText('Appareil : Chrome · Windows')).toBeVisible();
    expect(cellsOf(root, 2)).toEqual(['5 Nov 2026 10:30', 'paul@b.fr', 'Appareil lié au compte']);
  });

  it('refus mis en évidence ; membre supprimé ; type inconnu affiché tel quel', async () => {
    const root = await setup({
      entries: [
        entry('e1', 'connexion_refusee_appareil', 'gone'),
        entry('e2', 'nouveau_type' as AuditLogEntry['type'], 'u1'),
      ],
    });
    await expect.element(root.getByText('Connexion refusée : appareil non autorisé')).toHaveClass('refused');
    await expect.element(root.getByText('Membre supprimé')).toBeVisible();
    await expect.element(root.getByText('nouveau_type')).not.toHaveClass('refused');
  });

  it('journal vide, ou suite encore à charger', async () => {
    const empty = await setup();
    await expect.element(empty.getByText('Aucune activité enregistrée pour le moment.')).toBeVisible();

    TestBed.resetTestingModule();
    const more = await setup({ hasMore: true });
    await expect.element(more.getByText('Aucune activité enregistrée pour le moment.')).not.toBeInTheDocument();
    await expect.element(more.getByText('Chargement de la suite…')).toBeInTheDocument();
  });
});
