import { Assure, Dossier } from '@shared';
import { TrashSources } from '../models/trash.model';
import { NOT_LOADING, trashGroups, visibleTrashGroups } from './trash.utils';

const at = (millis: number) => ({ toMillis: () => millis });
const now = Date.now();
const assure = (overrides: Partial<Assure>): Assure =>
  ({ id: 'a1', type: 'particulier', firstName: 'Élodie', lastName: 'Martin', deletedAt: at(now), ...overrides }) as Assure;
const dossier = (overrides: Partial<Dossier>): Dossier =>
  ({ id: 'd1', reference: '2026-000001', assureId: 'a1', status: 'complet', deletedAt: at(now), deletedWith: null, ...overrides }) as Dossier;

const sources = (overrides: Partial<TrashSources>): TrashSources => ({
  deletedAssures: { items: [], hasMore: false, loaded: true },
  deletedDossiers: { items: [], hasMore: false, loaded: true },
  search: null,
  dossierAssures: [],
  loadingMore: NOT_LOADING,
  searchLoadingMore: NOT_LOADING,
  searching: false,
  ...overrides,
});

describe('trashGroups', () => {
  it('doit bloquer un dossier dont le client est dans la corbeille', () => {
    // étant donné
    const trash = sources({ deletedAssures: { items: [assure({})], hasMore: false, loaded: true }, deletedDossiers: { items: [dossier({})], hasMore: false, loaded: true } });

    // quand
    const [, dossiers] = trashGroups(trash);

    // alors
    expect(dossiers.rows[0].blocked).toContain('restaurez le client');
  });

  it('doit ranger les dossiers partis avec leur client sur la ligne du client, protégée s’il a une proposition envoyée', () => {
    // étant donné
    const trash = sources({
      deletedAssures: { items: [assure({})], hasMore: false, loaded: true },
      deletedDossiers: { items: [dossier({ deletedWith: 'a1', status: 'proposition_envoyee' })], hasMore: false, loaded: true },
    });

    // quand
    const [clients, dossiers] = trashGroups(trash);

    // alors
    expect(dossiers.rows).toEqual([]);
    expect(clients.rows[0].protected).toBe(true);
  });

  it('doit afficher un chargement tant que la première réponse n’est pas arrivée', () => {
    // étant donné
    const trash = sources({ deletedAssures: { items: [], hasMore: false, loaded: false } });

    // quand
    const [clients] = trashGroups(trash);

    // alors
    expect(clients.loading).toBe(true);
  });
});

describe('visibleTrashGroups', () => {
  describe('étant donné un client supprimé à l’instant et un autre il y a 40 jours', () => {
    const groups = trashGroups(
      sources({
        deletedAssures: { items: [assure({}), assure({ id: 'a2', firstName: 'Paul', lastName: 'Durand', deletedAt: at(now - 40 * 86_400_000) })], hasMore: false, loaded: true },
      }),
    );

    it('doit filtrer sur le texte, sans tenir compte des accents', () => {
      // quand
      const [clients] = visibleTrashGroups(groups, { query: 'elodie', kind: 'all', period: 0 }, false);

      // alors
      expect(clients.rows.map((row) => row.id)).toEqual(['a1']);
    });

    it('doit filtrer sur la période de suppression', () => {
      // quand
      const [clients] = visibleTrashGroups(groups, { query: '', kind: 'all', period: 30 }, false);

      // alors
      expect(clients.rows.map((row) => row.id)).toEqual(['a1']);
    });

    it('doit filtrer sur le type', () => {
      // quand
      const visible = visibleTrashGroups(groups, { query: '', kind: 'dossier', period: 0 }, false);

      // alors
      expect(visible.map((group) => group.kind)).toEqual(['dossier']);
    });
  });
});
