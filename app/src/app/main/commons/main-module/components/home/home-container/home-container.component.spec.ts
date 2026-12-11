import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { DashboardContainerComponent } from '../../../../../cabinet/dashboard-module/components/dashboard/dashboard-container/dashboard-container.component';
import { AuthStore } from '../../../../authentication-module/store/auth.store';
import { HomeContainerComponent } from './home-container.component';

/** Remplace le tableau de bord (testé à part, avec son propre store). */
@Component({ selector: 'app-dashboard-container', template: '<p>Tableau de bord</p>' })
class DashboardStubComponent {}

async function setup(user: { displayName?: string } | null, cabinetId: string | null) {
  TestBed.configureTestingModule({ providers: [{ provide: AuthStore, useValue: { user: signal(user), cabinetId: signal(cabinetId) } }] });
  TestBed.overrideComponent(HomeContainerComponent, {
    remove: { imports: [DashboardContainerComponent] },
    add: { imports: [DashboardStubComponent] },
  });
  const fixture = TestBed.createComponent(HomeContainerComponent);
  await fixture.whenStable();
  return page.elementLocator(fixture.nativeElement);
}

describe('HomeContainerComponent', () => {
  it('salue par le prénom et affiche le tableau de bord du cabinet', async () => {
    const root = await setup({ displayName: 'Léa Martin' }, 'c1');
    await expect.element(root.getByRole('heading', { level: 1 })).toHaveTextContent('Bonjour Léa');
    await expect.element(root.getByText('Tableau de bord')).toBeVisible();
  });

  it('sans cabinet : le signale, pas de tableau de bord', async () => {
    const root = await setup({ displayName: 'Léa Martin' }, null);
    await expect.element(root.getByText("Votre compte n'est rattaché à aucun cabinet pour l'instant.")).toBeVisible();
    await expect.element(root.getByText('Tableau de bord')).not.toBeInTheDocument();
  });

  it('sans nom affiché : salutation simple', async () => {
    const root = await setup({}, 'c1');
    await expect.element(root.getByRole('heading', { level: 1 })).toHaveTextContent('Bonjour');
  });
});
