import {
  resetEmulators,
  seedAssure,
  seedCabinet,
  seedDossier,
  type TestUser,
} from './support/emulators';
import { expect, test } from './support/extension';
import { signIn } from './support/session';

const ADMIN_CONSTANT: TestUser = {
  email: 'claire.vidal@cabinet-test.fr',
  password: 'Motdepasse1!',
  displayName: 'Claire Vidal',
};
const NO_APP_SESSION_CONSTANT =
  'Ouvrez Courtier Intelligent dans votre navigateur et connectez-vous avant d’utiliser l’extension.';

test.describe("étant donné l'extension installée", () => {
  test.beforeEach(async () => {
    await resetEmulators();
    await seedCabinet('Cabinet Vidal', ADMIN_CONSTANT);
  });

  test("doit se connecter d'elle-même au compte du courtier quand il se connecte à l'app", async ({
    page,
    sidePanel,
  }) => {
    // étant donné
    await signIn(page, ADMIN_CONSTANT);

    // quand
    const panel = await sidePanel();

    // alors
    await expect(page.getByRole('status').filter({ hasText: 'Extension installée' })).toBeVisible();
    await expect(panel.locator('#account-name')).toHaveText(ADMIN_CONSTANT.displayName);
  });

  test("doit refuser la connexion quand aucune app n'est ouverte", async ({ sidePanel }) => {
    // étant donné
    const panel = await sidePanel();

    // quand
    await panel.getByText('Se connecter avec email et mot de passe').click();
    await panel.getByLabel('Email').fill(ADMIN_CONSTANT.email);
    await panel.getByLabel('Mot de passe').fill(ADMIN_CONSTANT.password);
    await panel.getByRole('button', { name: 'Se connecter' }).click();

    // alors
    await expect(panel.getByRole('alert')).toHaveText(NO_APP_SESSION_CONSTANT);
  });
});

/** Un dossier auto complet : tous les champs obligatoires de l'extranet de démo ont une réponse. */
const AUTO_DATA_CONSTANT = {
  'client.lastName': 'Dupont',
  'client.firstName': 'Jean',
  'client.birthDate': '1985-03-12',
  'client.email': 'jean@example.fr',
  'client.address.street': '1 rue de la Paix',
  'client.address.postalCode': '75002',
  'client.address.city': 'Paris',
  'vehicle.registration': 'AB-123-CD',
  'vehicle.brand': 'Renault',
  'vehicle.model': 'Clio',
  'vehicle.version': '1.0 TCe 90 Zen',
  'vehicle.firstRegistrationDate': '2019-05-01',
  'vehicle.fiscalPower': 5,
  'vehicle.energyType': 'essence',
  'vehicle.vehicleType': 'voiture',
  'vehicle.usage': 'prive',
  'vehicle.parkingType': 'garage_prive',
  'vehicle.parkingPostalCode': '75002',
  'vehicle.parkingCity': 'Paris',
  'driver.lastName': 'Dupont',
  'driver.firstName': 'Jean',
  'driver.birthDate': '1985-03-12',
  'driver.licenseDate': '2004-07-01',
  'driver.licenseType': 'B',
  'driver.socioProfessionalCategory': 'cadre',
  'insuranceHistory.currentlyInsured': false,
  'insuranceHistory.bonusMalus': { value: 0.9, knowledge: 'KNOWN' },
  'insuranceHistory.claimsCount': { value: 0, knowledge: 'KNOWN' },
  'insuranceHistory.nonResponsibleClaimsCount': { value: 0, knowledge: 'KNOWN' },
  'insuranceHistory.wasTerminated': false,
};
const INSURER_ID_CONSTANT = 'assureur-test-local';
const INSURER_NAME_CONSTANT = 'Assureur Test (démo locale)';

test.describe("étant donné un dossier complet, au besoin validé, à tarifer sur l'extranet de démo", () => {
  let dossierId: string;

  test.beforeEach(async () => {
    await resetEmulators();
    const { cabinetId, uid } = await seedCabinet('Cabinet Vidal', ADMIN_CONSTANT);
    const assureId = await seedAssure(cabinetId, { firstName: 'Jean', lastName: 'Dupont' });
    dossierId = await seedDossier(cabinetId, {
      reference: 'D-2026-0001',
      assureId,
      assignedTo: uid,
      status: 'besoin_valide',
      data: AUTO_DATA_CONSTANT,
      insurerIds: [INSURER_ID_CONSTANT],
      needValidated: true,
    });
  });

  test("doit afficher dans le dossier l'offre lue par l'extension sur l'extranet", async ({
    context,
    page,
  }) => {
    // étant donné
    await signIn(page, ADMIN_CONSTANT);
    await page.goto(`/espace/dossiers/${dossierId}`);
    const card = page.getByRole('article', { name: INSURER_NAME_CONSTANT });

    // quand
    const opening = context.waitForEvent('page');
    await card.getByRole('button', { name: 'Tarifer' }).click();
    const extranet = await opening;
    await extranet.getByRole('link', { name: "Accéder à l'espace courtier" }).click();
    await expect(card).toContainText("À valider sur l'extranet", { timeout: 60_000 });
    await extranet.getByRole('button', { name: 'Calculer mon tarif' }).click();

    // alors
    await expect(card).toContainText('À vérifier', { timeout: 30_000 });
    await expect(card).toContainText(/588,6\s€ \/ an/);
    await expect(card).toContainText('Devis DEMO-2026-0042');
  });
});
