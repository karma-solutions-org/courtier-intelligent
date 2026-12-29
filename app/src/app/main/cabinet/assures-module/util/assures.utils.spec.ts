import { FormControl } from '@angular/forms';
import { Assure } from '@shared';
import {
  birthDateValidator,
  displayName,
  findDuplicates,
  matchesSearch,
  normalize,
  phoneValidator,
  siretValidator,
} from './assures.utils';

const assure = (overrides: Partial<Assure> = {}): Assure => ({
  id: 'a1',
  type: 'particulier',
  firstName: 'Jean',
  lastName: 'Dupont',
  birthDate: '1985-03-12',
  email: 'jean.dupont@example.fr',
  phone: '06 12 34 56 78',
  address: { city: 'Lyon', postalCode: '69003' },
  createdBy: 'uid',
  ...overrides,
});

describe('Validation des formats', () => {
  const valid = (validator: (c: FormControl) => unknown, value: string) => validator(new FormControl(value)) === null;

  it.each(['06 12 34 56 78', '0612345678', '+33 6 12 34 56 78', '06.12.34.56.78', '', '  '])(
    'doit accepter le téléphone « %s »',
    value => expect(valid(phoneValidator, value)).toBe(true),
  );

  it.each(['12345', '06 12 34 56', '0012345678', 'abcdefghij', '+44 7911 123456'])(
    'doit refuser le téléphone « %s »',
    value => expect(valid(phoneValidator, value)).toBe(false),
  );

  it('doit accepter un SIRET de 14 chiffres, avec ou sans espaces', () => {
    // alors
    expect(valid(siretValidator, '12345678901234')).toBe(true);
    expect(valid(siretValidator, '123 456 789 01234')).toBe(true);
  });

  it('doit refuser un SIRET qui n’a pas 14 chiffres', () => {
    // alors
    expect(valid(siretValidator, '1234567890123')).toBe(false);
    expect(valid(siretValidator, '1234567890123A')).toBe(false);
  });

  it('doit accepter une date de naissance passée', () => {
    // alors
    expect(valid(birthDateValidator, '1985-03-12')).toBe(true);
  });

  it('doit refuser une date de naissance future, trop ancienne ou invalide', () => {
    // étant donné
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().substring(0, 10);

    // alors
    expect(valid(birthDateValidator, tomorrow)).toBe(false);
    expect(valid(birthDateValidator, '1850-01-01')).toBe(false);
    expect(valid(birthDateValidator, '2020-13-45')).toBe(false);
  });
});

describe('displayName', () => {
  it('doit afficher le prénom et le nom d’un particulier', () => {
    // alors
    expect(displayName(assure())).toBe('Jean Dupont');
  });

  it("doit afficher la raison sociale d'un professionnel", () => {
    // alors
    expect(displayName(assure({ type: 'pro', companyName: 'Dupont SARL' }))).toBe('Dupont SARL');
  });
});

describe('matchesSearch', () => {
  it('doit ignorer la casse et les accents', () => {
    // alors
    expect(matchesSearch(assure({ lastName: 'Élodie-Martin' }), 'elodie')).toBe(true);
    expect(matchesSearch(assure(), 'DUPONT')).toBe(true);
  });

  it('doit exiger que tous les mots se retrouvent', () => {
    // alors
    expect(matchesSearch(assure(), 'jean lyon')).toBe(true);
    expect(matchesSearch(assure(), 'jean paris')).toBe(false);
  });

  it("doit chercher dans l'email, le téléphone (sans espaces) et la société", () => {
    // alors
    expect(matchesSearch(assure(), 'jean.dupont@example')).toBe(true);
    expect(matchesSearch(assure(), '0612345678')).toBe(true);
    expect(matchesSearch(assure({ type: 'pro', companyName: 'Boulangerie Soleil' }), 'soleil')).toBe(true);
  });

  it('doit garder tout le monde quand la recherche est vide', () => {
    // alors
    expect(matchesSearch(assure(), '   ')).toBe(true);
  });
});

describe('findDuplicates', () => {
  describe('étant donné Jean Dupont et Marie Curie déjà enregistrés', () => {
    const existing = [assure(), assure({ id: 'a2', firstName: 'Marie', lastName: 'Curie', email: 'marie@example.fr', birthDate: '1990-01-01' })];

    it('doit repérer le même email, sans tenir compte de la casse', () => {
      // alors
      expect(findDuplicates({ email: 'JEAN.DUPONT@example.fr' }, existing).map(a => a.id)).toEqual(['a1']);
    });

    it('doit repérer les mêmes nom, prénom et date de naissance, sans tenir compte des accents', () => {
      // étant donné
      const candidate = { firstName: 'jean', lastName: 'DÙPONT', birthDate: '1985-03-12' };

      // alors
      expect(findDuplicates(candidate, existing).map(a => a.id)).toEqual(['a1']);
    });

    it('doit ne pas prendre pour un doublon un homonyme né un autre jour', () => {
      // alors
      expect(findDuplicates({ firstName: 'Jean', lastName: 'Dupont', birthDate: '1970-01-01' }, existing)).toEqual([]);
    });

    it('doit ne pas se contenter du nom seul quand la date de naissance manque', () => {
      // alors
      expect(findDuplicates({ firstName: 'Jean', lastName: 'Dupont' }, existing)).toEqual([]);
    });

    it("doit écarter l'assuré en cours de modification", () => {
      // alors
      expect(findDuplicates({ email: 'jean.dupont@example.fr' }, existing, 'a1')).toEqual([]);
    });
  });

  it("doit ne rapprocher un email vide d'aucun assuré sans email", () => {
    // alors
    expect(findDuplicates({ email: '' }, [assure({ email: null })])).toEqual([]);
  });
});

describe('normalize', () => {
  it('doit retirer accents, majuscules et espaces superflus', () => {
    // alors
    expect(normalize('  Éric   DE  la Tour ')).toBe('eric de la tour');
  });

  it('doit rendre une chaîne vide pour une valeur absente', () => {
    // alors
    expect(normalize(null)).toBe('');
  });
});
