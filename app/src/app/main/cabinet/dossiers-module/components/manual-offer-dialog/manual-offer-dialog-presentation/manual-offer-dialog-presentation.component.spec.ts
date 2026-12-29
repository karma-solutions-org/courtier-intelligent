import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Guarantee, Offer } from '@shared';
import { page } from 'vitest/browser';
import { ManualOfferDialogData, ManualOfferDialogPresentationComponent } from './manual-offer-dialog-presentation.component';

const GUARANTEES = [
  { code: 'RC', label: 'Responsabilité civile' },
  { code: 'VOL', label: 'Vol' },
] as Guarantee[];

describe('ManualOfferDialogPresentationComponent', () => {
  let close: ReturnType<typeof vi.fn>;

  function open(offer: Partial<Offer> | null = null) {
    close = vi.fn();
    const data: ManualOfferDialogData = { insurerName: 'Allianz', guarantees: GUARANTEES, offer: offer as Offer | null };
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(ManualOfferDialogPresentationComponent);
    return page.elementLocator(fixture.nativeElement);
  }

  const save = (root: ReturnType<typeof open>) => root.getByRole('button', { name: 'Enregistrer l’offre' }).click();

  it("doit afficher l'assureur et une ligne par garantie du référentiel", async () => {
    // étant donné
    const root = open();

    // alors
    await expect.element(root.getByRole('heading', { name: 'Saisir l’offre · Allianz' })).toBeVisible();
    await expect.element(root.getByRole('checkbox', { name: 'Responsabilité civile' })).toBeVisible();
    await expect.element(root.getByRole('checkbox', { name: 'Vol' })).toBeVisible();
  });

  it("doit ne pas enregistrer l'offre, et doit afficher le problème en gardant la saisie, quand le courtier enregistre sans prime", async () => {
    // étant donné
    const root = open();

    // quand
    await root.getByRole('textbox', { name: 'Numéro de devis' }).fill('D-42');
    await save(root);

    // alors
    expect(close).not.toHaveBeenCalled();
    await expect.element(root.getByRole('alert')).toHaveTextContent('Renseignez la prime annuelle ou la prime mensuelle.');
    await expect.element(root.getByRole('textbox', { name: 'Numéro de devis' })).toHaveValue('D-42');
  });

  it("doit enregistrer l'offre avec seulement les garanties renseignées, les exclusions une par ligne et la franchise générale", async () => {
    // étant donné
    const root = open();

    // quand
    await root.getByRole('textbox', { name: 'Numéro de devis' }).fill('  D-42  ');
    await root.getByRole('spinbutton', { name: 'Prime annuelle (€)' }).fill('612.5');
    await root.getByRole('spinbutton', { name: 'Franchise générale (€)' }).fill('300');
    await root.getByRole('checkbox', { name: 'Responsabilité civile' }).click();
    await root.getByRole('spinbutton', { name: 'Responsabilité civile : Plafond (€)' }).fill('1000000');
    await root.getByRole('textbox', { name: 'Exclusions (une par ligne)' }).fill('Conduite sans permis\n\n  Courses  ');
    await save(root);

    // alors
    expect(close).toHaveBeenCalledWith({
      offer: {
        quoteNumber: 'D-42',
        premiumAnnual: 612.5,
        premiumMonthly: null,
        deductibles: { general: 300 },
        guarantees: [{ code: 'RC', label: 'Responsabilité civile', included: true, limit: 1000000, deductible: null }],
        exclusions: ['Conduite sans permis', 'Courses'],
      },
      file: null,
    });
  });

  it('doit enregistrer comme non incluse une garantie non cochée mais avec un montant', async () => {
    // étant donné
    const root = open();

    // quand
    await root.getByRole('spinbutton', { name: 'Prime mensuelle (€)' }).fill('49');
    await root.getByRole('spinbutton', { name: 'Vol : Franchise (€)' }).fill('500');
    await save(root);

    // alors
    const { offer } = close.mock.calls[0][0];
    expect(offer.quoteNumber).toBeNull();
    expect(offer.deductibles).toEqual({});
    expect(offer.guarantees).toEqual([{ code: 'VOL', label: 'Vol', included: false, limit: null, deductible: 500 }]);
  });

  it('doit partir de l’offre déjà enregistrée et signaler le devis déjà joint quand le courtier corrige une offre', async () => {
    // étant donné
    const root = open({
      quoteNumber: 'D-1',
      premiumAnnual: 700,
      premiumMonthly: null,
      deductibles: { general: 150 },
      guarantees: [{ code: 'VOL', label: 'Vol', included: true, limit: 20000, deductible: null }],
      exclusions: ['Usage pro'],
      documentId: 'doc-1',
    });

    // alors
    await expect.element(root.getByRole('textbox', { name: 'Numéro de devis' })).toHaveValue('D-1');
    await expect.element(root.getByRole('spinbutton', { name: 'Prime annuelle (€)' })).toHaveValue(700);
    await expect.element(root.getByRole('checkbox', { name: 'Vol' })).toBeChecked();
    await expect.element(root.getByText(/Un devis est déjà joint/)).toBeVisible();

    // quand
    await save(root);

    // alors
    expect(close).toHaveBeenCalledWith({
      offer: {
        quoteNumber: 'D-1',
        premiumAnnual: 700,
        premiumMonthly: null,
        deductibles: { general: 150 },
        guarantees: [{ code: 'VOL', label: 'Vol', included: true, limit: 20000, deductible: null }],
        exclusions: ['Usage pro'],
      },
      file: null,
    });
  });

  describe("étant donné un devis à joindre à l'offre", () => {
    const input = (root: ReturnType<typeof open>) => root.element().querySelector<HTMLInputElement>('input[type="file"]')!;
    const pick = (root: ReturnType<typeof open>, file: File) => {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      const el = input(root);
      el.files = transfer.files;
      el.dispatchEvent(new Event('change'));
    };

    it('doit accepter un PDF et le renvoyer avec l’offre quand le courtier enregistre', async () => {
      // étant donné
      const root = open();
      const pdf = new File(['%PDF'], 'devis.pdf', { type: 'application/pdf' });

      // quand
      pick(root, pdf);

      // alors
      await expect.element(root.getByText('devis.pdf')).toBeVisible();

      // quand
      await root.getByRole('spinbutton', { name: 'Prime annuelle (€)' }).fill('500');
      await save(root);

      // alors
      expect(close.mock.calls[0][0].file).toBe(pdf);
    });

    it('doit refuser un autre type de fichier ou un fichier de plus de 10 Mo', async () => {
      // étant donné
      const root = open();

      // quand
      pick(root, new File(['x'], 'devis.docx', { type: 'application/msword' }));

      // alors
      await expect.element(root.getByRole('alert')).toHaveTextContent('Fichier refusé : PDF, JPG ou PNG de 10 Mo maximum.');

      // quand
      const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'gros.pdf', { type: 'application/pdf' });
      pick(root, big);

      // alors
      await expect.element(root.getByRole('alert')).toHaveTextContent('Fichier refusé : PDF, JPG ou PNG de 10 Mo maximum.');
      await expect.element(root.getByText('gros.pdf')).not.toBeInTheDocument();
    });
  });
});
