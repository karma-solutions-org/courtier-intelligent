import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { page, userEvent } from 'vitest/browser';
import { TableCellDirective } from '../directives/table-cell.directive';
import { TableColumn } from '../models/table-column.model';
import { TablePresentationComponent } from './table-presentation.component';

interface Row {
  id: string;
  name: string;
  city: string | null;
}

const ROWS: Row[] = [
  { id: 'a1', name: 'Léa', city: 'Lyon' },
  { id: 'a2', name: 'Paul', city: null },
];

@Component({
  imports: [TablePresentationComponent, TableCellDirective],
  template: `
    <app-table
      [columns]="columns"
      [rows]="rows()"
      [trackBy]="byId"
      [loading]="loading()"
      loadingMessage="Patientez…"
      emptyMessage="Aucun client."
      [clickable]="clickable()"
      [rowLink]="rowLink()"
      [rowClass]="rowClass"
      (rowClick)="clicked.push($event.id)"
    >
      <ng-template appTableCell="name" let-row let-index="index"><strong>{{ index + 1 }}. {{ row.name }}</strong></ng-template>
      <p>Pied de liste</p>
    </app-table>
  `,
})
class HostComponent {
  readonly columns: TableColumn[] = [
    { key: 'name', label: 'Client' },
    { key: 'city', label: 'Ville', align: 'end', width: '120px', mono: true },
  ];
  readonly rows = signal<Row[]>(ROWS);
  readonly loading = signal(false);
  readonly clickable = signal(false);
  readonly rowLink = signal<((row: Row) => string[] | null) | null>(null);
  readonly rowClass = (row: Row) => (row.city ? null : 'incomplete');
  readonly byId = (row: Row) => row.id;
  readonly clicked: string[] = [];
}

async function setup(change: (host: HostComponent) => void = () => {}) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(HostComponent);
  change(fixture.componentInstance);
  await fixture.whenStable();
  return { host: fixture.componentInstance, root: page.elementLocator(fixture.nativeElement) };
}

describe('TablePresentationComponent', () => {
  it('en-têtes, gabarit de cellule, valeur brute ou « — » si vide, puis contenu projeté', async () => {
    const { root } = await setup();
    await expect.element(root.getByRole('columnheader', { name: 'Client' })).toBeVisible();
    const city = root.getByRole('columnheader', { name: 'Ville' });
    await expect.element(city).toHaveAttribute('data-align', 'end');
    await expect.element(city).toHaveStyle({ width: '120px' });

    const rows = root.getByRole('row');
    expect(rows.elements()).toHaveLength(3);
    expect(rows.nth(1).getByRole('cell').elements().map(cell => cell.textContent?.trim())).toEqual(['1. Léa', 'Lyon']);
    expect(rows.nth(2).getByRole('cell').elements().map(cell => cell.textContent?.trim())).toEqual(['2. Paul', '—']);
    await expect.element(rows.nth(1).getByRole('cell').nth(1)).toHaveClass('mono');
    await expect.element(root.getByText('Pied de liste')).toBeVisible();
  });

  it('classe de ligne fournie par le parent', async () => {
    const { root } = await setup();
    await expect.element(root.getByRole('row').nth(2)).toHaveClass('incomplete');
    await expect.element(root.getByRole('row').nth(1)).not.toHaveClass('incomplete');
  });

  it('chargement, puis liste vide', async () => {
    const loading = await setup(host => host.loading.set(true));
    await expect.element(loading.root.getByText('Patientez…')).toBeVisible();
    await expect.element(loading.root.getByRole('table')).not.toBeInTheDocument();

    TestBed.resetTestingModule();
    const empty = await setup(host => host.rows.set([]));
    await expect.element(empty.root.getByText('Aucun client.')).toBeVisible();
    await expect.element(empty.root.getByText('Pied de liste')).toBeVisible();
  });

  it('lignes cliquables : clic ou Entrée émettent la ligne', async () => {
    const { host, root } = await setup(h => h.clickable.set(true));
    const first = root.getByRole('row').nth(1);
    await expect.element(first).toHaveAttribute('tabindex', '0');
    await first.click();
    first.element().focus();
    await userEvent.keyboard('{Enter}');
    expect(host.clicked).toEqual(['a1', 'a1']);
  });

  it("lignes non cliquables : aucun événement, pas de focus clavier", async () => {
    const { host, root } = await setup();
    const first = root.getByRole('row').nth(1);
    await expect.element(first).not.toHaveAttribute('tabindex');
    await first.click();
    expect(host.clicked).toEqual([]);
  });

  it('lien par ligne : la ligne devient un lien de navigation', async () => {
    const { root } = await setup(host => host.rowLink.set(row => (row.city ? ['/clients', row.id] : null)));
    const first = root.getByRole('row').nth(1);
    await expect.element(first).toHaveClass('clickable');
    await expect.element(root.getByRole('row').nth(2)).not.toHaveClass('clickable');
  });
});
