import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { page } from 'vitest/browser';
import { NavSection } from '../navigation.structure';
import { SidebarPresentationComponent } from './sidebar-presentation.component';

const SECTIONS: NavSection[] = [
  { title: 'Activité', items: [{ label: 'Tableau de bord', icon: 'dashboard', url: '/espace', roles: ['admin', 'courtier'] }] },
  {
    title: 'Portefeuille',
    items: [
      { label: 'Clients', icon: 'people', url: '/espace/clients', roles: ['admin', 'courtier'] },
      { label: 'Dossiers', icon: 'folder', url: '/espace/dossiers', roles: ['admin', 'courtier'] },
    ],
  },
];

async function setup() {
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
  await TestBed.inject(Router).navigateByUrl('/espace/clients');
  const fixture = TestBed.createComponent(SidebarPresentationComponent);
  fixture.componentRef.setInput('sections', SECTIONS);
  const events: string[] = [];
  fixture.componentInstance.navigated.subscribe(() => events.push('navigated'));
  fixture.componentInstance.signedOut.subscribe(() => events.push('signedOut'));
  await fixture.whenStable();
  return { nav: page.elementLocator(fixture.nativeElement).getByRole('navigation', { name: 'Menu principal' }), root: page.elementLocator(fixture.nativeElement), events };
}

describe('SidebarPresentationComponent', () => {
  it('une seule liste, toutes sections confondues, sans titres de section', async () => {
    const { nav } = await setup();
    const links = nav.getByRole('link');
    expect(links.elements().map(link => link.getAttribute('href'))).toEqual(['/espace', '/espace/clients', '/espace/dossiers']);
    await expect.element(nav.getByText('Portefeuille')).not.toBeInTheDocument();
  });

  it('entrée de la page courante signalée', async () => {
    const { nav } = await setup();
    await expect.element(nav.getByRole('link', { name: /Clients/ })).toHaveAttribute('aria-current', 'page');
    await expect.element(nav.getByRole('link', { name: /Dossiers/ })).not.toHaveAttribute('aria-current');
  });

  it('cliquer une entrée le signale (menu mobile refermé) ; déconnexion', async () => {
    const { nav, root, events } = await setup();
    await nav.getByRole('link', { name: /Dossiers/ }).click();
    await root.getByRole('button', { name: /Déconnexion/ }).click();
    expect(events).toEqual(['navigated', 'signedOut']);
  });
});
