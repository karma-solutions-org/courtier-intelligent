import { Assure, Dossier } from '@shared';
import { assureDetails, dossierLink, dossierStats, initialsOf } from './assure-detail.utils';

const assure = (overrides: Partial<Assure>): Assure =>
  ({ id: 'a1', type: 'particulier', firstName: 'Élodie', lastName: 'Martin', ...overrides }) as Assure;

describe('initialsOf', () => {
  it('doit prendre les initiales des deux premiers mots du nom', () => {
    // alors
    expect(initialsOf(assure({}))).toHaveLength(2);
  });

  it('doit rendre « ? » quand le nom est vide', () => {
    // alors
    expect(initialsOf(assure({ firstName: '', lastName: '' }))).toBe('?');
  });
});

describe('assureDetails', () => {
  it('doit mettre la société en premier pour un professionnel', () => {
    // quand
    const labels = assureDetails(assure({ type: 'pro', companyName: 'ACME', siret: '12345678901234' })).map((field) => field.label);

    // alors
    expect(labels.slice(0, 2)).toEqual(['Raison sociale', 'SIRET']);
  });

  it('doit afficher la date de naissance au format français', () => {
    // quand
    const birth = assureDetails(assure({ birthDate: '1985-04-12' })).find((field) => field.label === 'Date de naissance');

    // alors
    expect(birth?.value).toBe('12/04/1985');
  });
});

describe('dossierStats', () => {
  it('doit compter les dossiers en cours et souscrits', () => {
    // étant donné
    const dossiers = [{ status: 'brouillon' }, { status: 'souscrit' }, { status: 'refuse' }] as Dossier[];

    // alors
    expect(dossierStats(dossiers)).toEqual({ inProgress: 1, won: 1 });
  });
});

describe('dossierLink', () => {
  it('doit reprendre un brouillon dans son questionnaire', () => {
    // alors
    expect(dossierLink({ id: 'd1', status: 'brouillon' }).at(-1)).toBe('brouillon');
  });

  it('doit ouvrir un autre dossier sur sa fiche', () => {
    // alors
    expect(dossierLink({ id: 'd1', status: 'complet' }).at(-1)).toBe('d1');
  });
});
