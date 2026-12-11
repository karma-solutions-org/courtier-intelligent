import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { AuthStore } from '../../../store/auth.store';
import { fakeAuthStore, FakeAuthStore } from '../../../../../../core/utils/unit-test-utils/mocks/fake-auth-store';
import { ForgetPasswordContainerComponent } from './forget-password-container.component';

describe('ForgetPasswordContainerComponent', () => {
  let store: FakeAuthStore;

  async function open() {
    store = fakeAuthStore();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AuthStore, useValue: store },
      ],
    });
    const fixture = TestBed.createComponent(ForgetPasswordContainerComponent);
    await fixture.whenStable();
    return { fixture, root: page.elementLocator(fixture.nativeElement) };
  }

  it("repart d'un état propre et demande le lien de réinitialisation", async () => {
    const { root } = await open();
    expect(store.resetStatus).toHaveBeenCalled();

    await root.getByRole('textbox', { name: /^Email/ }).fill('lea@b.fr');
    await root.getByRole('button', { name: 'Envoyer le lien' }).click();
    expect(store.sendPasswordReset).toHaveBeenCalledWith('lea@b.fr');
  });

  it('affiche la confirmation du store', async () => {
    const { fixture, root } = await open();
    store.resetEmailSent.set(true);
    await fixture.whenStable();
    await expect.element(root.getByRole('status')).toHaveTextContent('Si un compte existe pour cet email, un lien de réinitialisation vient de vous être envoyé.');
  });
});
