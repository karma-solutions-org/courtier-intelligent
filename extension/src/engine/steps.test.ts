import { afterEach, describe, expect, it } from 'vitest';
import { buttonLabels, detectStepHint, findCalculateButton, findNextButton, findResultRows, findSearchButton, isFinalStep, isLoading, isNewStep, pickResultRow, waitForSettled } from './steps';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('detectStepHint', () => {
  it.each([
    ['Étape 2 sur 5', { current: 2, total: 5 }],
    ['étape 1/3', { current: 1, total: 3 }],
    ['Step 3 of 4', { current: 3, total: 4 }],
    ['ETAPE 4 SUR 4', { current: 4, total: 4 }],
  ])('doit lire « %s »', (text, expected) => {
    // étant donné
    document.body.innerHTML = `<header><span>${text}</span></header><form></form>`;

    // alors
    expect(detectStepHint(document)).toEqual(expected);
  });

  it('doit lire un fil d’Ariane avec aria-current="step"', () => {
    // étant donné
    document.body.innerHTML = '<ol><li>Vous</li><li aria-current="step">Véhicule</li><li>Conducteur</li><li>Tarif</li></ol>';

    // alors
    expect(detectStepHint(document)).toEqual({ current: 2, total: 4 });
  });

  it('doit lire une barre de progression', () => {
    // étant donné
    document.body.innerHTML = '<div role="progressbar" aria-valuenow="3" aria-valuemax="6"></div>';

    // alors
    expect(detectStepHint(document)).toEqual({ current: 3, total: 6 });
  });

  it('doit ne rien deviner quand la page ne dit rien (pas de chiffre inventé)', () => {
    // étant donné
    document.body.innerHTML = '<form><input name="a"></form>';

    // alors
    expect(detectStepHint(document)).toEqual({ current: null, total: null });
  });

  it('doit ignorer une barre de progression indéterminée ou d’un chargement', () => {
    // étant donné
    document.body.innerHTML = '<div role="progressbar"></div><div role="progressbar" aria-valuenow="50" aria-valuemax="100"></div>';

    // alors
    expect(detectStepHint(document)).toEqual({ current: null, total: null });
  });
});

describe('findCalculateButton (clic final automatique)', () => {
  it.each(['Obtenir mon tarif', 'Calculer la cotisation', 'Découvrir mon tarif', 'Calculer mon tarif', '› Voir mon devis', 'Calculer'])(
    'doit reconnaître le bouton de calcul « %s »',
    label => {
      // étant donné
      document.body.innerHTML = `<button type="button">Précédent</button><button type="submit">${label}</button>`;

      // alors
      expect(findCalculateButton(document)?.textContent).toBe(label);
    },
  );

  it.each(['Souscrire', 'Valider mon devis', 'Obtenir et valider mon tarif', 'Envoyer la demande', 'Calculer et souscrire', 'Confirmer', 'Suivant', 'Obtenir mon tarif et payer'])(
    'doit ne jamais cliquer « %s »',
    label => {
      // étant donné
      document.body.innerHTML = `<button type="submit">${label}</button>`;

      // alors
      expect(findCalculateButton(document)).toBeNull();
    },
  );

  it('doit ne rien cliquer quand deux boutons de calcul rendent le choix ambigu', () => {
    // étant donné
    document.body.innerHTML = '<button>Obtenir mon tarif</button><button>Calculer la cotisation</button>';

    // alors
    expect(findCalculateButton(document)).toBeNull();
  });

  it('doit ignorer un bouton masqué ou désactivé', () => {
    // étant donné
    document.body.innerHTML = '<button disabled>Obtenir mon tarif</button><div hidden><button>Calculer</button></div>';

    // alors
    expect(findCalculateButton(document)).toBeNull();
  });
});

describe('findNextButton', () => {
  it.each(['Continuer vers la souscription', 'Suivant : paiement', 'Continuer et valider', 'Valider cette étape', 'Poursuivre et confirmer'])(
    'doit ne jamais cliquer « %s »',
    label => {
      // étant donné
      document.body.innerHTML = `<button type="button">${label}</button>`;

      // alors
      expect(findNextButton(document)).toBeNull();
    },
  );

  it('doit cliquer un simple « Suivant »', () => {
    // étant donné
    document.body.innerHTML = '<button type="button">Suivant</button><button type="button">Obtenir mon tarif</button>';

    // alors
    expect(findNextButton(document)?.textContent).toBe('Suivant');
  });

  it('doit lire le bouton malgré une flèche décorative (« > Continuer Devis » d’Oyat)', () => {
    // étant donné
    document.body.innerHTML = '<a href="#" role="button">Ajouter un Conducteur</a><a href="#" role="button">&gt; Continuer Devis</a>';

    // alors
    expect(findNextButton(document)?.textContent).toBe('> Continuer Devis');
    expect(isFinalStep(document, { current: null, total: null })).toBe(false);
  });

  it('doit ne jamais rendre cliquable un bouton final à cause d’une flèche (« › Valider »)', () => {
    // étant donné
    document.body.innerHTML = '<button type="button">› Valider</button>';

    // alors
    expect(findNextButton(document)).toBeNull();
  });
});

describe('isFinalStep', () => {
  const html = (buttons: string[]) => (document.body.innerHTML = buttons.map(label => `<button type="button">${label}</button>`).join(''));

  it('doit suivre l’indicateur quand il existe', () => {
    // étant donné
    html(['Suivant']);

    // alors
    expect(isFinalStep(document, { current: 3, total: 3 })).toBe(true);
    expect(isFinalStep(document, { current: 2, total: 3 })).toBe(false);
  });

  it.each(['Obtenir mon tarif', 'Calculer mon devis', 'Voir les offres', 'Valider', 'Envoyer ma demande', 'Souscrire'])(
    'doit voir la dernière étape quand, sans indicateur, « %s » est là sans « Suivant »',
    label => {
      // étant donné
      html(['Précédent', label]);

      // alors
      expect(isFinalStep(document, { current: null, total: null })).toBe(true);
    },
  );

  it.each(['Suivant', 'Continuer', 'Étape suivante'])('doit voir une étape à venir quand « %s » est là', label => {
    // étant donné
    html([label, 'Obtenir mon tarif']);

    // alors
    expect(isFinalStep(document, { current: null, total: null })).toBe(false);
  });

  it('doit ne pas voir la dernière étape sans bouton reconnu', () => {
    // étant donné
    html(['Retour', 'Aide']);

    // alors
    expect(isFinalStep(document, { current: null, total: null })).toBe(false);
  });

  it('doit ignorer les boutons masqués ou désactivés', () => {
    // étant donné
    document.body.innerHTML = '<button hidden>Suivant</button><button disabled>Continuer</button><button>Obtenir mon tarif</button>';

    // alors
    expect(buttonLabels(document)).toEqual(['Obtenir mon tarif']);
    expect(isFinalStep(document, { current: null, total: null })).toBe(true);
  });
});

describe('waitForSettled', () => {
  it('doit attendre la fin des modifications de la page', async () => {
    // étant donné
    document.body.innerHTML = '<div id="c"></div>';
    const started = Date.now();
    const timer = setInterval(() => document.getElementById('c')!.append(document.createElement('p')), 20);
    setTimeout(() => clearInterval(timer), 150);

    // quand
    const settled = await waitForSettled(document, { quietMs: 80, timeoutMs: 2000 });

    // alors
    expect(settled).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(150);
  });

  it('doit attendre aussi la fin d’un indicateur de chargement', async () => {
    // étant donné
    document.body.innerHTML = '<div id="s" class="spinner">Chargement…</div>';
    setTimeout(() => document.getElementById('s')!.remove(), 200);
    const started = Date.now();

    // alors
    expect(await waitForSettled(document, { quietMs: 40, timeoutMs: 2000 })).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(190);
  });

  it('doit rendre la main après le délai quand la page ne se stabilise jamais', async () => {
    // étant donné
    document.body.innerHTML = '<div id="c"></div>';
    const timer = setInterval(() => document.getElementById('c')!.append(document.createElement('i')), 10);

    // alors
    expect(await waitForSettled(document, { quietMs: 100, timeoutMs: 250 })).toBe(false);
    clearInterval(timer);
  });

  it('doit être tout de suite prêt sur une page déjà stable', async () => {
    // étant donné
    document.body.innerHTML = '<p>stable</p>';

    // alors
    expect(await waitForSettled(document, { quietMs: 30, timeoutMs: 1000 })).toBe(true);
  });
});

describe('isLoading', () => {
  it('doit reconnaître un indicateur d’attente visible', () => {
    // étant donné
    document.body.innerHTML = '<div aria-busy="true"></div>';

    // alors
    expect(isLoading(document)).toBe(true);
  });

  it('doit ignorer un indicateur d’attente masqué', () => {
    // étant donné
    document.body.innerHTML = '<div class="spinner" hidden></div>';

    // alors
    expect(isLoading(document)).toBe(false);
  });

  it('doit ne rien voir sans indicateur d’attente', () => {
    // étant donné
    document.body.innerHTML = '<p>rien</p>';

    // alors
    expect(isLoading(document)).toBe(false);
  });
});

describe('isNewStep', () => {
  const step = (keys: string[], current: number | null = null) => ({ keys, hint: { current, total: null } });

  it('doit suivre l’indicateur de l’extranet quand il existe', () => {
    // alors
    expect(isNewStep(step(['a', 'b'], 1), step(['a', 'b'], 2))).toBe(true);
    expect(isNewStep(step(['a', 'b'], 2), step(['x', 'y'], 2))).toBe(false);
  });

  describe('étant donné un extranet sans indicateur d’étape', () => {
    it('doit voir une nouvelle étape quand les champs sont en grande partie remplacés', () => {
      // alors
      expect(isNewStep(step(['a', 'b', 'c', 'd']), step(['w', 'x', 'y', 'z']))).toBe(true);
    });

    it('doit ne pas voir de nouvelle étape quand un champ apparaît sous une réponse', () => {
      // alors
      expect(isNewStep(step(['a', 'b', 'c']), step(['a', 'b', 'c', 'd']))).toBe(false);
    });
  });

  it('doit voir une étape dans le premier formulaire affiché', () => {
    // alors
    expect(isNewStep(step([]), step(['a']))).toBe(true);
    expect(isNewStep(step([]), step([]))).toBe(false);
  });
});

describe('Recherche du véhicule (Zephir)', () => {
  const PAGE = `
    <div class="panel"><input id="immat" value="CM359VC" /><button id="b1">Rechercher</button></div>
    <div class="panel"><select id="marque"></select><select id="modele"></select><select id="designation"></select><button id="b2">Rechercher</button></div>`;
  const el = (id: string) => document.getElementById(id)!;

  it('doit choisir le « Rechercher » du bloc qui contient le plus de champs remplis', () => {
    // étant donné
    document.body.innerHTML = PAGE;

    // alors
    expect(findSearchButton(document, [el('immat'), el('marque'), el('modele'), el('designation')])?.id).toBe('b2');
  });

  it('doit ne rien choisir sans champ rempli', () => {
    // étant donné
    document.body.innerHTML = PAGE;

    // alors
    expect(findSearchButton(document, [])).toBeNull();
  });

  const TABLE = `<table><thead><tr><th>Désignation</th><th>Type mines</th><th>Valeur d'achat</th></tr></thead><tbody>
    <tr id="r1"><td>CONFORT</td><td>FLGMA6</td><td>25,236</td></tr>
    <tr id="r2"><td>CONFORT</td><td>FLFMA6</td><td>28,883</td></tr></tbody></table>`;

  it('doit prendre la ligne la plus proche de la valeur du véhicule, sinon la première', () => {
    // étant donné
    document.body.innerHTML = TABLE;

    // quand
    const found = findResultRows(document)!;

    // alors
    expect(pickResultRow(found, 29000).id).toBe('r2');
    expect(pickResultRow(found, null).id).toBe('r1');
  });
});

describe('findResultRows sans thead', () => {
  it('doit trouver les lignes à bouton radio (liste de véhicules Oyat)', () => {
    // étant donné
    document.body.innerHTML = `<table><tr><th></th><th>Véhicule</th><th>CV</th></tr>
      <tr><td><input type="radio" name="v"></td><td>TRAFIC GENERIQUE</td><td>7</td></tr>
      <tr><td><input type="radio" name="v"></td><td>TRAFIC CONFORT</td><td>7</td></tr></table>`;

    // quand
    const found = findResultRows(document)!;

    // alors
    expect(found.rows).toHaveLength(2);
    expect(pickResultRow(found, null)).toBe(found.rows[0]);
  });
});
