import { ChangeDetectionStrategy, Component, computed, effect, inject, OnInit, Signal, signal, untracked, viewChild } from '@angular/core';
import { MatRadioModule } from '@angular/material/radio';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { CabinetRouteContainerModel } from '../../../../../../core/routing/cabinet-routes/cabinet-route-container.model';
import { HasUnsavedChanges } from '../../../../../../core/routing/guards/unsaved-changes.guard';
import { ReadPiece } from '../../../models/assure-document-import.model';
import { AssureFormModel } from '../../../models/assure-form.model';
import { AssuresStore } from '../../../store/assures.store';
import { NewDevisStore } from '../../../store/new-devis.store';
import { DuplicateCandidate } from '../../../util/assures.utils';
import { AssureDocumentImportContainerComponent } from '../../assure-document-import/assure-document-import-container/assure-document-import-container.component';
import { AssureFormPresentationComponent } from '../../assure-form/assure-form-presentation/assure-form-presentation.component';
import { ASSURES_STRUCTURE } from '../../assures.structure';

/** Ce que la page attend de l'import des pièces (voir AssureDocumentImportContainerComponent). */
interface PiecesImporter {
  busy: Signal<boolean>;
  recognizing: Signal<boolean>;
  pending: Signal<boolean>;
  failed: Signal<boolean>;
  importPending(): void;
}

/**
 * « Nouveau devis » : produit, pièces (permis, carte grise, relevé d'information) qui pré-remplissent le client, puis
 * création du client avec ses pièces et de son dossier. Le brouillon du dossier s'ouvre : après le choix des extranets,
 * l'IA lit les pièces et remplit le questionnaire, le courtier complète ce qui manque.
 */
@Component({
  selector: 'app-new-assure-container',
  imports: [AssureFormPresentationComponent, AssureDocumentImportContainerComponent, MatRadioModule],
  providers: [NewDevisStore],
  templateUrl: './new-assure-container.component.html',
  styleUrl: './new-assure-container.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewAssureContainerComponent implements OnInit, HasUnsavedChanges {
  private readonly _form = viewChild(AssureFormPresentationComponent);

  /** Garde de sortie : formulaire commencé mais pas enregistré. */
  hasUnsavedChanges(): boolean {
    return !this.store.createdId() && !!this._form()?.hasUnsavedChanges();
  }

  protected readonly store = inject(AssuresStore);
  protected readonly devis = inject(NewDevisStore);
  private readonly _router = inject(Router);
  protected readonly structure = ASSURES_STRUCTURE.form;
  protected readonly devisText = ASSURES_STRUCTURE.devis;
  protected readonly duplicates = this.store.duplicates;
  private readonly _snackBar = inject(MatSnackBar);

  /** « Créer » cliqué sans produit : le choix du produit est signalé. */
  protected readonly productMissing = signal(false);

  /** Import des pièces déposées (le composant réel ou, en test, son remplaçant). */
  private readonly _importer = viewChild<PiecesImporter>('importer');
  /** Formulaire validé, en attente de l'import des pièces déposées mais pas encore importées. */
  protected readonly awaitingPieces = signal<AssureFormModel | null>(null);
  /** Pièces qui empêchent la création (envoi ou lecture en échec). */
  protected readonly piecesProblem = signal<string | null>(null);
  private _importStarted = false;

  /** Pièces lues (recto, verso…) : elles pré-remplissent le formulaire et seront rangées avec le client. */
  protected readonly pieces = signal<ReadPiece[]>([]);
  protected readonly prefill = computed<Partial<AssureFormModel> | null>(() => {
    const pieces = this.pieces();
    if (!pieces.length) return null;
    // Une valeur lue sur une pièce n'est pas écrasée par une suivante : celle-ci ne complète que les champs manquants.
    const merged: Record<string, unknown> = {};
    for (const piece of pieces) {
      for (const [key, value] of Object.entries(piece.values)) {
        if (merged[key] === undefined && value !== undefined && value !== null && value !== '') merged[key] = value;
      }
    }
    // Un Kbis, c'est une société : le client devient professionnel.
    return { ...(merged as Partial<AssureFormModel>), ...(pieces.some(piece => piece.type === 'kbis') ? { type: 'pro' as const } : {}) };
  });

  constructor() {
    // « Créer le devis » avec des pièces déposées mais pas importées : on attend leur reconnaissance, on les importe
    // (lecture, pré-remplissage, rangement prévu avec le client), puis on crée. Sans ça, elles seraient perdues.
    effect(() => {
      const form = this.awaitingPieces();
      const importer = this._importer();
      if (!form || !importer || importer.recognizing() || importer.busy()) return;
      untracked(() => {
        const stop = (problem: string) => {
          this._importStarted = false;
          this.awaitingPieces.set(null);
          this.piecesProblem.set(problem);
        };
        if (importer.failed()) return stop(this.devisText.piecesFailed);
        if (importer.pending()) {
          // Import terminé mais des pièces restent : leur lecture a échoué, le courtier décide.
          if (this._importStarted) return stop(this.devisText.piecesNotRead);
          this._importStarted = true;
          importer.importPending();
          return;
        }
        this._importStarted = false;
        this.awaitingPieces.set(null);
        this.store.create(form);
      });
    });
    effect(() => {
      const createdId = this.store.createdId();
      if (!createdId) return;
      // Lu sans dépendance : remettre les pièces à zéro ne doit pas relancer l'effet (double création du dossier).
      const pieces = untracked(() => this.pieces());
      untracked(() => {
        if (!pieces.length) {
          this.devis.start(createdId);
          return;
        }
        this.pieces.set([]);
        // Chaque pièce est rangée avec le client avant l'ouverture du dossier, qui les lira ; un échec n'empêche pas les autres.
        this.store.attachPieces({ assureId: createdId, pieces });
      });
    });
    // Pièces rangées : message si l'une a échoué, puis création du dossier du devis.
    effect(() => {
      const result = this.store.piecesAttachResult();
      const createdId = untracked(() => this.store.createdId());
      if (!result || !createdId) return;
      if (result === 'partial') this._snackBar.open(ASSURES_STRUCTURE.piece.attachFailed, undefined, { duration: 5000 });
      untracked(() => this.devis.start(createdId));
    });
    // Dossier créé : son brouillon s'ouvre (choix des extranets, puis questionnaire rempli depuis les pièces).
    effect(() => {
      const dossierId = this.devis.dossierId();
      if (dossierId) untracked(() => this._router.navigate([CabinetRouteContainerModel.DOSSIERS_ROUTE.url, dossierId, 'brouillon']));
    });
    // Le client existe mais son dossier n'a pas pu être créé : prévenu, on ouvre sa fiche (« Nouveau dossier » y reste possible).
    effect(() => {
      const error = this.devis.error();
      const createdId = untracked(() => this.store.createdId());
      if (!error || !createdId) return;
      untracked(() => {
        this._snackBar.open(`${this.devisText.dossierFailed} ${error}`, undefined, { duration: 6000 });
        this._router.navigate([CabinetRouteContainerModel.CLIENTS_ROUTE.url, createdId]);
      });
    });
  }

  ngOnInit(): void {
    this.store.resetStatus();
  }

  protected chooseProduct(productId: string): void {
    this.productMissing.set(false);
    this.devis.chooseProduct(productId);
  }

  /** Un devis porte sur un produit : sans produit, rien n'est créé. */
  protected create(form: AssureFormModel): void {
    if (!this.devis.productId()) {
      this.productMissing.set(true);
      return;
    }
    this.piecesProblem.set(null);
    const importer = this._importer();
    if (importer && (importer.recognizing() || importer.busy() || importer.pending() || importer.failed())) {
      this.awaitingPieces.set(form);
      return;
    }
    this.store.create(form);
  }

  protected checkDuplicates(candidate: DuplicateCandidate): void {
    this.store.checkDuplicates({ candidate });
  }

  protected back(): void {
    this._router.navigateByUrl(CabinetRouteContainerModel.CLIENTS_ROUTE.url);
  }
}
