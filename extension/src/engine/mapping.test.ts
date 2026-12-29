import { CANONICAL_PATHS, parseClaimPath } from '@shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { mountAssureurA } from './__fixtures__/assureur-a';
import { analyzeForm, FormField } from './analyzer';
import { ACCEPT_THRESHOLD, asCanonicalPath, isCompatible, mapExtraPaths, mapFields, matchExtraPath, scoreCandidate } from './mapping';
import { FIELD_SYNONYMS, PATH_EXPECTED } from './field-synonyms';

const field = (overrides: Partial<FormField>): FormField => ({
  key: 'text:x',
  kind: 'text',
  inputType: 'text',
  label: '',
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

const best = (f: Partial<FormField>) => mapFields([field(f)])[0];

describe('Dictionnaire', () => {
  it('doit couvrir chaque chemin canonique, et lui seul (liste fermée)', () => {
    // alors
    expect(Object.keys(FIELD_SYNONYMS).sort()).toEqual([...CANONICAL_PATHS].sort());
    expect(Object.keys(PATH_EXPECTED).sort()).toEqual([...CANONICAL_PATHS].sort());
  });

  it('doit faire reconnaître chaque chemin par son premier libellé', () => {
    for (const path of CANONICAL_PATHS) {
      // étant donné
      const label = FIELD_SYNONYMS[path].labels[0];
      const kind = PATH_EXPECTED[path] === 'boolean' ? 'radio' : PATH_EXPECTED[path] === 'choice' ? 'select' : PATH_EXPECTED[path] === 'date' ? 'date' : PATH_EXPECTED[path] === 'number' ? 'number' : 'text';
      const row = parseClaimPath(path)?.index; // un sinistre n'est reconnu que sur sa ligne du tableau

      // quand
      const mapping = best({ label, kind, inputType: kind === 'date' ? 'date' : kind === 'number' ? 'number' : 'text', ...(row ? { row } : {}) });

      // alors
      expect(mapping.canonicalPath, `${path} ← « ${label} »`).toBe(path);
    }
  });
});

describe('Scoring', () => {
  it('doit donner une note très sûre à un libellé exact', () => {
    // quand
    const score = scoreCandidate(field({ label: 'Date de naissance', kind: 'date', inputType: 'date' }), 'client.birthDate');

    // alors
    expect(score).toBeGreaterThanOrEqual(0.9);
  });

  it('doit noter un libellé qui contient le synonyme moins haut qu’un libellé exact', () => {
    // quand
    const exact = scoreCandidate(field({ label: 'Ville' }), 'client.address.city');
    const partial = scoreCandidate(field({ label: 'Ville de votre domicile principal' }), 'client.address.city');

    // alors
    expect(partial).toBeLessThan(exact);
    expect(partial).toBeGreaterThan(0.5);
  });

  it('doit comparer les mots entiers : « renommer » n’est pas « nom »', () => {
    // quand
    const score = scoreCandidate(field({ label: 'Renommer le fichier' }), 'client.lastName');

    // alors
    expect(score).toBe(0);
  });

  it("doit prendre l'attribut autocomplete du navigateur pour un indice fort", () => {
    // quand
    const score = scoreCandidate(field({ label: 'Champ 12', autocomplete: 'postal-code' }), 'client.address.postalCode');

    // alors
    expect(score).toBeGreaterThanOrEqual(0.95);
  });

  it('doit lire aussi les noms techniques (camelCase, tirets) quand le libellé ne dit rien', () => {
    // quand
    const camelCase = best({ label: '', name: 'vehicleRegistration' });
    const score = scoreCandidate(field({ label: '', name: 'immatriculation' }), 'vehicle.registration');

    // alors
    expect(camelCase.canonicalPath).toBeNull(); // trop faible seul : 0,6
    expect(score).toBeCloseTo(0.6);
  });

  it('doit exclure les types incompatibles (une date ne va pas dans une case à cocher)', () => {
    // quand
    const date = scoreCandidate(field({ label: 'Date de naissance', kind: 'checkbox', inputType: 'checkbox' }), 'client.birthDate');
    const count = scoreCandidate(field({ label: 'Nombre de sinistres', kind: 'checkbox', inputType: 'checkbox' }), 'insuranceHistory.claimsCount');

    // alors
    expect(date).toBe(0);
    expect(count).toBe(0);
  });

  it('doit ne donner à un champ e-mail que l’e-mail', () => {
    // alors
    expect(isCompatible(field({ inputType: 'email' }), 'client.firstName')).toBe(false);
    expect(isCompatible(field({ inputType: 'email' }), 'client.email')).toBe(true);
  });

  it('doit ne donner à un champ téléphone que le téléphone', () => {
    // alors
    expect(isCompatible(field({ inputType: 'tel' }), 'client.phone')).toBe(true);
    expect(isCompatible(field({ inputType: 'tel' }), 'client.lastName')).toBe(false);
  });
});

describe('Contexte : le même libellé, selon la section', () => {
  it('doit départager par leur section le « Nom » du souscripteur et le « Nom » du conducteur', () => {
    // quand
    const [subscriber, driver] = mapFields([
      field({ key: 'a', label: 'Nom', section: 'Vos informations' }),
      field({ key: 'b', label: 'Nom', section: 'Conducteur principal' }),
    ]);

    // alors
    expect(subscriber.canonicalPath).toBe('client.lastName');
    expect(driver.canonicalPath).toBe('driver.lastName');
  });

  it('doit faire l’emporter un libellé qui nomme le conducteur sur le libellé court', () => {
    // quand
    const name = best({ label: 'Nom du conducteur' });
    const birthDate = best({ label: 'Date de naissance du conducteur', kind: 'date', inputType: 'date' });

    // alors
    expect(name.canonicalPath).toBe('driver.lastName');
    expect(birthDate.canonicalPath).toBe('driver.birthDate');
  });

  it('doit prendre une « Date de naissance » sans contexte précis pour celle du souscripteur', () => {
    // quand
    const mapping = best({ label: 'Date de naissance', kind: 'date', inputType: 'date', section: 'Vos informations' });

    // alors
    expect(mapping.canonicalPath).toBe('client.birthDate');
  });
});

describe('Décision de mapping', () => {
  it('doit retenir un mapping sûr', () => {
    // quand
    const mapping = best({ label: 'Immatriculation' });

    // alors
    expect(mapping).toMatchObject({ canonicalPath: 'vehicle.registration', status: 'mapped', source: 'heuristic' });
    expect(mapping.confidence).toBeGreaterThanOrEqual(ACCEPT_THRESHOLD);
  });

  it('doit laisser « incertain » un champ qui ressemble à peine à un chemin : pas de mapping sans l’IA', () => {
    // quand
    const mapping = best({ label: '', name: 'immatriculation' });

    // alors
    expect(mapping).toMatchObject({ canonicalPath: null, status: 'uncertain' });
    expect(mapping.candidates[0].path).toBe('vehicle.registration');
  });

  it('doit laisser « non trouvé » un champ inconnu : jamais de valeur inventée', () => {
    // quand
    const civilite = best({ label: 'Civilité' });
    const conditions = best({ label: "J'accepte les conditions générales", kind: 'checkbox', inputType: 'checkbox' });

    // alors
    expect(civilite).toMatchObject({ canonicalPath: null, status: 'unmapped' });
    expect(conditions).toMatchObject({ canonicalPath: null, status: 'unmapped' });
  });

  it('doit laisser incertain un champ ambigu, quand deux candidats sont à égalité', () => {
    // quand
    const mapping = best({ label: 'Date', kind: 'date', inputType: 'date', name: 'date_naissance_permis' });

    // alors
    expect(mapping.canonicalPath).toBeNull();
  });

  it('doit laisser le chemin au mieux noté quand deux champs le visent', () => {
    // quand
    const [exact, vague] = mapFields([
      field({ key: 'a', label: 'Marque' }),
      field({ key: 'b', label: 'Marque préférée du conjoint' }),
    ]);

    // alors
    expect(exact.canonicalPath).toBe('vehicle.brand');
    expect(vague).toMatchObject({ canonicalPath: null, status: 'uncertain' });
  });

  it('doit donner la même valeur à un champ de confirmation', () => {
    // quand
    const mappings = mapFields([
      field({ key: 'a', label: 'Adresse e-mail', inputType: 'email' }),
      field({ key: 'b', label: 'Confirmez votre e-mail', inputType: 'email' }),
    ]);

    // alors
    expect(mappings.map(m => m.canonicalPath)).toEqual(['client.email', 'client.email']);
  });
});

describe('Liste fermée', () => {
  it('doit accepter un chemin canonique', () => {
    // quand
    const path = asCanonicalPath('client.lastName');

    // alors
    expect(path).toBe('client.lastName');
  });

  it('doit refuser tout ce qui n’est pas un chemin canonique', () => {
    // alors
    expect(asCanonicalPath('client.inconnu')).toBeNull();
    expect(asCanonicalPath('__proto__')).toBeNull();
    expect(asCanonicalPath(42)).toBeNull();
    expect(asCanonicalPath(null)).toBeNull();
  });

  it("doit ne jamais rendre de chemin hors liste, quel que soit le formulaire", () => {
    // étant donné
    mountAssureurA(document);

    // quand
    const mappings = mapFields(analyzeForm(document).fields);

    // alors
    for (const mapping of mappings) {
      expect(mapping.canonicalPath === null || asCanonicalPath(mapping.canonicalPath) !== null).toBe(true);
      mapping.candidates.forEach(c => expect(asCanonicalPath(c.path)).not.toBeNull());
    }
  });
});

describe('Extranet de l’assureur A', () => {
  let mappings: Map<string, string | null>;
  beforeEach(() => {
    mountAssureurA(document);
    const { fields } = analyzeForm(document);
    mappings = new Map(mapFields(fields).map(m => [fields.find(f => f.key === m.fieldKey)!.label, m.canonicalPath]));
  });

  it('doit reconnaître à l’étape 1 les champs du souscripteur, et laisser de côté la civilité', () => {
    // alors
    expect(Object.fromEntries(mappings)).toEqual({
      Civilité: null,
      Nom: 'client.lastName',
      Prénom: 'client.firstName',
      'Date de naissance': 'client.birthDate',
      'Adresse e-mail': 'client.email',
      'Confirmez votre e-mail': 'client.email',
      'Téléphone mobile': 'client.phone',
      Adresse: 'client.address.street',
      'Code postal': 'client.address.postalCode',
      Ville: 'client.address.city',
    });
  });

  it('doit reconnaître aux étapes 2 et 3 le véhicule, le conducteur et l’historique', async () => {
    // étant donné
    const ax = mountAssureurA(document);
    const mapStep = async () => {
      await new Promise(resolve => setTimeout(resolve, 80));
      const { fields } = analyzeForm(document);
      return Object.fromEntries(mapFields(fields).map(m => [fields.find(f => f.key === m.fieldKey)!.label, m.canonicalPath]));
    };

    // quand
    ax.next();

    // alors
    expect(await mapStep()).toEqual({
      Immatriculation: 'vehicle.registration',
      Marque: 'vehicle.brand',
      Modèle: 'vehicle.model',
      'Date de première mise en circulation': 'vehicle.firstRegistrationDate',
      'Puissance fiscale (CV)': 'vehicle.fiscalPower',
      'Usage du véhicule': 'vehicle.usage',
      'Lieu de stationnement la nuit': 'vehicle.parkingType',
    });

    // quand
    ax.next();

    // alors
    expect(await mapStep()).toEqual({
      'Nom du conducteur': 'driver.lastName',
      'Prénom du conducteur': 'driver.firstName',
      'Date de naissance du conducteur': 'driver.birthDate',
      "Date d'obtention du permis": 'driver.licenseDate',
      'Êtes-vous actuellement assuré ?': 'insuranceHistory.currentlyInsured',
      'Coefficient bonus-malus': 'insuranceHistory.bonusMalus',
      'Nombre de sinistres (36 derniers mois)': 'insuranceHistory.claimsCount',
      'Avez-vous déjà été résilié ?': 'insuranceHistory.wasTerminated',
      "J'accepte les conditions générales": null,
    });
  });
});

describe('questions ajoutées depuis un extranet, reconnues sur un autre extranet', () => {
  const extra = (label: string, overrides: Partial<FormField> = {}): FormField => field({ label, kind: 'text', inputType: 'text', ...overrides });

  it('doit reconnaître la même question formulée dans un autre ordre', () => {
    // étant donné
    const fields = [extra('Annuel kilométrage *')];

    // quand
    const mappings = mapExtraPaths(fields, mapFields(fields), ['extra.kilometrage_annuel']);

    // alors
    expect(mappings[0]).toMatchObject({ canonicalPath: 'extra.kilometrage_annuel', status: 'mapped' });
  });

  it('doit reconnaître la même question formulée au pluriel', () => {
    // quand
    const match = matchExtraPath(extra('Nombre de sinistres déclarés'), ['extra.nombre_sinistre_declare']);

    // alors
    expect(match?.score).toBeGreaterThanOrEqual(0.75);
  });

  it('doit seulement proposer à l’IA une question proche mais différente', () => {
    // étant donné
    const fields = [extra('Kilométrage annuel parcouru estimé')];

    // quand
    const [mapping] = mapExtraPaths(fields, mapFields(fields), ['extra.kilometrage_annuel']);

    // alors
    expect(mapping.status).toBe('uncertain');
    expect(mapping.candidates[0].path).toBe('extra.kilometrage_annuel');
  });

  it('doit ne pas rapprocher des questions sans rapport', () => {
    // quand
    const match = matchExtraPath(extra('Usage du véhicule'), ['extra.kilometrage_annuel']);

    // alors
    expect(match).toBeNull();
  });
});

describe('Zephir : lieu de stationnement', () => {
  it('doit prendre « Ville du lieu de stationnement » pour la ville, pas pour le type de stationnement', () => {
    // quand
    const city = scoreCandidate(field({ label: 'Ville du lieu de stationnement' }), 'vehicle.parkingCity');
    const parkingType = scoreCandidate(field({ label: 'Ville du lieu de stationnement' }), 'vehicle.parkingType');

    // alors
    expect(city).toBeGreaterThan(parkingType);
  });
});

describe('Seconde ligne d’adresse (Oyat : « Adresse (suite) »)', () => {
  const street = field({ key: 'text:adresse1', name: 'oAdresse1', label: 'Adresse' });

  it.each([
    { label: 'Adresse(suite)' },
    { label: 'Adresse (suite) :' },
    { label: "Complément d'adresse" },
    { label: 'Adresse', placeholder: "Complément d'adresse" },
    { label: 'Adresse 2' },
    { label: 'Adresse', autocomplete: 'address-line2' },
  ])('doit ne jamais y recopier l’adresse : %o', extra => {
    // étant donné
    const second = field({ key: 'text:adresse2', name: 'oAdresse2', ...extra });

    // alors
    expect(mapFields([street, second]).map(m => m.canonicalPath)).toEqual(['client.address.street', null]);
    expect(isCompatible(second, 'client.address.street')).toBe(false);
  });

  it('doit garder l’adresse dans un champ simple', () => {
    // alors
    for (const label of ['Adresse', 'Adresse postale', 'Numéro et nom de la rue']) expect(best({ label }).canonicalPath).toBe('client.address.street');
  });
});

describe('isCompatible : question Oui / Non', () => {
  it('doit ne jamais viser une donnée qui n’est pas un oui / non (usage du véhicule)', () => {
    // étant donné
    document.body.innerHTML = `<div><p>Le véhicule est-il utilisé pour taxis ou location ?</p><div role="radiogroup">
      <label><input type="radio" name="u" value="true">Oui</label><label><input type="radio" name="u" value="false">Non</label></div></div>`;
    const [field] = analyzeForm(document).fields;

    // alors
    expect(isCompatible(field, 'vehicle.usage')).toBe(false);
    expect(isCompatible(field, 'insuranceHistory.wasTerminated')).toBe(true);
    // « Garage » Oui / Non ← lieu de stationnement « garage privé » : traduit par le remplissage (yes-no.ts).
    expect(isCompatible(field, 'vehicle.parkingType')).toBe(true);
    // « Garage » Oui / Non ← lieu de stationnement « garage privé » : traduit par le remplissage.
    expect(isCompatible(field, 'vehicle.parkingType')).toBe(true);
  });
});
