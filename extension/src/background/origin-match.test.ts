import { describe, expect, it } from 'vitest';
import { countRequested, extranetPatterns, hostMatchesDomain, insurerForOrigin, InsurerInfo, JobRecord, pickJobForOrigin } from './origin-match';

const INSURERS: InsurerInfo[] = [
  { id: 'assureur-a', name: 'Assureur A', extranetDomains: ['extranet.assureur-a.fr'] },
  { id: 'assureur-b', name: 'Assureur B', extranetDomains: ['courtiers.assureur-b.com', 'b-pro.example'] },
];

const job = (insurerId: string, status: JobRecord['data']['status'], dossierId = 'd1', quoteData = { 'client.lastName': 'Dupont' }): JobRecord => ({
  dossierId,
  insurerId,
  data: { status, quoteData },
});

describe('hostMatchesDomain', () => {
  it.each([
    ['extranet.assureur-a.fr', 'extranet.assureur-a.fr', true],
    ['EXTRANET.Assureur-A.fr', 'extranet.assureur-a.fr', true],
    ['login.extranet.assureur-a.fr', 'extranet.assureur-a.fr', true],
    ['extranet.assureur-a.fr.', 'extranet.assureur-a.fr', true],
    ['x.assureur-a.fr', '*.assureur-a.fr', true],
    ['assureur-a.fr', 'extranet.assureur-a.fr', false],
    ['evil-extranet.assureur-a.fr', 'extranet.assureur-a.fr', false],
    ['extranet.assureur-a.fr.evil.com', 'extranet.assureur-a.fr', false],
    ['extranet.assureur-a.frx', 'extranet.assureur-a.fr', false],
    ['anything.com', '', false],
    // Domaine sans point : refusé (couvrirait tout un TLD ou un hôte interne).
    ['evil.com', 'com', false],
    ['intranet', 'intranet', false],
    ['localhost', 'localhost', false],
  ])('doit dire si %s ∈ %s : %s', (host, domain, expected) => {
    // alors
    expect(hostMatchesDomain(host, domain)).toBe(expected);
  });
});

describe('insurerForOrigin', () => {
  it('doit reconnaître l’assureur d’après le domaine de la page', () => {
    // alors
    expect(insurerForOrigin('https://extranet.assureur-a.fr', INSURERS)?.id).toBe('assureur-a');
    expect(insurerForOrigin('https://courtiers.assureur-b.com/tarif', INSURERS)?.id).toBe('assureur-b');
    expect(insurerForOrigin('https://b-pro.example', INSURERS)?.id).toBe('assureur-b');
  });

  it('doit ignorer les autres sites', () => {
    // alors
    expect(insurerForOrigin('https://www.google.com', INSURERS)).toBeNull();
    expect(insurerForOrigin('https://extranet.assureur-a.fr.evil.com', INSURERS)).toBeNull();
    expect(insurerForOrigin('not a url', INSURERS)).toBeNull();
  });

  it('doit ne jamais remplir une page non sécurisée (http), sauf localhost dans un build de développement', () => {
    // étant donné
    const local: InsurerInfo[] = [{ id: 'x', name: 'X', extranetDomains: ['localhost:8080'] }];

    // alors
    expect(insurerForOrigin('http://extranet.assureur-a.fr', INSURERS)).toBeNull();
    expect(insurerForOrigin('http://extranet.assureur-a.fr', INSURERS, { allowLocalhost: true })).toBeNull();
    // Build de production (défaut dans les tests) : localhost refusé.
    expect(insurerForOrigin('http://localhost:8080', local)).toBeNull();
    expect(insurerForOrigin('http://localhost:8080', local, { allowLocalhost: true })?.id).toBe('x');
  });

  it('doit comparer l’hôte ET le port de localhost au domaine du catalogue (jamais une autre démo ou l’app sur un autre port)', () => {
    // étant donné
    const local: InsurerInfo[] = [
      { id: 'auto', name: 'Auto', extranetDomains: ['localhost:8090'] },
      { id: 'hab', name: 'Hab', extranetDomains: ['localhost:8091'] },
    ];

    // alors
    expect(insurerForOrigin('http://localhost:8090', local, { allowLocalhost: true })?.id).toBe('auto');
    expect(insurerForOrigin('http://localhost:8091', local, { allowLocalhost: true })?.id).toBe('hab');
    expect(insurerForOrigin('http://localhost:9999', local, { allowLocalhost: true })).toBeNull();
    expect(extranetPatterns(['localhost:8090'], { allowLocalhost: true })).toEqual(['http://localhost/*']);
  });

  it('doit ne accepter que le port par défaut quand le catalogue indique « localhost » sans port', () => {
    // étant donné
    // « localhost » sans port : port par défaut seulement.
    const bare: InsurerInfo[] = [{ id: 'x', name: 'X', extranetDomains: ['localhost'] }];

    // alors
    expect(insurerForOrigin('http://localhost:8090', bare, { allowLocalhost: true })).toBeNull();
    expect(insurerForOrigin('http://localhost', bare, { allowLocalhost: true })?.id).toBe('x');
  });

  it('doit ignorer un domaine du catalogue sans point', () => {
    // alors
    expect(insurerForOrigin('https://www.google.com', [{ id: 'x', name: 'X', extranetDomains: ['com'] }])).toBeNull();
  });
});

describe('extranetPatterns', () => {
  it('doit donner des motifs https seulement, pour le domaine et ses sous-domaines', () => {
    // alors
    expect(extranetPatterns(['extranet.assureur-a.fr', '*.b.com'])).toEqual([
      'https://extranet.assureur-a.fr/*',
      'https://*.extranet.assureur-a.fr/*',
      'https://b.com/*',
      'https://*.b.com/*',
    ]);
  });

  it('doit écarter les domaines invalides, et n’accepter localhost qu’en développement', () => {
    // alors
    expect(extranetPatterns(['com', '', 'localhost', 'a b.fr'])).toEqual([]);
    expect(extranetPatterns(['localhost'], { allowLocalhost: true })).toEqual(['http://localhost/*']);
  });

  it('doit refuser les suffixes publics (le script serait injecté sur les sites de tous leurs titulaires)', () => {
    // alors
    expect(extranetPatterns(['github.io', '*.web.app', 'co.uk', 'com.tn', 'netlify.app.'])).toEqual([]);
    expect(hostMatchesDomain('pirate.github.io', 'github.io')).toBe(false);
    // Un sous-domaine précis d'un hébergeur reste un extranet valable.
    expect(extranetPatterns(['assureur.github.io', 'assureur.co.uk'])).toEqual([
      'https://assureur.github.io/*',
      'https://*.assureur.github.io/*',
      'https://assureur.co.uk/*',
      'https://*.assureur.co.uk/*',
    ]);
  });
});

describe('pickJobForOrigin', () => {
  it('doit reprendre les productPaths du job', () => {
    // étant donné
    const record = { ...job('assureur-a', 'requested'), data: { status: 'requested' as const, productPaths: ['client.lastName'] } };

    // alors
    expect(pickJobForOrigin([record], INSURERS, 'https://extranet.assureur-a.fr')?.productPaths).toEqual(['client.lastName']);
  });

  it('doit ne jamais prendre un job annulé', () => {
    // alors
    expect(pickJobForOrigin([job('assureur-a', 'cancelled')], INSURERS, 'https://extranet.assureur-a.fr')).toBeNull();
  });

  it('doit prendre le job de l’assureur de la page', () => {
    // quand
    const picked = pickJobForOrigin([job('assureur-b', 'requested'), job('assureur-a', 'requested', 'd2')], INSURERS, 'https://extranet.assureur-a.fr/devis');

    // alors
    expect(picked).toMatchObject({ insurerId: 'assureur-a', insurerName: 'Assureur A', dossierId: 'd2', status: 'requested', quoteData: { 'client.lastName': 'Dupont' }, missingFields: [] });
  });

  it('doit prendre le plus récent quand plusieurs jobs visent le même assureur', () => {
    // alors
    expect(pickJobForOrigin([job('assureur-a', 'requested', 'recent'), job('assureur-a', 'requested', 'ancien')], INSURERS, 'https://extranet.assureur-a.fr')?.dossierId).toBe('recent');
  });

  // « awaiting_submit » : le courtier a soumis, la page qui s'ouvre est celle du résultat (capture du tarif).
  it.each(['requested', 'analyzing', 'needs_info', 'filling', 'awaiting_submit'] as const)('doit exécuter ou reprendre un job « %s »', status => {
    // alors
    expect(pickJobForOrigin([job('assureur-a', status)], INSURERS, 'https://extranet.assureur-a.fr')).not.toBeNull();
  });

  it('doit transmettre le clic final automatique décidé par le serveur, seulement s’il vaut true', () => {
    // étant donné
    const origin = 'https://extranet.assureur-a.fr';
    const auto: JobRecord = { ...job('assureur-a', 'requested'), data: { ...job('assureur-a', 'requested').data, autoSubmit: true } };

    // alors
    expect(pickJobForOrigin([auto], INSURERS, origin)?.autoSubmit).toBe(true);
    expect(pickJobForOrigin([job('assureur-a', 'requested')], INSURERS, origin)).not.toHaveProperty('autoSubmit');
  });

  it.each(['captured', 'failed'] as const)('doit ne pas toucher un job « %s »', status => {
    // alors
    expect(pickJobForOrigin([job('assureur-a', status)], INSURERS, 'https://extranet.assureur-a.fr')).toBeNull();
  });

  it('doit prendre le job de celui qui en a un quand plusieurs assureurs partagent le même domaine (démos sur localhost)', () => {
    // étant donné
    const localInsurers: InsurerInfo[] = [
      { id: 'assureur-test-local', name: 'Assureur Test', extranetDomains: ['localhost:8091'] },
      { id: 'assureur-habitat-demo', name: 'Habitation Démo', extranetDomains: ['localhost:8091'] },
    ];

    // quand
    const picked = pickJobForOrigin([job('assureur-habitat-demo', 'requested', 'd-hab')], localInsurers, 'http://localhost:8091/index.html', {
      allowLocalhost: true,
    });

    // alors
    expect(picked).toMatchObject({ insurerId: 'assureur-habitat-demo', insurerName: 'Habitation Démo', dossierId: 'd-hab' });
  });

  it("doit ne jamais traiter l'application elle-même comme un extranet, même sur le domaine d'un extranet de démo", () => {
    // étant donné
    const localInsurers: InsurerInfo[] = [{ id: 'assureur-habitat-demo', name: 'Habitation Démo', extranetDomains: ['localhost:8091'] }];
    const jobs = [job('assureur-habitat-demo', 'requested', 'd-hab')];

    // alors
    expect(pickJobForOrigin(jobs, localInsurers, 'http://localhost:4200/espace/parametres', { allowLocalhost: true })).toBeNull();
    expect(pickJobForOrigin(jobs, localInsurers, 'http://localhost:8091/devis-etape1.html', { allowLocalhost: true })).not.toBeNull();
  });

  it('doit reprendre le job épinglé à l’onglet au rechargement, même si un autre est plus récent', () => {
    // étant donné
    const jobs = [job('assureur-a', 'requested', 'd-recent'), job('assureur-a', 'filling', 'd-pinned')];

    // quand
    const picked = pickJobForOrigin(jobs, INSURERS, 'https://extranet.assureur-a.fr', { pinned: { dossierId: 'd-pinned', insurerId: 'assureur-a' } });

    // alors
    expect(picked?.dossierId).toBe('d-pinned');
  });

  it('doit prendre un autre job libre quand le job épinglé est terminé', () => {
    // étant donné
    const jobs = [job('assureur-a', 'requested', 'd-new'), job('assureur-a', 'captured', 'd-pinned')];

    // quand
    const picked = pickJobForOrigin(jobs, INSURERS, 'https://extranet.assureur-a.fr', { pinned: { dossierId: 'd-pinned', insurerId: 'assureur-a' } });

    // alors
    expect(picked?.dossierId).toBe('d-new');
  });

  it('doit ne jamais mettre deux onglets sur le même job : ceux des autres onglets sont exclus', () => {
    // étant donné
    const jobs = [job('assureur-a', 'requested', 'd1'), job('assureur-a', 'requested', 'd2')];
    const exclude = [{ dossierId: 'd1', insurerId: 'assureur-a' }];

    // alors
    expect(pickJobForOrigin(jobs, INSURERS, 'https://extranet.assureur-a.fr', { exclude })?.dossierId).toBe('d2');
    expect(pickJobForOrigin([jobs[0]], INSURERS, 'https://extranet.assureur-a.fr', { exclude })).toBeNull();
  });

  it('doit ne rien prendre sur un site inconnu, ou sans job pour cet assureur', () => {
    // alors
    expect(pickJobForOrigin([job('assureur-a', 'requested')], INSURERS, 'https://www.google.com')).toBeNull();
    expect(pickJobForOrigin([job('assureur-b', 'requested')], INSURERS, 'https://extranet.assureur-a.fr')).toBeNull();
    expect(pickJobForOrigin([], INSURERS, 'https://extranet.assureur-a.fr')).toBeNull();
  });
});

describe('countRequested', () => {
  it('doit compter les jobs à lancer', () => {
    // alors
    expect(countRequested([job('a', 'requested'), job('b', 'requested'), job('c', 'filling'), job('d', 'captured')])).toBe(2);
    expect(countRequested([])).toBe(0);
  });
});
