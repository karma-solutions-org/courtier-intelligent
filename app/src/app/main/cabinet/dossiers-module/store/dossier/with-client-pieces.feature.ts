import { inject, Signal } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import {
  CanonicalPath,
  DossierDocument,
  isAnalyzableDocumentType,
  OCR_CONFIDENCE_THRESHOLD,
  OcrField,
  QuestionnaireSection,
  questionsOf,
} from '@shared';
import {
  catchError,
  concatMap,
  EMPTY,
  exhaustMap,
  finalize,
  from,
  map,
  mergeMap,
  of,
  pipe,
  switchMap,
  take,
  tap,
} from 'rxjs';
import { setNotice } from '../../../../../core/store-features/with-notice';
import { AuthStore } from '../../../../commons/authentication-module/store/auth.store';
import { DOSSIERS_STRUCTURE } from '../../components/dossiers.structure';
import { AnswerPatch } from '../../services/dossiers.service';
import { DocumentsService } from '../../services/documents.service';
import { fieldsOfDossier } from '../../util/documents.utils';
import {
  boundedSectionIndex,
  clientPieceAnswers,
  clientPieceAnswersToConfirm,
  stepSections,
} from '../../util/draft.utils';
import { DossierStoreState } from './dossier.state';

/** Confiance d'une valeur à montrer « à confirmer », juste sous le seuil des valeurs écrites sans demander. */
const ASK_CONFIDENCE = OCR_CONFIDENCE_THRESHOLD - 0.01;

/** Documents relus en même temps. */
const REREAD_CONCURRENCY = 3;

/** Pièces importées à la création du client (carte grise, permis…) : reprises dans le dossier, lues, rangées dans les champs vides. */
export function withClientPieces() {
  return signalStoreFeature(
    {
      state: type<DossierStoreState>(),
      props: type<{ schema: Signal<QuestionnaireSection[]> }>(),
      methods: type<{
        edit: (path: CanonicalPath, value: AnswerPatch[CanonicalPath]) => void;
        saveNow: (options?: { event?: boolean; sectionIndex?: number }) => void;
        selectInsurers: (insurerIds: string[]) => void;
      }>(),
    },
    withMethods((store, documents = inject(DocumentsService), authStore = inject(AuthStore)) => {
      /** Range les valeurs sûres dans les champs vides, et garde les incertaines à confirmer. */
      const fill = (sure: OcrField[], all: OcrField[]) => {
        const toFill = clientPieceAnswers(sure, store.answers(), store.schema());
        for (const field of toFill) store.edit(field.canonicalPath, field.value);
        const sureRead = new Set(sure);
        // Une valeur sûre qui n'a pas le droit d'être écrite seule (document envoyé à la main) se confirme aussi.
        const others = all.map((field) =>
          sureRead.has(field)
            ? field
            : { ...field, confidence: Math.min(field.confidence, ASK_CONFIDENCE) },
        );
        const toConfirm = clientPieceAnswersToConfirm(others, store.answers(), store.schema());
        const kept = store
          .readToConfirm()
          .filter(
            (field) => !toConfirm.some((other) => other.canonicalPath === field.canonicalPath),
          );
        patchState(store, { readToConfirm: [...kept, ...toConfirm] });
        if (!toFill.length) return;
        store.saveNow({
          event: true,
          sectionIndex: boundedSectionIndex(
            store.sectionIndex(),
            stepSections(store.schema()).length,
          ),
        });
        patchState(
          store,
          setNotice(`${toFill.length} ${DOSSIERS_STRUCTURE.draft.clientPiecesApplied}`, 6000),
        );
      };

      return {
        /**
         * Reprend les pièces du client (une seule fois chacune, côté serveur), lit celles qui ne l'ont pas encore été, puis
         * écrit les valeurs sûres (confiance suffisante) dans les champs encore VIDES et seulement pour les questions du
         * dossier : rien de ce que le courtier a saisi n'est écrasé. Une lecture coupée (page rechargée) reprend à
         * l'ouverture suivante. Rien à lire : rien n'est réappliqué (un champ vidé reste vide). Pendant la lecture,
         * `clientPiecesReading` affiche l'écran de lecture par-dessus le formulaire. Les valeurs incertaines ne sont pas
         * écrites : elles attendent dans `readToConfirm`.
         */
        takeClientPieces: rxMethod<string>(
          pipe(
            exhaustMap((dossierId) => {
              const cabinetId = authStore.cabinetId();
              if (!cabinetId) return EMPTY;
              const fields: OcrField[] = [];
              // Écran de lecture affiché tout de suite, sans attendre la reprise des pièces côté serveur.
              patchState(store, { clientPiecesReading: true });
              return documents.takeClientPieces(dossierId).pipe(
                switchMap(() => documents.watchDocuments(cabinetId, dossierId).pipe(take(1))),
                map((list) =>
                  list.filter(
                    (document) =>
                      !!document.sourceAssureDocumentId && isAnalyzableDocumentType(document.type),
                  ),
                ),
                switchMap((list) => {
                  const toRead = list.filter((document) => document.status === 'uploaded');
                  if (!toRead.length) return EMPTY;
                  for (const document of list)
                    if (document.status === 'analyzed') fields.push(...document.ocrFields);
                  return from(toRead).pipe(
                    concatMap((document) =>
                      documents.analyze(dossierId, document.id).pipe(
                        tap(({ status, ocrFields }) => {
                          if (status === 'analyzed') fields.push(...ocrFields);
                        }),
                        catchError(() => of(null)),
                      ),
                    ),
                  );
                }),
                catchError(() => EMPTY),
                finalize(() => {
                  patchState(store, { clientPiecesReading: false });
                  if (store.selectedId() !== dossierId || !fields.length) return;
                  fill(fields, fields);
                }),
              );
            }),
          ),
        ),

        /**
         * Extranets choisis ou changés : les questions qu'ils AJOUTENT au dossier peuvent déjà avoir leur réponse dans un
         * document lu avant. Seules ces nouvelles questions sont concernées (un champ vidé par le courtier reste vide).
         * Une pièce du client remplit comme à l'ouverture ; un document envoyé à la main se confirme toujours.
         */
        chooseInsurers: rxMethod<string[]>(
          pipe(
            switchMap((insurerIds) => {
              const dossierId = store.selectedId();
              const cabinetId = authStore.cabinetId();
              const before = new Set(
                questionsOf(store.schema()).map((question) => question.canonicalPath),
              );
              store.selectInsurers(insurerIds);
              const added = questionsOf(store.schema()).filter(
                (question) => !before.has(question.canonicalPath),
              );
              if (!dossierId || !cabinetId || !added.length) return EMPTY;
              return documents.watchDocuments(cabinetId, dossierId).pipe(
                take(1),
                tap((list) => {
                  if (store.selectedId() !== dossierId) return;
                  const read = (document: DossierDocument) =>
                    document.status === 'analyzed'
                      ? fieldsOfDossier(document.ocrFields, [{ title: '', questions: added }])
                      : [];
                  const all = list.map((document) => ({
                    fromClient: !!document.sourceAssureDocumentId,
                    fields: read(document),
                  }));
                  const sure = all
                    .filter((document) => document.fromClient)
                    .flatMap((document) => document.fields);
                  fill(
                    sure,
                    all.flatMap((document) => document.fields),
                  );
                }),
                catchError(() => EMPTY),
              );
            }),
          ),
        ),

        /** Charge les valeurs déjà lues dans les documents du dossier (ajout d'un assureur). Rien n'est écrit dans le dossier. */
        loadReadableDocuments: rxMethod<void>(
          pipe(
            switchMap(() => {
              const dossierId = store.selectedId();
              const cabinetId = authStore.cabinetId();
              if (!dossierId || !cabinetId) return EMPTY;
              return documents.watchDocuments(cabinetId, dossierId).pipe(
                take(1),
                tap((list) => {
                  if (store.selectedId() !== dossierId) return;
                  const readableDocuments = list
                    .filter((document) => isAnalyzableDocumentType(document.type))
                    .map((document) => ({
                      id: document.id,
                      fields: document.status === 'analyzed' ? document.ocrFields : [],
                    }));
                  patchState(store, { readableDocuments, documentsReread: 'idle' });
                }),
                catchError(() => EMPTY),
              );
            }),
          ),
        ),

        /**
         * Relit les documents chargés, à la demande du courtier : une question découverte depuis (ou une lecture ancienne) n'y
         * a pas encore de réponse. Un document dont la relecture échoue garde ses valeurs.
         */
        rereadDocuments: rxMethod<void>(
          pipe(
            exhaustMap(() => {
              const dossierId = store.selectedId();
              const list = store.readableDocuments();
              if (!dossierId || !list.length) return EMPTY;
              let failed = 0;
              patchState(store, { documentsReread: 'reading' });
              return from(list).pipe(
                mergeMap(
                  ({ id }) =>
                    documents.analyze(dossierId, id).pipe(
                      tap(({ status, ocrFields }) => {
                        if (store.selectedId() !== dossierId) return;
                        if (status !== 'analyzed') failed++;
                        else
                          patchState(store, {
                            readableDocuments: store
                              .readableDocuments()
                              .map((document) => (document.id === id ? { id, fields: ocrFields } : document)),
                          });
                      }),
                      catchError(() => {
                        failed++;
                        return EMPTY;
                      }),
                    ),
                  REREAD_CONCURRENCY,
                ),
                finalize(() => {
                  if (store.selectedId() === dossierId) patchState(store, { documentsReread: failed ? 'failed' : 'idle' });
                }),
              );
            }),
          ),
        ),

        /** Valeurs à confirmer montrées puis traitées (appliquées ou écartées) par le courtier. */
        clearReadToConfirm: () => patchState(store, { readToConfirm: [] }),
      };
    }),
  );
}
