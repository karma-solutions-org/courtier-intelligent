import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { page } from 'vitest/browser';
import { TopbarPresentationComponent } from './topbar-presentation.component';

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(TopbarPresentationComponent);
  const all = { displayName: 'Léa Martin', roleLabel: 'Administrateur', email: 'lea@b.fr', ...inputs };
  for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
  const events: string[] = [];
  fixture.componentInstance.menuToggled.subscribe(() => events.push('menu'));
  fixture.componentInstance.signedOut.subscribe(() => events.push('signedOut'));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), events };
}

describe('TopbarPresentationComponent', () => {
  it('module courant affiché quand il est connu', async () => {
    const named = await setup({ moduleTitle: 'Clients' });
    await expect.element(named.root.getByRole('navigation', { name: 'Module courant' })).toHaveTextContent('Clients');

    TestBed.resetTestingModule();
    const none = await setup();
    await expect.element(none.root.getByRole('navigation', { name: 'Module courant' })).not.toBeInTheDocument();
  });

  it('bouton de menu (mobile) seulement sur demande', async () => {
    const hidden = await setup();
    await expect.element(hidden.root.getByRole('button', { name: 'Ouvrir le menu' })).not.toBeInTheDocument();

    TestBed.resetTestingModule();
    const shown = await setup({ showMenuButton: true });
    await shown.root.getByRole('button', { name: 'Ouvrir le menu' }).click();
    expect(shown.events).toEqual(['menu']);
  });

  it("avatar : initiales du nom (ou de l'email), logo du cabinet s'il existe", async () => {
    const name = await setup();
    await expect.element(name.root.getByRole('button', { name: 'Menu utilisateur' })).toHaveTextContent('LM');

    TestBed.resetTestingModule();
    const email = await setup({ displayName: 'paul.durand@b.fr' });
    await expect.element(email.root.getByRole('button', { name: 'Menu utilisateur' })).toHaveTextContent('PD');

    TestBed.resetTestingModule();
    const logo = await setup({ logoUrl: 'https://cdn/logo.png' });
    await expect.element(logo.root.getByRole('img', { name: 'Logo du cabinet' })).toHaveAttribute('src', 'https://cdn/logo.png');
  });

  it('menu utilisateur : identité, rôle, email, puis déconnexion', async () => {
    const { root, events } = await setup();
    await root.getByRole('button', { name: 'Menu utilisateur' }).click();
    const menu = page.getByRole('menu');
    await expect.element(menu.getByText('Léa Martin')).toBeVisible();
    await expect.element(menu.getByText('Administrateur')).toBeVisible();
    await expect.element(menu.getByText('lea@b.fr')).toBeVisible();
    await menu.getByRole('menuitem', { name: /Se déconnecter/ }).click();
    expect(events).toEqual(['signedOut']);
  });

  it("état de l'extension Chrome : rien tant que la détection n'a pas répondu", async () => {
    const unknown = await setup();
    await expect.element(unknown.root.getByText(/Extension/)).not.toBeInTheDocument();

    TestBed.resetTestingModule();
    const absent = await setup({ extension: { status: 'absent' } });
    await expect.element(absent.root.getByText('Extension non installée')).toBeVisible();

    TestBed.resetTestingModule();
    const installed = await setup({ extension: { status: 'installed', version: '1.4.0', signedIn: true, uid: 'u1' } });
    await expect.element(installed.root.getByText('Extension installée')).toBeVisible();
  });
});
