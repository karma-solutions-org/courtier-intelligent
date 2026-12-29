import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { ExtensionPing } from '../../../../../../core/providers/extension.provider';
import { ExtensionIndicatorPresentationComponent } from './extension-indicator-presentation.component';

describe('ExtensionIndicatorPresentationComponent', () => {
  const render = (ping: ExtensionPing | null) => {
    const fixture = TestBed.createComponent(ExtensionIndicatorPresentationComponent);
    fixture.componentRef.setInput('ping', ping);
    return page.elementLocator(fixture.nativeElement);
  };

  it('doit afficher « Extension installée » avec sa version', async () => {
    // étant donné
    const root = render({ status: 'installed', version: '0.1.0', signedIn: false, uid: null });

    // alors
    await expect.element(root.getByText('Extension installée')).toBeVisible();
    await expect.element(root.getByRole('status')).toHaveAttribute('title', 'Version 0.1.0');
  });

  it('doit signaler une extension non installée', async () => {
    // étant donné
    const root = render({ status: 'absent' });

    // alors
    await expect.element(root.getByText('Extension non installée')).toBeVisible();
    await expect.element(root.getByText('Extension installée')).not.toBeInTheDocument();
  });

  it.each([null, { status: 'unsupported' }, { status: 'unconfigured' }] as (ExtensionPing | null)[])(
    "doit masquer l'indicateur quand la détection est impossible ou pas encore faite (%j)",
    async ping => {
      // étant donné
      const root = render(ping);

      // alors
      await expect.element(root.getByRole('status')).not.toBeInTheDocument();
    },
  );
});
