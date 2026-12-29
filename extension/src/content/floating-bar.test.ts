import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeForm } from '../engine/analyzer';
import { findNextButton } from '../engine/steps';
import { createFloatingBar } from './floating-bar';

/** La racine fermée n'est pas accessible depuis la page : on la récupère à sa création, pour les tests seulement. */
function mountBar(actions = { pause: vi.fn(), resume: vi.fn(), save: vi.fn(async () => true) }) {
  let root: ShadowRoot | null = null;
  const original = Element.prototype.attachShadow;
  const spy = vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (this: Element, init) {
    root = original.call(this, init);
    return root;
  });
  const bar = createFloatingBar(document, actions);
  spy.mockRestore();
  const button = (action: string) => root!.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!;
  return { bar, actions, button, status: () => root!.querySelector('.status')!.textContent };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('createFloatingBar', () => {
  it('doit appeler l’extension et proposer Reprendre quand le courtier clique sur Pause', () => {
    // étant donné
    const { actions, button, status } = mountBar();

    // quand
    button('pause').click();

    // alors
    expect(actions.pause).toHaveBeenCalledOnce();
    expect(button('pause').getAttribute('aria-label')).toContain('Reprendre');
    expect(status()).toContain('En pause');
  });

  it('doit appeler l’extension et reproposer la pause quand le courtier clique sur Reprendre', () => {
    // étant donné
    const { actions, button } = mountBar();
    button('pause').click();

    // quand
    button('pause').click();

    // alors
    expect(actions.resume).toHaveBeenCalledOnce();
    expect(button('pause').getAttribute('aria-label')).toContain('pause');
  });

  it('doit cacher Sauvegarder tant qu’aucun tarif n’est affiché', () => {
    // étant donné
    const { button } = mountBar();

    // alors
    expect(button('save').classList.contains('hidden')).toBe(true);
  });

  it('doit montrer Sauvegarder quand un tarif est affiché', () => {
    // étant donné
    const { bar, button } = mountBar();

    // quand
    bar.setSaveVisible(true);

    // alors
    expect(button('save').classList.contains('hidden')).toBe(false);
  });

  it('doit lancer la lecture du tarif quand le courtier clique sur Sauvegarder', async () => {
    // étant donné
    const { actions, button, status } = mountBar();

    // quand
    button('save').click();

    // alors
    expect(actions.save).toHaveBeenCalledOnce();
    expect(status()).toContain('Lecture du tarif');
    expect(button('save').textContent).toBe('');
  });

  it('doit garder une seule barre par page quand elle est créée deux fois', () => {
    // étant donné
    mountBar();

    // quand
    mountBar();

    // alors
    expect(document.querySelectorAll('[data-courtier-intelligent-bar]')).toHaveLength(1);
  });

  it('doit retirer la barre quand destroy est appelé', () => {
    // étant donné
    mountBar();
    const { bar } = mountBar();

    // quand
    bar.destroy();

    // alors
    expect(document.querySelectorAll('[data-courtier-intelligent-bar]')).toHaveLength(0);
  });

  it('doit rester invisible pour l’analyse du formulaire et la recherche du bouton « Suivant »', () => {
    // étant donné
    document.body.innerHTML = '<form><label for="n">Nom</label><input id="n" /><button type="button">Suivant</button></form>';

    // quand
    mountBar();

    // alors
    expect(analyzeForm(document).fields).toHaveLength(1);
    expect(findNextButton(document)?.textContent).toBe('Suivant');
    expect(document.body.textContent).not.toContain('Sauvegarder');
  });
});
