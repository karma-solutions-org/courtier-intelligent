import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { AuthStore } from '../../../store/auth.store';
import { fakeAuthStore } from '../../../../../../core/utils/unit-test-utils/mocks/fake-auth-store';
import { SessionIssueContainerComponent } from './session-issue-container.component';

describe('SessionIssueContainerComponent', () => {
  async function open(issue: string, notice: string | null) {
    const store = fakeAuthStore();
    store.sessionNotice.set(notice);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: store },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { issue } } } },
      ],
    });
    const fixture = TestBed.createComponent(SessionIssueContainerComponent);
    await fixture.whenStable();
    return page.elementLocator(fixture.nativeElement);
  }

  it("affiche l'écran prévu par la route, avec la précision du store", async () => {
    const root = await open('device_not_authorized', 'Compte lié à un autre poste.');
    await expect.element(root.getByRole('heading', { name: 'Appareil non autorisé' })).toBeVisible();
    await expect.element(root.getByText('Compte lié à un autre poste.')).toBeVisible();
  });

  it('session ouverte ailleurs', async () => {
    const root = await open('session_replaced', null);
    await expect.element(root.getByRole('heading', { name: 'Session ouverte ailleurs' })).toBeVisible();
  });
});
