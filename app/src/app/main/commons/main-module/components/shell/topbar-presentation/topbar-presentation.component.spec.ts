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
  it('doit afficher le module courant quand il est connu', async () => {
    // étant donné
    const named = await setup({ moduleTitle: 'Clients' });

    // alors
    await expect.element(named.root.getByRole('navigation', { name: 'Module courant' })).toHaveTextContent('Clients');
  });

  it("doit masquer le module courant quand il n'est pas connu", async () => {
    // étant donné
    const none = await setup();

    // alors
    await expect.element(none.root.getByRole('navigation', { name: 'Module courant' })).not.toBeInTheDocument();
  });

  it('doit masquer le bouton de menu (mobile) par défaut', async () => {
    // étant donné
    const hidden = await setup();

    // alors
    await expect.element(hidden.root.getByRole('button', { name: 'Ouvrir le menu' })).not.toBeInTheDocument();
  });

  it('doit émettre l’ouverture du menu quand le bouton de menu (mobile) est demandé puis cliqué', async () => {
    // étant donné
    const shown = await setup({ showMenuButton: true });

    // quand
    await shown.root.getByRole('button', { name: 'Ouvrir le menu' }).click();

    // alors
    expect(shown.events).toEqual(['menu']);
  });

  it("doit afficher dans l'avatar les initiales du nom", async () => {
    // étant donné
    const name = await setup();

    // alors
    await expect.element(name.root.getByRole('button', { name: 'Menu utilisateur LM' })).toHaveTextContent('LM');
  });

  it("doit afficher dans l'avatar les initiales de l'email quand il sert de nom", async () => {
    // étant donné
    const email = await setup({ displayName: 'paul.durand@b.fr' });

    // alors
    await expect.element(email.root.getByRole('button', { name: 'Menu utilisateur PD' })).toHaveTextContent('PD');
  });

  it("doit afficher le logo du cabinet dans l'avatar s'il existe", async () => {
    // étant donné
    const logo = await setup({ logoUrl: 'https://cdn/logo.png' });

    // alors
    await expect.element(logo.root.getByRole('img', { name: 'Logo du cabinet' })).toHaveAttribute('src', 'https://cdn/logo.png');
  });

  it("doit montrer l'identité, le rôle et l'email dans le menu utilisateur, puis émettre la déconnexion quand l'utilisateur se déconnecte", async () => {
    // étant donné
    const { root, events } = await setup();

    // quand
    await root.getByRole('button', { name: /^Menu utilisateur/ }).click();

    // alors
    const menu = page.getByRole('menu');
    await expect.element(menu.getByText('Léa Martin')).toBeVisible();
    await expect.element(menu.getByText('Administrateur')).toBeVisible();
    await expect.element(menu.getByText('lea@b.fr')).toBeVisible();

    // quand
    await menu.getByRole('menuitem', { name: /Se déconnecter/ }).click();

    // alors
    expect(events).toEqual(['signedOut']);
  });

  it("doit masquer l'état de l'extension Chrome tant que la détection n'a pas répondu", async () => {
    // étant donné
    const unknown = await setup();

    // alors
    await expect.element(unknown.root.getByText(/Extension/)).not.toBeInTheDocument();
  });

  it('doit signaler une extension Chrome non installée', async () => {
    // étant donné
    const absent = await setup({ extension: { status: 'absent' } });

    // alors
    await expect.element(absent.root.getByText('Extension non installée')).toBeVisible();
  });

  it('doit signaler une extension Chrome installée', async () => {
    // étant donné
    const installed = await setup({ extension: { status: 'installed', version: '1.4.0', signedIn: true, uid: 'u1' } });

    // alors
    await expect.element(installed.root.getByText('Extension installée')).toBeVisible();
  });
});
