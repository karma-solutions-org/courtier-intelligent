import { BreakpointObserver } from '@angular/cdk/layout';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { UserRole } from '@shared';
import { of } from 'rxjs';
import { ExtensionStore } from '../../../../extension-module/store/extension.store';
import { AuthStore } from '../../../../authentication-module/store/auth.store';
import { CabinetStatusStore } from '../../../store/cabinet-status.store';
import { LimitBannerPresentationComponent } from '../limit-banner-presentation/limit-banner-presentation.component';
import { SidebarPresentationComponent } from '../sidebar-presentation/sidebar-presentation.component';
import { TopbarPresentationComponent } from '../topbar-presentation/topbar-presentation.component';
import { ShellContainerComponent } from './shell-container.component';

interface Options {
  role?: UserRole | null;
  user?: { displayName?: string; email?: string } | null;
  url?: string;
  mobile?: boolean;
  graceEndsAt?: number | null;
}

describe('ShellContainerComponent', () => {
  let auth: { role: ReturnType<typeof signal<UserRole | null>>; user: ReturnType<typeof signal>; signOut: ReturnType<typeof vi.fn> };

  async function setup({ role = 'courtier', user = { displayName: 'Léa Martin', email: 'lea@b.fr' }, url = '/espace', mobile = false, graceEndsAt = null }: Options = {}) {
    auth = { role: signal<UserRole | null>(role), user: signal(user), signOut: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AuthStore, useValue: auth },
        { provide: ExtensionStore, useValue: { ping: signal({ status: 'absent' }) } },
        {
          provide: CabinetStatusStore,
          useValue: { cabinet: signal({ logoPath: 'https://cdn/logo.png' }), graceEndsAt: signal(graceEndsAt), maxUtilisateurs: signal(3) },
        },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: mobile, breakpoints: {} }) } },
      ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(ShellContainerComponent);
    await fixture.whenStable();
    const find = <T>(type: new (...args: never[]) => T) => fixture.debugElement.query(By.directive(type))?.componentInstance as T | undefined;
    return { fixture, topbar: find(TopbarPresentationComponent)!, sidebar: find(SidebarPresentationComponent)!, find };
  }

  it('barre du haut : nom (email à défaut), rôle, logo du cabinet, extension', async () => {
    const { topbar } = await setup();
    expect(topbar.displayName()).toBe('Léa Martin');
    expect(topbar.email()).toBe('lea@b.fr');
    expect(topbar.roleLabel()).toBe('Courtier');
    expect(topbar.logoUrl()).toBe('https://cdn/logo.png');
    expect(topbar.extension()).toEqual({ status: 'absent' });

    TestBed.resetTestingModule();
    const noName = await setup({ user: { email: 'paul@b.fr' }, role: null });
    expect(noName.topbar.displayName()).toBe('paul@b.fr');
    expect(noName.topbar.roleLabel()).toBe('Aucun cabinet');
  });

  it('menu selon le rôle', async () => {
    const courtier = await setup({ role: 'courtier' });
    const labels = (s: SidebarPresentationComponent) => s.sections().flatMap(section => section.items.map(item => item.label));
    expect(labels(courtier.sidebar)).not.toContain('Paramètres');

    TestBed.resetTestingModule();
    const admin = await setup({ role: 'admin' });
    expect(labels(admin.sidebar)).toEqual(expect.arrayContaining(['Paramètres', 'Corbeille']));
  });

  describe('module affiché dans la barre du haut', () => {
    it.each([
      ['/espace/clients/a1?tab=1', 'Devis'],
      ['/espace/dossiers/d1', 'Dossiers'],
      ['/espace/dossiers/a-traiter', 'Mes dossiers à traiter'],
      ['/espace/tableau-de-bord', 'Tableau de bord'],
      ['/ailleurs', ''],
    ])('%s → « %s »', async (url, title) => {
      const { topbar } = await setup({ url });
      expect(topbar.moduleTitle()).toBe(title);
    });

    it('suit la navigation', async () => {
      const { fixture, topbar } = await setup({ url: '/espace' });
      await TestBed.inject(Router).navigateByUrl('/espace/clients');
      await fixture.whenStable();
      expect(topbar.moduleTitle()).toBe('Devis');
    });
  });

  it('déconnexion depuis la barre du haut ou le menu', async () => {
    const { topbar, sidebar } = await setup();
    topbar.signedOut.emit();
    sidebar.signedOut.emit();
    expect(auth.signOut).toHaveBeenCalledTimes(2);
  });

  it('bouton de menu seulement sur petit écran', async () => {
    const desktop = await setup({ mobile: false });
    expect(desktop.topbar.showMenuButton()).toBe(false);

    TestBed.resetTestingModule();
    const mobile = await setup({ mobile: true });
    expect(mobile.topbar.showMenuButton()).toBe(true);
  });

  it("bandeau de limite d'utilisateurs seulement pendant ou après le délai de grâce", async () => {
    const normal = await setup();
    expect(normal.find(LimitBannerPresentationComponent)).toBeUndefined();

    TestBed.resetTestingModule();
    const graceEndsAt = new Date('2999-01-01').getTime();
    const limited = await setup({ role: 'admin', graceEndsAt });
    const banner = limited.find(LimitBannerPresentationComponent)!;
    expect([banner.graceEndsAt(), banner.maxUtilisateurs(), banner.role()]).toEqual([graceEndsAt, 3, 'admin']);
  });
});
