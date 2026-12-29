import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import {
  cleanUpEmulatedFirebase,
  openSession,
  provideEmulatedFirebase,
  signIn,
} from '../../../../core/utils/unit-test-utils/emulators/emulated-firebase';
import { createUser, resetEmulators, seed } from '../../../../core/utils/unit-test-utils/emulators/emulator-owner';
import { AssuresService } from './assures.service';

/** Le cabinet du courtier connecté. */
const _CABINET_A = 'cabinet-a';

/** Un autre cabinet, dont il ne doit rien voir. */
const _CABINET_B = 'cabinet-b';

/** Les assurés de chaque cabinet, par leur nom de famille. */
const _NAMES_A = ['Martin', 'Durand'];
const _NAMES_B = ['Bernard'];

/** Un cabinet actif et un membre actif, comme le backend les écrit (`createCabinet`). */
async function _seedCabinet(cabinetId: string, memberUid: string): Promise<void> {
  await seed(`ci_cabinets/${cabinetId}`, { name: cabinetId, active: true, planId: 'essentiel', ownerUid: memberUid });
  await seed(`ci_cabinets/${cabinetId}/ci_members/${memberUid}`, { role: 'courtier', status: 'active' });
}

async function _seedAssures(cabinetId: string, lastNames: string[]): Promise<void> {
  for (const lastName of lastNames) {
    await seed(`ci_cabinets/${cabinetId}/ci_assures/${lastName.toLowerCase()}`, {
      type: 'particulier',
      firstName: 'Claire',
      lastName,
      createdBy: 'backend',
    });
  }
}

describe('AssuresService', () => {
  let service: AssuresService;

  beforeEach(async () => {
    await resetEmulators();
    TestBed.configureTestingModule({ providers: [provideEmulatedFirebase()] });
    service = TestBed.inject(AssuresService);
  });

  afterEach(async () => {
    await cleanUpEmulatedFirebase();
  });

  describe('étant donné un courtier du cabinet A connecté, et des assurés dans les cabinets A et B', () => {
    beforeEach(async () => {
      const courtier = await createUser({ ci_cabinet_id: _CABINET_A, ci_role: 'courtier' });
      await _seedCabinet(_CABINET_A, courtier.uid);
      await _seedCabinet(_CABINET_B, 'admin-b');
      await _seedAssures(_CABINET_A, _NAMES_A);
      await _seedAssures(_CABINET_B, _NAMES_B);
      await signIn(courtier);
      await openSession();
    });

    it('doit lister les assurés de son cabinet, triés par nom', async () => {
      // quand
      const assures = await firstValueFrom(service.watchAssures(_CABINET_A));

      // alors
      expect(assures.map((assure) => assure.lastName)).toEqual(['Durand', 'Martin']);
    });

    it('doit être refusé quand il lit les assurés du cabinet B', async () => {
      // quand
      const reading = firstValueFrom(service.watchAssures(_CABINET_B));

      // alors
      await expect(reading).rejects.toMatchObject({ code: 'permission-denied' });
    });
  });

  describe("étant donné un courtier du cabinet A connecté, dont la session n'est pas ouverte", () => {
    beforeEach(async () => {
      const courtier = await createUser({ ci_cabinet_id: _CABINET_A, ci_role: 'courtier' });
      await _seedCabinet(_CABINET_A, courtier.uid);
      await _seedAssures(_CABINET_A, _NAMES_A);
      await signIn(courtier);
    });

    it('doit être refusé quand il lit les assurés de son cabinet', async () => {
      // quand
      const reading = firstValueFrom(service.watchAssures(_CABINET_A));

      // alors
      await expect(reading).rejects.toMatchObject({ code: 'permission-denied' });
    });
  });
});
