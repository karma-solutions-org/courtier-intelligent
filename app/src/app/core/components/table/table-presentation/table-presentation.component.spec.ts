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
  it('doit afficher les en-têtes, le gabarit de cellule, la valeur brute ou « — » si vide, puis le contenu projeté', async () => {
    // étant donné
    const { root } = await setup();

    // alors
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

  it('doit appliquer la classe de ligne fournie par le parent', async () => {
    // étant donné
    const { root } = await setup();

    // alors
    await expect.element(root.getByRole('row').nth(2)).toHaveClass('incomplete');
    await expect.element(root.getByRole('row').nth(1)).not.toHaveClass('incomplete');
  });

  it('doit afficher le message de chargement, sans tableau, pendant le chargement', async () => {
    // étant donné
    const loading = await setup(host => host.loading.set(true));

    // alors
    await expect.element(loading.root.getByText('Patientez…')).toBeVisible();
    await expect.element(loading.root.getByRole('table')).not.toBeInTheDocument();
  });

  it("doit afficher le message de liste vide et le contenu projeté quand il n'y a aucune ligne", async () => {
    // étant donné
    const empty = await setup(host => host.rows.set([]));

    // alors
    await expect.element(empty.root.getByText('Aucun client.')).toBeVisible();
    await expect.element(empty.root.getByText('Pied de liste')).toBeVisible();
  });

  it('doit rendre les lignes cliquables focalisables et émettre la ligne quand on la clique ou valide avec Entrée', async () => {
    // étant donné
    const { host, root } = await setup(h => h.clickable.set(true));
    const first = root.getByRole('row').nth(1);
    await expect.element(first).toHaveAttribute('tabindex', '0');

    // quand
    await first.click();
    first.element().focus();
    await userEvent.keyboard('{Enter}');

    // alors
    expect(host.clicked).toEqual(['a1', 'a1']);
  });

  it("doit refuser le focus clavier aux lignes non cliquables et n'émettre aucun événement quand on les clique", async () => {
    // étant donné
    const { host, root } = await setup();
    const first = root.getByRole('row').nth(1);
    await expect.element(first).not.toHaveAttribute('tabindex');

    // quand
    await first.click();

    // alors
    expect(host.clicked).toEqual([]);
  });

  it('doit faire de la ligne un lien de navigation quand un lien par ligne est fourni', async () => {
    // étant donné
    const { root } = await setup(host => host.rowLink.set(row => (row.city ? ['/clients', row.id] : null)));
    const first = root.getByRole('row').nth(1);

    // alors
    await expect.element(first).toHaveClass('clickable');
    await expect.element(root.getByRole('row').nth(2)).not.toHaveClass('clickable');
  });
});
