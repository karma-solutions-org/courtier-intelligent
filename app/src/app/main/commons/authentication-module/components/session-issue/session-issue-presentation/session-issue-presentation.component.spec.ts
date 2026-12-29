import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { SESSION_ISSUE_PAGE_STRUCTURE } from '../session-issue-page.structure';
import { SessionIssuePresentationComponent } from './session-issue-presentation.component';

async function setup(kind: keyof typeof SESSION_ISSUE_PAGE_STRUCTURE, notice: string | null = null) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(SessionIssuePresentationComponent);
  fixture.componentRef.setInput('content', SESSION_ISSUE_PAGE_STRUCTURE[kind]);
  fixture.componentRef.setInput('notice', notice);
  fixture.componentRef.setInput('signinUrl', '/connexion');
  await fixture.whenStable();
  return page.elementLocator(fixture.nativeElement);
}

describe('SessionIssuePresentationComponent', () => {
  it("doit expliquer l'appareil non autorisé et donner la marche à suivre", async () => {
    // étant donné
    const content = SESSION_ISSUE_PAGE_STRUCTURE.device_not_authorized;
    const root = await setup('device_not_authorized');

    // alors
    await expect.element(root.getByRole('heading', { name: content.title })).toBeVisible();
    await expect.element(root.getByText(content.explanation)).toBeVisible();
    expect(root.getByRole('listitem').elements().map(li => li.textContent?.trim())).toEqual(content.steps);
    await expect.element(root.getByRole('link', { name: 'Retour à la connexion' })).toHaveAttribute('href', '/connexion');
  });

  it('doit afficher la session ouverte ailleurs, avec la précision du serveur', async () => {
    // étant donné
    const root = await setup('session_replaced', 'Un administrateur a réinitialisé votre appareil.');

    // alors
    await expect.element(root.getByRole('heading', { name: 'Session ouverte ailleurs' })).toBeVisible();
    await expect.element(root.getByText('Un administrateur a réinitialisé votre appareil.')).toBeVisible();
  });
});
