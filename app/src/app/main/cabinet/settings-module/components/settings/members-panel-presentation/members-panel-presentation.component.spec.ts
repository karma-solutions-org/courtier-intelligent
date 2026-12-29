import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { faker } from '@faker-js/faker';
import { Invitation, Member, MemberStatus, CabinetRole } from '@shared';
import { page } from 'vitest/browser';
import { mockInvitation, mockMember, mockTimestamp } from '../../../../../../core/utils/unit-test-utils/mocks/cabinet.mock';
import { MembersPanelPresentationComponent } from './members-panel-presentation.component';

/** L'onglet « Membres » des paramètres, tel que l'admin du cabinet le manipule. */
class MembersPanelTester {
  readonly fixture = TestBed.createComponent(MembersPanelPresentationComponent);
  readonly root = page.elementLocator(this.fixture.nativeElement);

  readonly inviteEmail = this.root.getByRole('textbox', { name: 'Email' });
  readonly inviteButton = this.root.getByRole('button', { name: 'Inviter' });

  readonly invited: { email: string; role: CabinetRole }[] = [];
  readonly roleChanges: { uid: string; role: CabinetRole }[] = [];
  readonly statusChanges: { uid: string; status: MemberStatus }[] = [];
  readonly cancelledInvitations: string[] = [];
  readonly deviceResets: string[] = [];

  constructor() {
    const component = this.fixture.componentInstance;
    component.invited.subscribe(event => this.invited.push(event));
    component.roleChanged.subscribe(event => this.roleChanges.push(event));
    component.statusChanged.subscribe(event => this.statusChanges.push(event));
    component.invitationCancelled.subscribe(id => this.cancelledInvitations.push(id));
    component.deviceReset.subscribe(uid => this.deviceResets.push(uid));
  }

  setInputs(inputs: {
    members?: Member[];
    invitations?: Invitation[];
    currentUid?: string | null;
    maxUtilisateurs?: number;
    deviceResetsUsed?: number;
    deviceResetsQuota?: number;
    maxAppareilsParUtilisateur?: number;
  }): void {
    for (const [name, value] of Object.entries(inputs)) {
      this.fixture.componentRef.setInput(name, value);
    }
  }

  /** La ligne du tableau d'un membre. */
  row(member: Member) {
    return this.root.getByRole('row').filter({ hasText: member.email! });
  }
}

describe('MembersPanelPresentationComponent', () => {
  let tester: MembersPanelTester;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
    tester = new MembersPanelTester();
  });

  it("doit inviter un collaborateur en courtier par défaut, avec l'email en minuscules", async () => {
    // étant donné
    const email = faker.internet.email();

    // quand
    await tester.inviteEmail.fill(`  ${email.toUpperCase()}  `);
    await tester.inviteButton.click();

    // alors
    expect(tester.invited).toEqual([{ email: email.toLowerCase(), role: 'courtier' }]);
  });

  it("doit refuser d'envoyer une invitation quand l'email n'est pas valide", async () => {
    // quand
    await tester.inviteEmail.fill('pas-un-email');
    await tester.inviteButton.click();

    // alors
    await expect.element(tester.root.getByText("L'email n'est pas valide")).toBeVisible();
    expect(tester.invited).toEqual([]);
  });

  it('doit lister les membres avec leur statut', async () => {
    // étant donné
    const active = mockMember({ status: 'active' });
    const disabled = mockMember({ status: 'disabled' });
    tester.setInputs({ members: [active, disabled] });

    // alors
    await expect.element(tester.row(active).getByText('Actif', { exact: true })).toBeVisible();
    await expect.element(tester.row(disabled).getByText('Désactivé', { exact: true })).toBeVisible();
  });

  it("doit désactiver un collègue actif et réactiver un collègue désactivé quand l'admin le demande", async () => {
    // étant donné
    const colleague = mockMember({ status: 'active' });
    const former = mockMember({ status: 'disabled' });
    tester.setInputs({ members: [colleague, former] });

    // quand
    await tester.row(colleague).getByRole('button', { name: 'Désactiver' }).click();
    await tester.row(former).getByRole('button', { name: 'Réactiver' }).click();

    // alors
    expect(tester.statusChanges).toEqual([
      { uid: colleague.id, status: 'disabled' },
      { uid: former.id, status: 'active' },
    ]);
  });

  it("doit empêcher l'admin de modifier son propre rôle et de se désactiver", async () => {
    // étant donné
    const me = mockMember({ role: 'admin' });
    tester.setInputs({ members: [me], currentUid: me.id });

    // alors
    await expect.element(tester.row(me).getByText('(vous)')).toBeVisible();
    // mat-select signale son état par aria-disabled, pas par l'attribut disabled.
    await expect.element(tester.row(me).getByRole('combobox')).toHaveAttribute('aria-disabled', 'true');
    await expect.element(tester.row(me).getByRole('button', { name: 'Désactiver' })).not.toBeInTheDocument();
  });

  it("doit changer le rôle d'un collègue quand l'admin en choisit un autre", async () => {
    // étant donné
    const colleague = mockMember({ role: 'courtier' });
    tester.setInputs({ members: [colleague] });

    // quand
    await tester.row(colleague).getByRole('combobox').click();
    await page.getByRole('option', { name: 'Administrateur' }).click();

    // alors
    expect(tester.roleChanges).toEqual([{ uid: colleague.id, role: 'admin' }]);
  });

  it('doit montrer les invitations en attente', async () => {
    // étant donné
    const invitation = mockInvitation({ role: 'admin' });
    tester.setInputs({ invitations: [invitation] });

    // alors
    await expect.element(tester.root.getByText('Invitations en attente')).toBeVisible();
    await expect.element(tester.root.getByText(invitation.email)).toBeVisible();
  });

  describe("Limite d'utilisateurs de l'offre", () => {
    it('doit compter les membres actifs et les invitations en attente', async () => {
      // étant donné
      tester.setInputs({
        members: [mockMember({ status: 'active' }), mockMember({ status: 'disabled' })],
        invitations: [mockInvitation()],
        maxUtilisateurs: 3,
      });

      // alors
      await expect.element(tester.root.getByText('2 / 3')).toBeVisible();
      await expect.element(tester.inviteButton).toBeEnabled();
    });

    it('doit bloquer les invitations quand la limite est atteinte', async () => {
      // étant donné
      tester.setInputs({
        members: [mockMember({ status: 'active' }), mockMember({ status: 'active' })],
        invitations: [mockInvitation()],
        maxUtilisateurs: 3,
      });

      // alors
      await expect.element(tester.root.getByText('3 / 3')).toBeVisible();
      await expect.element(tester.root.getByText(/a atteint sa limite/)).toBeVisible();
      await expect.element(tester.inviteButton).toBeDisabled();
    });

    it("doit annuler une invitation pour libérer une place quand l'admin le demande", async () => {
      // étant donné
      const invitation = mockInvitation();
      tester.setInputs({ invitations: [invitation] });

      // quand
      await tester.root.getByRole('button', { name: 'Annuler' }).click();

      // alors
      expect(tester.cancelledInvitations).toEqual([invitation.id]);
    });
  });

  describe('Appareil lié', () => {
    const withDevice = () => mockMember({ device: { id: 'appareil-1', label: 'Chrome · Windows', boundAt: mockTimestamp() } });

    it("doit montrer l'appareil lié de chaque membre", async () => {
      // étant donné
      const member = withDevice();
      const noDevice = mockMember({ device: null });
      tester.setInputs({ members: [member, noDevice] });

      // alors
      await expect.element(tester.row(member).getByText('Chrome · Windows')).toBeVisible();
      await expect.element(tester.row(noDevice).getByText('Aucun appareil lié')).toBeVisible();
    });

    describe("étant donné une offre qui autorise plusieurs appareils et un membre qui en a lié deux", () => {
      let member: Member;

      beforeEach(() => {
        member = mockMember({
          device: { id: 'appareil-1', label: 'Chrome · Windows', boundAt: mockTimestamp() },
          extraDevices: [{ id: 'appareil-2', label: 'Edge · macOS', boundAt: mockTimestamp() }],
        });
        tester.setInputs({ members: [member], maxAppareilsParUtilisateur: 2 });
      });

      it('doit montrer tous ses appareils liés et la limite par utilisateur', async () => {
        // alors
        await expect.element(tester.row(member).getByText('Chrome · Windows')).toBeVisible();
        await expect.element(tester.row(member).getByText('Edge · macOS')).toBeVisible();
        await expect.element(tester.root.getByText(/Appareils par utilisateur/)).toBeVisible();
      });

      it("doit réinitialiser ses appareils quand l'admin le demande et confirme", async () => {
        // quand
        await tester.row(member).getByRole('button', { name: 'Réinitialiser les appareils' }).click();
        await tester.row(member).getByRole('button', { name: 'Confirmer' }).click();

        // alors
        expect(tester.deviceResets).toEqual([member.id]);
      });
    });

    it("doit masquer la limite d'appareils quand l'offre n'autorise qu'un appareil par utilisateur", async () => {
      // étant donné
      tester.setInputs({ members: [withDevice()], maxAppareilsParUtilisateur: 1 });

      // alors
      await expect.element(tester.root.getByText(/Appareils par utilisateur/)).not.toBeInTheDocument();
    });

    it("doit réinitialiser l'appareil seulement quand l'admin confirme", async () => {
      // étant donné
      const member = withDevice();
      tester.setInputs({ members: [member] });
      await tester.row(member).getByRole('button', { name: "Réinitialiser l'appareil" }).click();
      expect(tester.deviceResets).toEqual([]);

      // quand
      await tester.row(member).getByRole('button', { name: 'Confirmer' }).click();

      // alors
      expect(tester.deviceResets).toEqual([member.id]);
    });

    it('doit bloquer la réinitialisation quand le quota du mois est atteint', async () => {
      // étant donné
      const member = withDevice();
      tester.setInputs({ members: [member], deviceResetsUsed: 2, deviceResetsQuota: 2 });

      // alors
      await expect.element(tester.root.getByText('2 / 2')).toBeVisible();
      await expect.element(tester.root.getByText(/Quota de réinitialisations atteint/)).toBeVisible();
      await expect.element(tester.row(member).getByRole('button', { name: "Réinitialiser l'appareil" })).toBeDisabled();
    });
  });
});
