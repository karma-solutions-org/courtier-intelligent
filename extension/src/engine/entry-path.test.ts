import { matchesUrlPattern, sanitizeCatalogEntryPath, sanitizeEntry, sanitizeNavAction, urlPatternOf } from '@shared';
import { afterEach, describe, expect, it } from 'vitest';
import { describeClick, findActionTarget } from './entry-path';

const URL = 'https://zeole.zephir.fr/accueil';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('urlPatternOf', () => {
  it('doit garder le chemin sans paramètres, numéros remplacés par *', () => {
    // quand
    const pattern = urlPatternOf('https://x.fr/devis/12345/etape?client=Dupont#top');

    // alors
    expect(pattern).toBe('/devis/*/etape');
  });

  it('doit reconnaître une URL qui suit le motif, et pas une autre', () => {
    // quand
    const matching = matchesUrlPattern('https://x.fr/devis/999/etape', '/devis/*/etape');
    const other = matchesUrlPattern('https://x.fr/accueil', '/devis/*/etape');

    // alors
    expect(matching).toBe(true);
    expect(other).toBe(false);
  });
});

describe('sanitizeNavAction', () => {
  it('doit refuser les boutons qui engagent le client', () => {
    // alors
    expect(sanitizeNavAction({ label: 'Souscrire le contrat', selector: null, urlPattern: '/x' })).toBeNull();
    expect(sanitizeNavAction({ label: 'Payer', selector: null, urlPattern: '/x' })).toBeNull();
    for (const label of ['Valider', 'Valider le devis', 'Confirmer', 'Envoyer', 'Émettre le contrat', "J'accepte", 'Adhérer', 'Finaliser']) {
      expect(sanitizeNavAction({ label, selector: null, urlPattern: '/x' })).toBeNull();
    }
  });

  it('doit garder les boutons de navigation', () => {
    // alors
    expect(sanitizeNavAction({ label: 'Nouveau devis', selector: null, urlPattern: '/x' })).not.toBeNull();
    expect(sanitizeNavAction({ label: 'Tarificateur', selector: '#menu', urlPattern: '/accueil' })).toEqual({
      label: 'Tarificateur',
      selector: '#menu',
      urlPattern: '/accueil',
    });
  });

  it('doit refuser un chemin vide', () => {
    // quand
    const entry = sanitizeEntry([]);

    // alors
    expect(entry).toBeNull();
  });
});

describe('describeClick', () => {
  it('doit décrire un clic sur un lien de menu (texte, position, page)', () => {
    // étant donné
    document.body.innerHTML = `<nav id="menu"><a href="/tarif"><span>Tarificateur</span></a><a href="/porte">Portefeuille</a></nav>`;
    const span = document.querySelector('span')!;

    // quand
    const action = describeClick(span, URL);

    // alors
    expect(action).toEqual({ label: 'Tarificateur', selector: '#menu > a:nth-of-type(1)', urlPattern: '/accueil' });
  });

  it('doit ignorer un clic dans un champ ou sur du texte', () => {
    // étant donné
    document.body.innerHTML = `<p>Bienvenue</p><input id="q" />`;

    // quand
    const onText = describeClick(document.querySelector('p'), URL);
    const onField = describeClick(document.getElementById('q'), URL);

    // alors
    expect(onText).toBeNull();
    expect(onField).toBeNull();
  });
});

describe('findActionTarget', () => {
  it('doit retrouver l’élément par son texte, le plus profond', () => {
    // étant donné
    document.body.innerHTML = `<ul><li role="menuitem"><a href="/auto">Auto</a></li></ul>`;

    // quand
    const target = findActionTarget(document, { label: 'Auto', selector: null, urlPattern: null });

    // alors
    expect(target).toBe(document.querySelector('a'));
  });

  it('doit départager deux éléments de même texte par la position enregistrée, sinon ne pas cliquer', () => {
    // étant donné
    document.body.innerHTML = `<div id="a"><button>Nouveau devis</button></div><div id="b"><button>Nouveau devis</button></div>`;

    // quand
    const withPosition = findActionTarget(document, { label: 'Nouveau devis', selector: '#b > button', urlPattern: null });
    const withoutPosition = findActionTarget(document, { label: 'Nouveau devis', selector: null, urlPattern: null });

    // alors
    expect(withPosition).toBe(document.querySelector('#b button'));
    expect(withoutPosition).toBeNull();
  });

  it('doit chercher aussi dans les cadres de même origine (Oyat)', () => {
    // étant donné
    document.body.innerHTML = `<iframe></iframe>`;
    const frameDoc = document.querySelector('iframe')!.contentDocument!;
    frameDoc.body.innerHTML = `<nav><a href="/auto">Automobile</a></nav>`;

    // quand
    const target = findActionTarget(document, { label: 'Automobile', selector: null, urlPattern: null });

    // alors
    expect(target).toBe(frameDoc.querySelector('a'));
  });

  it('doit ignorer un élément masqué', () => {
    // étant donné
    document.body.innerHTML = `<div hidden><a href="/x">Auto</a></div>`;

    // quand
    const target = findActionTarget(document, { label: 'Auto', selector: null, urlPattern: null });

    // alors
    expect(target).toBeNull();
  });
});

describe('sanitizeCatalogEntryPath', () => {
  const entry = [{ label: 'Tarificateur', selector: null, urlPattern: '/home' }];

  it('doit garder un chemin commun valide', () => {
    // quand
    const path = sanitizeCatalogEntryPath({ origin: 'https://zeole.zephir.fr', entry });

    // alors
    expect(path).toEqual({ origin: 'https://zeole.zephir.fr', entry });
  });

  it('doit refuser une origine non https', () => {
    // quand
    const path = sanitizeCatalogEntryPath({ origin: 'http://zeole.zephir.fr', entry });

    // alors
    expect(path).toBeNull();
  });

  it('doit refuser une origine avec un chemin', () => {
    // quand
    const path = sanitizeCatalogEntryPath({ origin: 'https://zeole.zephir.fr/home', entry });

    // alors
    expect(path).toBeNull();
  });

  it('doit refuser un chemin qui passe par un bouton de validation', () => {
    // quand
    const path = sanitizeCatalogEntryPath({ origin: 'https://zeole.zephir.fr', entry: [{ label: 'Valider', selector: null, urlPattern: null }] });

    // alors
    expect(path).toBeNull();
  });
});
