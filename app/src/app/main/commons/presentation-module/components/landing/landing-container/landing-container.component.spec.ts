import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../../../authentication-module/store/auth.store';
import { LandingPresentationComponent } from '../landing-presentation/landing-presentation.component';
import { LandingContainerComponent } from './landing-container.component';

describe('LandingContainerComponent', () => {
  it('liens de connexion, inscription et espace ; suit la connexion', async () => {
    const isAuthenticated = signal(false);
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthStore, useValue: { isAuthenticated } }] });
    const fixture = TestBed.createComponent(LandingContainerComponent);
    await fixture.whenStable();
    const view = fixture.debugElement.query(By.directive(LandingPresentationComponent)).componentInstance as LandingPresentationComponent;

    expect([view.signinUrl(), view.signupUrl(), view.homeUrl()]).toEqual(['/connexion', '/inscription', '/espace']);
    expect(view.isAuthenticated()).toBe(false);

    isAuthenticated.set(true);
    await fixture.whenStable();
    expect(view.isAuthenticated()).toBe(true);
  });
});
