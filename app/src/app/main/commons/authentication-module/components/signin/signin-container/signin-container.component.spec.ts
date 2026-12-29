import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { AuthStore } from '../../../store/auth.store';
import { fakeAuthStore, FakeAuthStore } from '../../../../../../core/utils/unit-test-utils/mocks/fake-auth-store';
import { SigninContainerComponent } from './signin-container.component';

describe('SigninContainerComponent', () => {
  let store: FakeAuthStore;

  async function open(notice: string | null = null) {
    store = fakeAuthStore();
    store.sessionNotice.set(notice);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AuthStore, useValue: store },
      ],
    });
    const fixture = TestBed.createComponent(SigninContainerComponent);
    await fixture.whenStable();
    return page.elementLocator(fixture.nativeElement);
  }

  it("doit repartir d'un état propre et transmettre les identifiants au store quand le courtier se connecte", async () => {
    // étant donné
    const root = await open();
    expect(store.resetStatus).toHaveBeenCalled();

    // quand
    await root.getByRole('textbox', { name: 'Email' }).fill('lea@b.fr');
    await root.getByLabelText('Mot de passe', { exact: true }).fill('secret123');
    await root.getByRole('button', { name: 'Se connecter' }).click();

    // alors
    expect(store.signIn).toHaveBeenCalledWith({ email: 'lea@b.fr', password: 'secret123' });
  });

  it('doit afficher le message laissé par une déconnexion automatique', async () => {
    // étant donné
    const root = await open('Votre session a été fermée.');

    // alors
    await expect.element(root.getByRole('status')).toHaveTextContent('Votre session a été fermée.');
  });

  it("doit proposer le mot de passe oublié et l'inscription", async () => {
    // étant donné
    const root = await open();

    // alors
    await expect.element(root.getByRole('link', { name: /oublié/i })).toHaveAttribute('href', '/mot-de-passe-oublie');
    await expect.element(root.getByRole('link', { name: /compte/i })).toHaveAttribute('href', '/inscription');
  });
});
