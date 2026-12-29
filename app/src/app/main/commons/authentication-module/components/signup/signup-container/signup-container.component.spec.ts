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

  it("doit repartir d'un état propre et transmettre l'inscription au store quand le courtier crée son compte", async () => {
    // étant donné
    const root = await open();
    expect(store.resetStatus).toHaveBeenCalled();

    // quand
    await root.getByRole('textbox', { name: /^Nom du cabinet/ }).fill('Cabinet Martin');
    await root.getByRole('textbox', { name: /^Nom complet/ }).fill('Léa Martin');
    await root.getByRole('textbox', { name: /^Email/ }).fill('lea@b.fr');
    await root.getByLabelText(/^Mot de passe/).fill('motdepasse123');
    await root.getByLabelText(/^Confirmer le mot de passe/).fill('motdepasse123');
    await root.getByRole('button', { name: 'Créer mon compte' }).click();

    // alors
    expect(store.signUp).toHaveBeenCalledWith({
      cabinetName: 'Cabinet Martin',
      displayName: 'Léa Martin',
      email: 'lea@b.fr',
      password: 'motdepasse123',
    });
  });

  it("doit masquer le nom du cabinet à créer quand le courtier vient d'un lien d'invitation", async () => {
    // étant donné
    const root = await open('/invitation?cabinet=c1&invitation=i1');

    // alors
    await expect.element(root.getByRole('textbox', { name: /^Nom du cabinet/ })).not.toBeInTheDocument();
  });
});
