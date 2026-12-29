import { webcrypto } from 'node:crypto';
import type { CanonicalData, CanonicalPath, FormMemoryField } from '@shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormField } from './analyzer';
import { Mapping } from './mapping';
import { applyMemory, memoryKeyFor, safeLabel, toDiscoveredFields, toMemoryFields } from './memory';

const field = (key: string, overrides: Partial<FormField> = {}): FormField => ({
  key,
  kind: 'text',
  inputType: 'text',
  label: key,
  placeholder: null,
  name: null,
  id: null,
  autocomplete: null,
  required: false,
  section: null,
  order: 0,
  options: [],
  pattern: null,
  maxLength: null,
  ...overrides,
});

const mapping = (fieldKey: string, status: Mapping['status'], canonicalPath: CanonicalPath | null = null, confidence = 0.9): Mapping => ({
  fieldKey,
  canonicalPath,
  confidence,
  status,
  source: 'heuristic',
  candidates: [],
});

const entry = (fieldKey: string, canonicalPath: CanonicalPath | null, confidence = 0.9, type: FormMemoryField['type'] = 'text'): FormMemoryField => ({
  fieldKey,
  label: fieldKey,
  type,
  order: 0,
  canonicalPath,
  confidence,
});

const ALLOWED: CanonicalPath[] = ['client.phone', 'client.lastName', 'client.firstName', 'vehicle.usage'];

describe('memoryKeyFor', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', webcrypto);
  });

  it('doit calculer la même clé que le serveur (vecteur de référence commun)', async () => {
    // alors
    expect(await memoryKeyFor('https://extranet.assureur-a.fr', 'v1:0123456789abcd')).toBe('2fe4dee1e2591c20e03a9bc47a9abe63');
  });

  it('doit dépendre de l’origine et de l’empreinte', async () => {
    // quand
    const a = await memoryKeyFor('https://a.fr', 'v1:0123456789abcd');

    // alors
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(await memoryKeyFor('https://b.fr', 'v1:0123456789abcd'));
    expect(a).not.toBe(await memoryKeyFor('https://a.fr', 'v1:0123456789abce'));
  });
});

describe('applyMemory', () => {
  const fields = [field('tel', { inputType: 'tel' }), field('nom'), field('civ', { kind: 'radio', inputType: 'radio' })];

  it('doit donner le chemin appris aux champs que les synonymes n’ont pas tranchés, sans passer par l’IA', () => {
    // quand
    const { mappings, fromMemory } = applyMemory(fields, [mapping('tel', 'unmapped'), mapping('nom', 'uncertain'), mapping('civ', 'unmapped')], [entry('tel', 'client.phone'), entry('nom', 'client.lastName', 0.8)], ALLOWED);

    // alors
    expect(mappings[0]).toMatchObject({ canonicalPath: 'client.phone', status: 'mapped', source: 'memory' });
    expect(mappings[1]).toMatchObject({ canonicalPath: 'client.lastName', status: 'mapped', source: 'memory', confidence: 0.8 });
    expect(mappings[2]).toMatchObject({ canonicalPath: null, status: 'unmapped', source: 'heuristic' });
    expect([...fromMemory]).toEqual(['tel', 'nom']);
  });

  it('doit apprendre aussi « aucun équivalent », pour que ces champs ne repartent pas vers l’IA', () => {
    // quand
    const { mappings, fromMemory } = applyMemory(fields, [mapping('civ', 'unmapped')], [entry('civ', null, 0, 'radio')], ALLOWED);

    // alors
    expect(mappings[0]).toMatchObject({ canonicalPath: null, status: 'unmapped', source: 'memory' });
    expect(fromMemory.has('civ')).toBe(true);
  });

  it('doit faire primer un mapping SÛR des synonymes sur la mémoire (mémoire partagée, jamais crue sur parole)', () => {
    // quand
    const { mappings, fromMemory, rejected } = applyMemory(fields, [mapping('nom', 'mapped', 'client.lastName')], [entry('nom', 'client.firstName')], ALLOWED);

    // alors
    expect(mappings[0]).toMatchObject({ canonicalPath: 'client.lastName', source: 'heuristic' });
    expect(fromMemory.size).toBe(0);
    expect(rejected).toEqual(['nom']);
  });

  it('doit écarter un chemin hors du modèle canonique, absent du dossier ou incompatible avec le champ', () => {
    // quand
    const { mappings, rejected, fromMemory } = applyMemory(
      fields,
      [mapping('tel', 'unmapped'), mapping('nom', 'unmapped'), mapping('civ', 'unmapped')],
      [entry('tel', 'client.lastName'), entry('nom', 'driver.licenseDate'), entry('civ', 'client.shoeSize' as CanonicalPath)],
      ALLOWED,
    );

    // alors
    expect(mappings.map(m => m.canonicalPath)).toEqual([null, null, null]);
    expect(rejected).toEqual(['tel', 'nom', 'civ']); // champ tél ≠ nom ; hors dossier ; hors liste
    expect(fromMemory.size).toBe(0);
  });

  it('doit oublier une mémoire qui recopie l’adresse dans « Adresse (suite) »', () => {
    // étant donné
    const second = field('suite', { label: 'Adresse(suite)', placeholder: "Complément d'adresse" });

    // quand
    const { mappings, rejected } = applyMemory([second], [mapping('suite', 'uncertain')], [entry('suite', 'client.address.street')], ['client.address.street']);

    // alors
    expect(mappings[0].canonicalPath).toBeNull();
    expect(rejected).toEqual(['suite']);
  });

  it('doit ignorer une entrée de la mémoire pour un champ qui n’est plus dans la page', () => {
    // quand
    const { mappings } = applyMemory([field('nom')], [mapping('nom', 'unmapped')], [entry('disparu', 'client.lastName')], ALLOWED);

    // alors
    expect(mappings[0].canonicalPath).toBeNull();
  });

  it('doit borner la confiance : jamais en dessous du seuil de mapping, jamais au niveau d’un libellé exact', () => {
    // quand
    const { mappings } = applyMemory([field('a'), field('b')], [mapping('a', 'unmapped'), mapping('b', 'unmapped')], [entry('a', 'client.firstName', 0.1), entry('b', 'client.lastName', 1)], ALLOWED);

    // alors
    expect(mappings.map(m => m.confidence)).toEqual([0.75, 0.95]);
  });
});

describe('toMemoryFields : structure seulement', () => {
  const fields = [
    field('text:nom', { label: 'Nom', order: 0 }),
    field('radio:civilite', { kind: 'radio', label: 'Civilité', order: 1 }),
    field('text:inconnu', { label: 'Champ douteux', order: 2 }),
  ];
  const mappings = [mapping('text:nom', 'mapped', 'client.lastName', 0.876), mapping('radio:civilite', 'unmapped'), mapping('text:inconnu', 'uncertain', null, 0.5)];

  it('doit garder le chemin des champs reconnus, et ne jamais envoyer d’entrée sans équivalent (null)', () => {
    // alors
    expect(toMemoryFields(fields, mappings)).toEqual([
      { fieldKey: 'text:nom', label: 'Nom', type: 'text', order: 0, canonicalPath: 'client.lastName', confidence: 0.88 },
    ]);
  });

  it('doit n’emporter que les six propriétés de la structure', () => {
    // alors
    for (const memoryField of toMemoryFields(fields, mappings)) {
      expect(Object.keys(memoryField).sort()).toEqual(['canonicalPath', 'confidence', 'fieldKey', 'label', 'order', 'type']);
    }
  });

  it('doit ne pas conserver un libellé qui ressemble à une donnée saisie', () => {
    // alors
    expect(toMemoryFields([field('text:x', { label: 'jean.dupont@example.fr' })], [mapping('text:x', 'mapped', 'client.email')])[0].label).toBeNull();
  });
});

describe('safeLabel', () => {
  it('doit garder un libellé de formulaire, et écarter e-mails, numéros et textes trop longs', () => {
    // alors
    expect(safeLabel('  Date de naissance ')).toBe('Date de naissance');
    expect(safeLabel('Puissance fiscale (CV)')).toBe('Puissance fiscale (CV)');
    expect(safeLabel('a@b.fr')).toBeNull();
    expect(safeLabel('06 12 34 56 78')).toBeNull();
    expect(safeLabel('12/03/1985 75002')).toBeNull();
    expect(safeLabel('')).toBeNull();
    expect(safeLabel('x'.repeat(121))).toBeNull();
  });
});

describe('toDiscoveredFields : jamais de donnée client, peu de bruit', () => {
  const QUOTE = { 'client.lastName': 'Dupont', 'vehicle.registration': 'AB-123-CD' } as never;

  it('doit ne pas signaler un mapping incertain', () => {
    // quand
    const found = toDiscoveredFields([field('text:a', { label: 'Question A' })], [mapping('text:a', 'uncertain', 'client.lastName', 0.5)], ['client.lastName']);

    // alors
    expect(found).toEqual([]);
  });

  it('doit écarter les options qui ressemblent à une donnée client (valeur du dossier, plaque, e-mail, téléphone, date)', () => {
    // étant donné
    const options = ['Oui', 'Dupont', 'AB-123-CD', 'EF-456-GH', 'x@y.fr', '06 12 34 56 78', '12/03/1985', 'Non'].map(v => ({ value: v, label: v }));

    // quand
    const [found] = toDiscoveredFields([field('select:q', { kind: 'select', inputType: 'select', label: 'Question libre', options, required: true })], [mapping('select:q', 'unmapped')], [], QUOTE);

    // alors
    expect(found.options.map(o => o.value)).toEqual(['Oui', 'Non']);
  });

  it('doit garder les options Oui / Non même si le dossier contient des réponses « oui » (pas de question en double)', () => {
    // étant donné
    const options = [{ value: '1', label: 'Oui' }, { value: '0', label: 'Non' }];
    const quote = { 'extra.permis_obtenu_dans_cadre_aac': 'oui', 'extra.autre_question': 'non' } as CanonicalData;

    // quand
    const [found] = toDiscoveredFields(
      [field('radio:onpp', { kind: 'radio', inputType: 'radio', label: 'Avez-vous été résilié pour non-paiement (NPP) ?', options, required: true })],
      [mapping('radio:onpp', 'unmapped')],
      [],
      quote,
    );

    // alors
    expect(found.options).toEqual(options);
  });

  it('doit appliquer safeLabel au libellé et plafonner les longueurs', () => {
    // étant donné
    const long = 'x'.repeat(300);
    const fields = [
      field('text:mail', { label: 'jean.dupont@example.fr', required: true }),
      field('text:ok', { label: 'Question normale', name: long, section: long, options: [{ value: long, label: long }] as never, required: true }),
    ];

    // quand
    const found = toDiscoveredFields(fields, [mapping('text:mail', 'unmapped'), mapping('text:ok', 'unmapped')]);

    // alors
    expect(found.map(f => f.fieldKey)).toEqual(['text:ok']);
    expect(found[0].name!.length).toBeLessThanOrEqual(80);
    expect(found[0].section).toBeNull();
    expect(found[0].options[0].value.length).toBeLessThanOrEqual(80);
  });

  it('doit ne signaler que les champs obligatoires de l’extranet (un champ facultatif ne bloque pas le devis)', () => {
    // étant donné
    const fields = [field('text:obligatoire', { label: 'Question obligatoire', required: true }), field('text:facultatif', { label: 'Question facultative' })];

    // quand
    const found = toDiscoveredFields(fields, [mapping('text:obligatoire', 'unmapped'), mapping('text:facultatif', 'unmapped')]);

    // alors
    expect(found.map(f => f.fieldKey)).toEqual(['text:obligatoire']);
  });

  it('doit ne pas tenir pour nouveau un champ reconnu sur une question du produit absente de quoteData (masquée)', () => {
    // étant donné
    const fields = [field('text:immat', { label: 'Immatriculation', required: true })];
    const mappings = [mapping('text:immat', 'mapped', 'vehicle.registration')];

    // alors
    expect(toDiscoveredFields(fields, mappings, ['vehicle.registration'])).toEqual([]);
    expect(toDiscoveredFields(fields, mappings, ['client.lastName'])).toHaveLength(1);
  });
});

describe('Questions découvertes : lecture ratée jamais signalée', () => {
  it('doit écarter des options identiques ou qui recopient le nom technique', async () => {
    // étant donné
    const { misreadOptions } = await import('./memory');

    // alors
    expect(misreadOptions([{ value: 'H', label: 'oSexe' }, { value: 'F', label: 'oSexe' }], 'oSexe')).toBe(true);
    expect(misreadOptions([{ value: '1', label: 'Oui' }, { value: '0', label: 'Oui' }], 'x')).toBe(true);
    expect(misreadOptions([{ value: 'H', label: 'Homme' }, { value: 'F', label: 'Femme' }], 'oSexe')).toBe(false);
  });
});

describe('Questions découvertes : navigation jamais signalée', () => {
  it('doit reconnaître un fil d’Ariane', async () => {
    // étant donné
    const { isNavigationLabel } = await import('./memory');

    // alors
    expect(isNavigationLabel('> Conducteur 1 > Véhicule')).toBe(true);
    expect(isNavigationLabel('Étape 1 › Étape 2')).toBe(true);
    expect(isNavigationLabel('Pays de naissance')).toBe(false);
  });
});

describe('toDiscoveredFields : libellé introuvable (Zephir)', () => {
  const yesNo = [{ value: 'true', label: 'Oui' }, { value: 'false', label: 'Non' }];
  it.each(['AUTO01', 'ZSEC_B1', 'AssureDepuis'])('doit ne pas faire de question du nom technique « %s »', label => {
    // alors
    expect(toDiscoveredFields([field('k', { label, name: label, required: true, kind: 'radio', options: yesNo })], [])).toEqual([]);
  });

  it('doit ne pas faire de question d’un libellé qui n’est qu’une réponse (« Non »)', () => {
    // étant donné
    const options = [{ value: 'non', label: 'Non' }, { value: 'm2', label: 'Moins de 2 mois' }];

    // alors
    expect(toDiscoveredFields([field('k', { label: 'Non', required: true, kind: 'radio', options })], [])).toEqual([]);
  });

  it('doit ne pas faire de question d’un libellé « Non » dont la liste ne garde plus que les autres réponses', () => {
    // étant donné
    const options = [{ value: 'm2', label: 'Moins de 2 mois' }, { value: 'p9', label: 'Plus de 9 mois' }];

    // alors
    expect(toDiscoveredFields([field('k', { label: 'Non', required: true, kind: 'radio', options })], [])).toEqual([]);
  });

  it.each([['Garage', 'garage'], ['SIRET', 'siret'], ['CRM', null]])('doit faire une vraie question du mot ordinaire ou sigle « %s »', (label, name) => {
    // alors
    expect(toDiscoveredFields([field('k', { label, name, required: true })], []).map(f => f.label)).toEqual([label]);
  });

  it('doit continuer de signaler une vraie question', () => {
    // étant donné
    const label = 'La suspension faisait-elle suite à une perte de points ?';

    // alors
    expect(toDiscoveredFields([field('k', { label, required: true, kind: 'radio', options: yesNo })], []).map(f => f.label)).toEqual([label]);
  });
});
