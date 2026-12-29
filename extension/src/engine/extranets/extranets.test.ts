import { afterEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adapterFor, EXTRANETS, genericAdapter } from './index';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('adapterFor', () => {
  it.each([
    [{ insurerId: 'zephir' }, 'zephir'],
    [{ insurerId: 'zephir', origin: 'https://autre.fr' }, 'zephir'],
    [{ origin: 'https://zeole.zephir.fr' }, 'zephir'],
    [{ origin: 'https://zephir.fr' }, 'zephir'],
    [{ insurerId: 'oyat', origin: 'https://connexion.oyat-assurances.fr' }, 'oyat'],
    [{ origin: 'https://extranet.oyat-assurances.fr' }, 'oyat'],
    [{ insurerId: 'axa', origin: 'https://extranet.axa.fr' }, 'generic'],
    [{ origin: 'https://notzephir.fr.evil.com' }, 'generic'],
    [{ origin: 'https://evilzephir.fr' }, 'generic'],
    [{ origin: 'pas une url' }, 'generic'],
    [{}, 'generic'],
  ])('doit donner pour %o l’adaptateur %s', (job, id) => {
    // alors
    expect(adapterFor(job).id).toBe(id);
  });
});

/**
 * Chaque extranet enregistré a son dossier complet : adaptateur, simulateur de ses pages réelles et test de parcours
 * jusqu'au tarif. Un extranet configuré sans test de parcours ne doit pas pouvoir passer inaperçu.
 */
describe('registre des extranets', () => {
  const root = dirname(fileURLToPath(import.meta.url));
  /** Extranets de démonstration locaux (`assureur-<x>-local`) : ils reprennent l'adaptateur d'un vrai extranet, sans domaine. */
  const isLocalDemo = (insurerId: string) => insurerId.endsWith('-local');
  const real = EXTRANETS.filter(extranet => !isLocalDemo(extranet.insurerId));
  const demos = EXTRANETS.filter(extranet => isLocalDemo(extranet.insurerId));

  it.each(real.map(extranet => [extranet.insurerId]))('doit avoir pour %s un adaptateur, une fixture et un test de parcours', insurerId => {
    // alors
    for (const file of ['adapter.ts', 'fixture.ts', 'journey.test.ts']) {
      expect(existsSync(join(root, insurerId, file)), `${insurerId}/${file} manquant`).toBe(true);
    }
  });

  it('doit enregistrer un assureur une seule fois, avec au moins un domaine', () => {
    // étant donné
    const ids = EXTRANETS.map(extranet => extranet.insurerId);

    // alors
    expect(new Set(ids).size).toBe(ids.length);
    for (const extranet of real) expect(extranet.hosts.length).toBeGreaterThan(0);
  });

  it('doit faire reprendre à une démo locale l’adaptateur d’un vrai extranet, sans domaine', () => {
    // alors
    for (const demo of demos) {
      expect(demo.hosts, demo.insurerId).toEqual([]);
      expect(real.some(extranet => extranet.adapter === demo.adapter), demo.insurerId).toBe(true);
    }
  });
});

describe('findAddRowButton : générique', () => {
  it('doit cliquer l’icône quand un texte simple est suivi d’une icône ⊕', () => {
    // étant donné
    document.body.innerHTML = `<div><span>Ajouter un sinistre</span><fa-icon><svg></svg></fa-icon></div><button>Suivant</button>`;

    // alors
    expect(genericAdapter.findAddRowButton(document, 'claims')?.tagName.toLowerCase()).toBe('fa-icon');
  });

  it('doit préférer un vrai bouton', () => {
    // étant donné
    document.body.innerHTML = '<button><span>+ Ajouter un sinistre</span></button>';

    // alors
    expect(genericAdapter.findAddRowButton(document, 'claims')?.tagName).toBe('BUTTON');
  });

  it('doit ne rien trouver sans bouton d’ajout', () => {
    // étant donné
    document.body.innerHTML = '<button>Suivant</button><p>1 sinistre(s) corporel responsable(s)</p>';

    // alors
    expect(genericAdapter.findAddRowButton(document, 'claims')).toBeNull();
  });
});

