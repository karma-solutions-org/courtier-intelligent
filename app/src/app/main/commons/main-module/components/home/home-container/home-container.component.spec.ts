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
  it('doit saluer par le prénom et afficher le tableau de bord du cabinet', async () => {
    // étant donné
    const root = await setup({ displayName: 'Léa Martin' }, 'c1');

    // alors
    await expect.element(root.getByRole('heading', { level: 1 })).toHaveTextContent('Bonjour Léa');
    await expect.element(root.getByText('Tableau de bord')).toBeVisible();
  });

  it("doit signaler l'absence de cabinet, sans tableau de bord, quand le compte n'est rattaché à aucun cabinet", async () => {
    // étant donné
    const root = await setup({ displayName: 'Léa Martin' }, null);

    // alors
    await expect.element(root.getByText("Votre compte n'est rattaché à aucun cabinet pour l'instant.")).toBeVisible();
    await expect.element(root.getByText('Tableau de bord')).not.toBeInTheDocument();
  });

  it("doit saluer simplement quand l'utilisateur n'a pas de nom affiché", async () => {
    // étant donné
    const root = await setup({}, 'c1');

    // alors
    await expect.element(root.getByRole('heading', { level: 1 })).toHaveTextContent('Bonjour');
  });
});
