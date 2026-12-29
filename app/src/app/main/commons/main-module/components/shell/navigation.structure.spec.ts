import { navigationFor } from './navigation.structure';

/** Les libellés visibles, section par section, pour un rôle. */
const labelsFor = (role: Parameters<typeof navigationFor>[0]) =>
  navigationFor(role).flatMap(section => section.items.map(item => item.label));

describe('navigationFor', () => {
  it('doit montrer au courtier le tableau de bord et les devis, sans les paramètres du cabinet', () => {
    // alors
    expect(labelsFor('courtier')).toEqual(['Tableau de bord', 'Devis']);
  });

  it("doit ajouter les paramètres du cabinet pour l'admin", () => {
    // alors
    expect(labelsFor('admin')).toEqual(['Tableau de bord', 'Devis', 'Paramètres', 'Corbeille']);
  });

  it('doit montrer seulement le tableau de bord à un compte sans cabinet', () => {
    // alors
    expect(labelsFor(null)).toEqual(['Tableau de bord']);
  });

  it('doit omettre les sections vides', () => {
    for (const role of ['courtier', 'admin', null] as const) {
      // alors
      expect(navigationFor(role).every(section => section.items.length > 0)).toBe(true);
    }
  });
});
