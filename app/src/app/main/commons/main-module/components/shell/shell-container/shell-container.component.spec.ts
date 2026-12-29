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

  describe('étant donné un courtier connecté', () => {
    it('doit afficher dans la barre du haut le nom, le rôle, le logo du cabinet et l’extension', async () => {
      // étant donné
      const { topbar } = await setup();

      // alors
      expect(topbar.displayName()).toBe('Léa Martin');
      expect(topbar.email()).toBe('lea@b.fr');
      expect(topbar.roleLabel()).toBe('Courtier');
      expect(topbar.logoUrl()).toBe('https://cdn/logo.png');
      expect(topbar.extension()).toEqual({ status: 'absent' });
    });

    it('doit masquer les paramètres dans le menu', async () => {
      // étant donné
      const courtier = await setup({ role: 'courtier' });
      const labels = (s: SidebarPresentationComponent) => s.sections().flatMap(section => section.items.map(item => item.label));

      // alors
      expect(labels(courtier.sidebar)).not.toContain('Paramètres');
    });

    it('doit le déconnecter quand il se déconnecte depuis la barre du haut ou le menu', async () => {
      // étant donné
      const { topbar, sidebar } = await setup();

      // quand
      topbar.signedOut.emit();
      sidebar.signedOut.emit();

      // alors
      expect(auth.signOut).toHaveBeenCalledTimes(2);
    });

    it("doit masquer le bandeau de limite d'utilisateurs hors délai de grâce", async () => {
      // étant donné
      const normal = await setup();

      // alors
      expect(normal.find(LimitBannerPresentationComponent)).toBeUndefined();
    });
  });

  it("doit afficher l'email à défaut de nom, et « Aucun cabinet » comme rôle, quand l'utilisateur n'a ni nom ni cabinet", async () => {
    // étant donné
    const noName = await setup({ user: { email: 'paul@b.fr' }, role: null });

    // alors
    expect(noName.topbar.displayName()).toBe('paul@b.fr');
    expect(noName.topbar.roleLabel()).toBe('Aucun cabinet');
  });

  it("doit montrer les paramètres et la corbeille dans le menu de l'admin", async () => {
    // étant donné
    const admin = await setup({ role: 'admin' });
    const labels = (s: SidebarPresentationComponent) => s.sections().flatMap(section => section.items.map(item => item.label));

    // alors
    expect(labels(admin.sidebar)).toEqual(expect.arrayContaining(['Paramètres', 'Corbeille']));
  });

  it.each([
    ['/espace/clients/a1?tab=1', 'Devis'],
    ['/espace/dossiers/d1', 'Dossiers'],
    ['/espace/dossiers/a-traiter', 'Mes dossiers à traiter'],
    ['/espace/tableau-de-bord', 'Tableau de bord'],
    ['/ailleurs', ''],
  ])('doit afficher pour la page %s le module « %s » dans la barre du haut', async (url, title) => {
    // étant donné
    const { topbar } = await setup({ url });

    // alors
    expect(topbar.moduleTitle()).toBe(title);
  });

  it('doit mettre à jour le module de la barre du haut quand le courtier navigue', async () => {
    // étant donné
    const { fixture, topbar } = await setup({ url: '/espace' });

    // quand
    await TestBed.inject(Router).navigateByUrl('/espace/clients');
    await fixture.whenStable();

    // alors
    expect(topbar.moduleTitle()).toBe('Devis');
  });

  it('doit masquer le bouton de menu sur grand écran', async () => {
    // étant donné
    const desktop = await setup({ mobile: false });

    // alors
    expect(desktop.topbar.showMenuButton()).toBe(false);
  });

  it('doit afficher le bouton de menu sur petit écran', async () => {
    // étant donné
    const mobile = await setup({ mobile: true });

    // alors
    expect(mobile.topbar.showMenuButton()).toBe(true);
  });

  it("doit afficher le bandeau de limite d'utilisateurs pendant ou après le délai de grâce", async () => {
    // étant donné
    const graceEndsAt = new Date('2999-01-01').getTime();
    const limited = await setup({ role: 'admin', graceEndsAt });

    // alors
    const banner = limited.find(LimitBannerPresentationComponent)!;
    expect([banner.graceEndsAt(), banner.maxUtilisateurs(), banner.role()]).toEqual([graceEndsAt, 3, 'admin']);
  });
});
