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

  it("repart d'un état propre et transmet les identifiants au store", async () => {
    const root = await open();
    expect(store.resetStatus).toHaveBeenCalled();

    await root.getByRole('textbox', { name: 'Email' }).fill('lea@b.fr');
    await root.getByLabelText('Mot de passe', { exact: true }).fill('secret123');
    await root.getByRole('button', { name: 'Se connecter' }).click();

    expect(store.signIn).toHaveBeenCalledWith({ email: 'lea@b.fr', password: 'secret123' });
  });

  it('affiche le message laissé par une déconnexion automatique', async () => {
    const root = await open('Votre session a été fermée.');
    await expect.element(root.getByRole('status')).toHaveTextContent('Votre session a été fermée.');
  });

  it("propose le mot de passe oublié et l'inscription", async () => {
    const root = await open();
    await expect.element(root.getByRole('link', { name: /oublié/i })).toHaveAttribute('href', '/mot-de-passe-oublie');
    await expect.element(root.getByRole('link', { name: /compte/i })).toHaveAttribute('href', '/inscription');
  });
});
