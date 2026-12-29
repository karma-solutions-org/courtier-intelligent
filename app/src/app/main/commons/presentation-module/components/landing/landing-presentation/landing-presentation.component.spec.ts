import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { LANDING_PAGE_STRUCTURE } from '../landing-page.structure';
import { LandingPresentationComponent } from './landing-presentation.component';

async function setup(isAuthenticated: boolean) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(LandingPresentationComponent);
  fixture.componentRef.setInput('isAuthenticated', isAuthenticated);
  fixture.componentRef.setInput('signinUrl', '/connexion');
  fixture.componentRef.setInput('signupUrl', '/inscription');
  fixture.componentRef.setInput('homeUrl', '/espace');
  await fixture.whenStable();
  return page.elementLocator(fixture.nativeElement);
}

const hrefs = (root: Awaited<ReturnType<typeof setup>>, name: string | RegExp) =>
  root
    .getByRole('link', { name })
    .elements()
    .map(link => link.getAttribute('href'));

describe('LandingPresentationComponent', () => {
  it('doit proposer au visiteur connexion et inscription, et mener les appels à l’action à la connexion', async () => {
    // étant donné
    const root = await setup(false);

    // alors
    expect(hrefs(root, /Connexion/)).toEqual(['/connexion']);
    expect(hrefs(root, "S'inscrire")).toEqual(['/inscription']);
    // Appel du haut de page et bandeau du bas (même libellé « Se connecter »).
    expect(hrefs(root, LANDING_PAGE_STRUCTURE.hero.primaryCta)).toEqual(['/connexion', '/connexion']);
    await expect.element(root.getByRole('link', { name: /Mon espace/ })).not.toBeInTheDocument();
  });

  it('doit montrer « Mon espace » partout, sans connexion ni inscription, à un utilisateur connecté', async () => {
    // étant donné
    const root = await setup(true);

    // alors
    expect(hrefs(root, /Mon espace/)).toEqual(['/espace', '/espace', '/espace']);
    await expect.element(root.getByRole('link', { name: /Connexion/ })).not.toBeInTheDocument();
    await expect.element(root.getByRole('link', { name: "S'inscrire" })).not.toBeInTheDocument();
  });

  it('doit naviguer vers les sections de la page', async () => {
    // étant donné
    const root = await setup(false);

    // alors
    const nav = root.getByRole('navigation', { name: 'Navigation principale' });
    expect(nav.getByRole('link').elements().map(link => link.getAttribute('href'))).toEqual(
      LANDING_PAGE_STRUCTURE.nav.map(item => `/#${item.fragment}`),
    );
  });

  it('doit afficher toutes les sections de présentation', async () => {
    // étant donné
    const root = await setup(false);

    // alors
    await expect.element(root.getByRole('heading', { level: 1, name: /Sans ressaisir\.$/ })).toBeVisible();
    for (const title of [
      LANDING_PAGE_STRUCTURE.steps.title,
      LANDING_PAGE_STRUCTURE.features.title,
      LANDING_PAGE_STRUCTURE.extension.title,
      LANDING_PAGE_STRUCTURE.compliance.title,
      LANDING_PAGE_STRUCTURE.cta.title,
    ]) {
      await expect.element(root.getByRole('heading', { name: title, level: 2 })).toBeVisible();
    }
    await expect.element(root.getByText(LANDING_PAGE_STRUCTURE.stats[0].label)).toBeVisible();
  });
});
