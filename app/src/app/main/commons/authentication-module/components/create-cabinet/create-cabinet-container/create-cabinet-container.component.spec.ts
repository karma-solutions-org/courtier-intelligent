import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { page } from 'vitest/browser';
import { AuthStore } from '../../../store/auth.store';
import { fakeAuthStore, FakeAuthStore } from '../../../../../../core/utils/unit-test-utils/mocks/fake-auth-store';
import { CreateCabinetContainerComponent } from './create-cabinet-container.component';

describe('CreateCabinetContainerComponent', () => {
  let store: FakeAuthStore;

  async function open(emailVerified: boolean) {
    store = fakeAuthStore({ uid: 'u1', email: 'lea@b.fr', emailVerified, cabinetId: null });
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AuthStore, useValue: store },
      ],
    });
    const fixture = TestBed.createComponent(CreateCabinetContainerComponent);
    await fixture.whenStable();
    return page.elementLocator(fixture.nativeElement);
  }

  it("email pas vérifié : attend le clic sur le lien, et permet de le renvoyer", async () => {
    const root = await open(false);
    expect(store.resetStatus).toHaveBeenCalled();
    expect(store.watchEmailVerification).toHaveBeenCalled();
    await expect.element(root.getByText('lea@b.fr')).toBeVisible();

    await root.getByRole('button', { name: 'Renvoyer le lien' }).click();
    expect(store.resendEmailVerification).toHaveBeenCalled();
  });

  it("email vérifié : crée le cabinet avec le nom saisi à l'inscription", async () => {
    const root = await open(true);
    expect(store.watchEmailVerification).not.toHaveBeenCalled();
    await expect.element(root.getByRole('textbox', { name: /^Nom du cabinet/ })).toHaveValue('Cabinet Martin');

    await root.getByRole('button', { name: 'Créer mon cabinet' }).click();
    expect(store.createCabinet).toHaveBeenCalledWith('Cabinet Martin');
  });

  it('se déconnecter', async () => {
    const root = await open(true);
    await root.getByRole('button', { name: 'Se déconnecter' }).click();
    expect(store.signOut).toHaveBeenCalled();
  });
});
