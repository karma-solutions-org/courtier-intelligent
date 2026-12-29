import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { NotFoundPresentationComponent } from './not-found-presentation.component';

describe('NotFoundPresentationComponent', () => {
  it("doit expliquer l'erreur et ramener à l'accueil", async () => {
    // étant donné
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(NotFoundPresentationComponent);
    await fixture.whenStable();
    const root = page.elementLocator(fixture.nativeElement);

    // alors
    await expect.element(root.getByText('404')).toBeVisible();
    await expect.element(root.getByRole('heading', { name: "Cette page n'existe pas" })).toBeVisible();
    await expect.element(root.getByRole('img', { name: 'Courtier Intelligent' })).toBeVisible();
    await expect.element(root.getByRole('link', { name: "Retour à l'accueil" })).toHaveAttribute('href', '/');
  });
});
