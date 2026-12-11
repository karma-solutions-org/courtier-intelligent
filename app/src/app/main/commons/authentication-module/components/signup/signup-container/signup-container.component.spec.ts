import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { AuthStore } from '../../../store/auth.store';
import { fakeAuthStore, FakeAuthStore } from '../../../../../../core/utils/unit-test-utils/mocks/fake-auth-store';
import { SignupContainerComponent } from './signup-container.component';

describe('SignupContainerComponent', () => {
  let store: FakeAuthStore;

  async function open(redirectUrl: string | null = null) {
    store = fakeAuthStore();
    store.redirectUrl.set(redirectUrl);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AuthStore, useValue: store },
      ],
    });
    const fixture = TestBed.createComponent(SignupContainerComponent);
    await fixture.whenStable();
    return page.elementLocator(fixture.nativeElement);
  }

  it("repart d'un état propre et transmet l'inscription au store", async () => {
    const root = await open();
    expect(store.resetStatus).toHaveBeenCalled();

    await root.getByRole('textbox', { name: /^Nom du cabinet/ }).fill('Cabinet Martin');
    await root.getByRole('textbox', { name: /^Nom complet/ }).fill('Léa Martin');
    await root.getByRole('textbox', { name: /^Email/ }).fill('lea@b.fr');
    await root.getByLabelText(/^Mot de passe/).fill('motdepasse123');
    await root.getByLabelText(/^Confirmer le mot de passe/).fill('motdepasse123');
    await root.getByRole('button', { name: 'Créer mon compte' }).click();

    expect(store.signUp).toHaveBeenCalledWith({
      cabinetName: 'Cabinet Martin',
      displayName: 'Léa Martin',
      email: 'lea@b.fr',
      password: 'motdepasse123',
    });
  });

  it("venu d'un lien d'invitation : pas de cabinet à créer", async () => {
    const root = await open('/invitation?cabinet=c1&invitation=i1');
    await expect.element(root.getByRole('textbox', { name: /^Nom du cabinet/ })).not.toBeInTheDocument();
  });
});
