import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp,
  setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';

const A = 'cabA';
const B = 'cabB';
const APP_TIME = 1700000000; // auth_time du jeton de l'app (members/{uid}.session.authTime)
const EXT_TIME = 1700000500; // auth_time du jeton de l'extension (session.extensionAuthTime)
const D = 'dos1';

/** uid -> claims (ci_cabinet_id / ci_role, posés par les Cloud Functions) */
const USERS = {
  adminA: { cabinet: A, role: 'admin' },
  brokerA: { cabinet: A, role: 'courtier' },
  broker2A: { cabinet: A, role: 'courtier' },
  adminB: { cabinet: B, role: 'admin' },
};

let env;

function token(uid, authTime) {
  const u = USERS[uid];
  return { ci_cabinet_id: u.cabinet, ci_role: u.role, auth_time: authTime };
}
const app = uid => env.authenticatedContext(uid, token(uid, APP_TIME)).firestore();
const ext = uid => env.authenticatedContext(uid, token(uid, EXT_TIME)).firestore();
const anon = () => env.unauthenticatedContext().firestore();

/** Reflète toAssureData (assure-form.model.ts). */
function assureData(overrides = {}) {
  return {
    type: 'particulier',
    civilite: 'M.',
    firstName: 'Jean',
    lastName: 'Dupont',
    companyName: null,
    siret: null,
    birthDate: '1980-01-01',
    email: 'jean@example.fr',
    phone: null,
    address: { street: '1 rue X', postalCode: '75001', city: 'Paris', country: 'FR' },
    ...overrides,
  };
}

/** Reflète l'offre écrite par writeCapturedOffer (extension/src/background/jobs-service.ts). */
function capturedOffer(overrides = {}) {
  return {
    quoteNumber: 'Q-123',
    premiumAnnual: 540,
    premiumMonthly: 45,
    deductibles: { general: 150 },
    guarantees: [{ code: null, label: 'RC', included: true, limit: 1000000, deductible: null }],
    exclusions: ['Guerre'],
    source: 'auto',
    capturedAt: serverTimestamp(),
    ...overrides,
  };
}

/** Reflète updateJob (jobs-service.ts). */
function jobUpdate(status, extra = {}) {
  return { status, currentStep: 1, totalSteps: 4, missingFields: [], error: null, updatedAt: serverTimestamp(), ...extra };
}

async function seed() {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const c of [A, B]) {
      await setDoc(doc(db, `ci_cabinets/${c}`), { name: `Cabinet ${c}`, active: true, ownerUid: 'x', planId: 'pro' });
      await setDoc(doc(db, `ci_cabinets/${c}/ci_dossiers/${D}`), { reference: 'D-1', status: 'en_cours', assureId: 'as1' });
      await setDoc(doc(db, `ci_cabinets/${c}/ci_assures/as1`), { ...assureData(), createdBy: 'seed' });
      await setDoc(doc(db, `ci_cabinets/${c}/ci_dossiers/${D}/ci_offers/manual`), { ...capturedOffer({ capturedAt: null }), source: 'manual', enteredBy: 'adminA' });
      await setDoc(doc(db, `ci_cabinets/${c}/ci_dossiers/${D}/ci_documents/doc1`), {
        type: 'devis', storagePath: `cabinets/${c}/dossiers/${D}/devis.pdf`, fileName: 'devis.pdf', ocrFields: [],
        status: 'ready', uploadedBy: 'brokerA',
      });
    }
    for (const [uid, u] of Object.entries(USERS)) {
      await setDoc(doc(db, `ci_cabinets/${u.cabinet}/ci_members/${uid}`), {
        email: `${uid}@x.fr`, displayName: uid, role: u.role, status: 'active',
        session: { authTime: APP_TIME, extensionAuthTime: EXT_TIME, deviceId: 'dev1', lastSeen: null },
      });
    }
    const job = { ownerUid: 'brokerA', quoteData: {}, missingFields: [], currentStep: null, totalSteps: null, error: null, attempts: 1 };
    for (const [id, status] of [['axa', 'requested'], ['allianz', 'captured'], ['maaf', 'failed'], ['manual', 'requested']]) {
      await setDoc(doc(db, `ci_cabinets/${A}/ci_dossiers/${D}/ci_quoteJobs/${id}`), { ...job, status });
    }
    await setDoc(doc(db, `ci_cabinets/${A}/ci_dossiers/${D}/ci_quoteJobs/other`), { ...job, status: 'requested', ownerUid: 'broker2A' });
    await setDoc(doc(db, `ci_cabinets/${B}/ci_dossiers/${D}/ci_quoteJobs/axa`), { ...job, status: 'requested', ownerUid: 'adminB' });
  });
}

async function setJobStatus(id, status) {
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), `ci_cabinets/${A}/ci_dossiers/${D}/ci_quoteJobs/${id}`), { status }));
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-ci-rules',
    firestore: { rules: readFileSync(new URL('../generated/firestore.rules', import.meta.url), 'utf8') },
  });
});
afterAll(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

describe('accès sans connexion', () => {
  it('doit ne rien laisser lire ni écrire', async () => {
    // étant donné
    const db = anon();

    // alors
    await assertFails(getDoc(doc(db, `ci_cabinets/${A}`)));
    await assertFails(getDoc(doc(db, `ci_cabinets/${A}/ci_dossiers/${D}`)));
    await assertFails(getDoc(doc(db, `ci_cabinets/${A}/ci_assures/as1`)));
    await assertFails(getDocs(collection(db, `ci_cabinets/${A}/ci_assures`)));
    await assertFails(addDoc(collection(db, `ci_cabinets/${A}/ci_assures`), { ...assureData(), createdBy: null }));
    await assertFails(getDoc(doc(db, 'ci_products/p1')));
    await assertFails(getDoc(doc(db, 'unrelated/x')));
  });
});

describe('session et appareil', () => {
  it('doit laisser un membre lire son cabinet avec le jeton de l’app', async () => {
    // quand
    const lecture = getDoc(doc(app('brokerA'), `ci_cabinets/${A}/ci_dossiers/${D}`));

    // alors
    await assertSucceeds(lecture);
  });

  it('doit refuser un jeton périmé (autre auth_time), mais laisser lire sa propre fiche de membre', async () => {
    // étant donné
    const db = env.authenticatedContext('brokerA', token('brokerA', 1600000000)).firestore();

    // alors
    await assertFails(getDoc(doc(db, `ci_cabinets/${A}/ci_dossiers/${D}`)));
    await assertSucceeds(getDoc(doc(db, `ci_cabinets/${A}/ci_members/brokerA`)));
  });

  it('doit ne pas donner au jeton de l’extension les droits de l’app', async () => {
    // alors
    await assertFails(getDoc(doc(ext('brokerA'), `ci_cabinets/${A}/ci_dossiers/${D}`)));
    await assertSucceeds(getDoc(doc(ext('brokerA'), `ci_cabinets/${A}/ci_members/brokerA`)));
  });

  it('doit refuser l’accès quand le cabinet est désactivé', async () => {
    // étant donné
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), `ci_cabinets/${A}`), { active: false }));

    // quand
    const lecture = getDoc(doc(app('brokerA'), `ci_cabinets/${A}/ci_dossiers/${D}`));

    // alors
    await assertFails(lecture);
  });

  it('doit refuser le courtier et laisser passer l’admin quand le délai de grâce de la limite de sièges est écoulé', async () => {
    // étant donné
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), `ci_cabinets/${A}`), { graceEndsAt: new Date(0) }));

    // alors
    await assertFails(getDoc(doc(app('brokerA'), `ci_cabinets/${A}/ci_dossiers/${D}`)));
    await assertSucceeds(getDoc(doc(app('adminA'), `ci_cabinets/${A}/ci_dossiers/${D}`)));
  });
});

describe('isolement des cabinets', () => {
  const paths = [`ci_cabinets/${B}`, `ci_cabinets/${B}/ci_dossiers/${D}`, `ci_cabinets/${B}/ci_assures/as1`,
    `ci_cabinets/${B}/ci_dossiers/${D}/ci_documents/doc1`, `ci_cabinets/${B}/ci_dossiers/${D}/ci_offers/manual`,
    `ci_cabinets/${B}/ci_dossiers/${D}/ci_quoteJobs/axa`, `ci_cabinets/${B}/ci_members/adminB`];

  it('doit ne pas laisser un membre de A lire les documents de B', async () => {
    // alors
    for (const p of paths) await assertFails(getDoc(doc(app('adminA'), p)));
    await assertFails(getDocs(collection(app('adminA'), `ci_cabinets/${B}/ci_assures`)));
    await assertFails(getDocs(collection(app('adminA'), `ci_cabinets/${B}/ci_dossiers`)));
  });

  it('doit ne pas laisser un membre de A écrire dans les documents de B', async () => {
    // étant donné
    const db = app('adminA');

    // alors
    await assertFails(addDoc(collection(db, `ci_cabinets/${B}/ci_assures`), { ...assureData(), createdBy: 'adminA', createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, `ci_cabinets/${B}/ci_assures/as1`), { firstName: 'X' }));
    await assertFails(deleteDoc(doc(db, `ci_cabinets/${B}/ci_assures/as1`)));
    await assertFails(deleteDoc(doc(db, `ci_cabinets/${B}/ci_dossiers/${D}/ci_documents/doc1`)));
    await assertFails(setDoc(doc(db, `ci_cabinets/${B}/ci_dossiers/${D}/ci_documents/new`), {
      type: 'devis', storagePath: `cabinets/${B}/x.pdf`, uploadedBy: 'adminA', ocrFields: [], status: 'ready' }));
    await assertFails(setDoc(doc(db, `ci_cabinets/${B}/ci_dossiers/${D}/ci_offers/axa`), capturedOffer()));
    await assertFails(addDoc(collection(db, `ci_cabinets/${B}/ci_dossiers/${D}/ci_events`), { type: 'note', by: 'adminA', at: serverTimestamp(), data: { text: 'x' } }));
  });

  it('doit ne pas laisser l’extension d’un membre de A lire ni écrire les jobs et offres de B', async () => {
    // alors
    await assertFails(getDoc(doc(ext('adminA'), `ci_cabinets/${B}/ci_dossiers/${D}/ci_quoteJobs/axa`)));
    await assertFails(updateDoc(doc(ext('adminA'), `ci_cabinets/${B}/ci_dossiers/${D}/ci_quoteJobs/axa`), jobUpdate('analyzing')));
    await assertFails(setDoc(doc(ext('adminA'), `ci_cabinets/${B}/ci_dossiers/${D}/ci_offers/axa`), capturedOffer()));
  });
});

describe('ci_members', () => {
  const me = () => doc(app('brokerA'), `ci_cabinets/${A}/ci_members/brokerA`);

  it('doit laisser un membre mettre à jour son session.lastSeen (session.service)', async () => {
    // quand
    const miseAJour = updateDoc(me(), { 'session.lastSeen': serverTimestamp() });

    // alors
    await assertSucceeds(miseAJour);
  });

  it('doit ne pas laisser un membre changer son rôle, son statut ni son session.authTime', async () => {
    // alors
    await assertFails(updateDoc(me(), { role: 'admin' }));
    await assertFails(updateDoc(me(), { status: 'disabled' }));
    await assertFails(updateDoc(me(), { 'session.authTime': 1 }));
    await assertFails(updateDoc(me(), { 'session.lastSeen': new Date(0) }));
    await assertFails(updateDoc(me(), { 'session.lastSeen': serverTimestamp(), role: 'admin' }));
  });

  it('doit ne pas laisser modifier un autre membre, ni créer ou supprimer des membres', async () => {
    // alors
    await assertFails(updateDoc(doc(app('brokerA'), `ci_cabinets/${A}/ci_members/broker2A`), { 'session.lastSeen': serverTimestamp() }));
    await assertFails(setDoc(doc(app('adminA'), `ci_cabinets/${A}/ci_members/newbie`), { role: 'admin', status: 'active' }));
    await assertFails(deleteDoc(doc(app('adminA'), `ci_cabinets/${A}/ci_members/brokerA`)));
  });

  it('doit ne pas laisser changer de cabinet ni les champs serveur du cabinet, et ne laisser l’admin modifier que le nom et les listes activées', async () => {
    // alors
    await assertFails(setDoc(doc(app('brokerA'), `ci_cabinets/${B}/ci_members/brokerA`), { role: 'admin', status: 'active' }));
    await assertFails(updateDoc(doc(app('adminA'), `ci_cabinets/${A}`), { ownerUid: 'adminA' }));
    await assertFails(updateDoc(doc(app('adminA'), `ci_cabinets/${A}`), { planId: 'max' }));
    await assertFails(updateDoc(doc(app('brokerA'), `ci_cabinets/${A}`), { name: 'Nouveau nom' }));
    await assertSucceeds(updateDoc(doc(app('adminA'), `ci_cabinets/${A}`), { name: 'Nouveau nom' }));
    await assertSucceeds(updateDoc(doc(app('adminA'), `ci_cabinets/${A}`), { enabledInsurers: ['axa', 'oyat'], enabledProducts: ['auto'] }));
    await assertFails(updateDoc(doc(app('adminA'), `ci_cabinets/${A}`), { enabledInsurers: 'axa' }));
    await assertFails(updateDoc(doc(app('adminA'), `ci_cabinets/${A}`), { enabledInsurers: Array.from({ length: 101 }, (_, i) => `a${i}`) }));
    await assertFails(updateDoc(doc(app('adminA'), `ci_cabinets/${A}`), { enabledProducts: { auto: true } }));
  });
});

describe('ci_dossiers', () => {
  const d = () => doc(app('adminA'), `ci_cabinets/${A}/ci_dossiers/${D}`);

  it('doit refuser toute modification par le client (outcome, proposal et decision compris)', async () => {
    // alors
    for (const patch of [{ status: 'gagne' }, { outcome: 'won' }, { proposal: { insurerId: 'axa' } },
      { decision: { by: 'adminA' } }, { reference: 'D-2' }]) {
      await assertFails(updateDoc(d(), patch));
    }
  });

  it('doit refuser la création et la suppression', async () => {
    // alors
    await assertFails(setDoc(doc(app('adminA'), `ci_cabinets/${A}/ci_dossiers/new`), { reference: 'X' }));
    await assertFails(deleteDoc(d()));
  });
});

describe('ci_assures', () => {
  const col = () => collection(app('brokerA'), `ci_cabinets/${A}/ci_assures`);
  const as1 = () => doc(app('brokerA'), `ci_cabinets/${A}/ci_assures/as1`);
  const created = (o = {}, extra = {}) => ({ ...assureData(o), createdBy: 'brokerA', createdAt: serverTimestamp(), ...extra });

  // Création par la function assures-creer seulement (contrôle de doublon en transaction).
  it('doit refuser la création, même avec un contenu légitime', async () => {
    // alors
    await assertFails(addDoc(col(), created()));
    await assertFails(addDoc(collection(app('adminA'), `ci_cabinets/${A}/ci_assures`), created({}, { createdBy: 'adminA' })));
  });

  it('doit refuser la création avec le createdBy de quelqu’un d’autre', async () => {
    // quand
    const creation = addDoc(col(), created({}, { createdBy: 'broker2A' }));

    // alors
    await assertFails(creation);
  });

  it('doit refuser la création avec des clés inconnues ou des noms trop longs', async () => {
    // alors
    await assertFails(addDoc(col(), created({}, { isAdmin: true })));
    await assertFails(addDoc(col(), created({ lastName: 'x'.repeat(201) })));
    await assertFails(addDoc(col(), created({ firstName: 'x'.repeat(201) })));
  });

  it('doit accepter une modification légitime qui garde l’e-mail et le SIRET', async () => {
    // quand
    const miseAJour = updateDoc(as1(), { ...assureData({ firstName: 'Paul' }), updatedAt: serverTimestamp() });

    // alors
    await assertSucceeds(miseAJour);
  });

  it('doit refuser un changement d’e-mail (function assures-modifier seulement)', async () => {
    // quand
    const miseAJour = updateDoc(as1(), { ...assureData({ email: 'autre@example.fr' }), updatedAt: serverTimestamp() });

    // alors
    await assertFails(miseAJour);
  });

  it('doit refuser un changement de createdBy, des clés inconnues, des noms trop longs ou une adresse trop grosse', async () => {
    // étant donné
    const address = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, 'v']));

    // alors
    await assertFails(updateDoc(as1(), { ...assureData(), createdBy: 'brokerA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(as1(), { ...assureData(), updatedAt: serverTimestamp(), foo: 1 }));
    await assertFails(updateDoc(as1(), { ...assureData({ firstName: 'x'.repeat(201) }), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(as1(), { ...assureData({ lastName: 'x'.repeat(201) }), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(as1(), { ...assureData({ address }), updatedAt: serverTimestamp() }));
  });

  // Rattaché à ses dossiers : corbeille et suppression passent par les functions.
  it('doit refuser la suppression, admin compris', async () => {
    // alors
    await assertFails(deleteDoc(as1()));
    await assertFails(deleteDoc(doc(app('adminA'), `ci_cabinets/${A}/ci_assures/as1`)));
  });
});

describe('ci_quoteJobs (extension)', () => {
  const job = (id = 'axa', uid = 'brokerA') => doc(ext(uid), `ci_cabinets/${A}/ci_dossiers/${D}/ci_quoteJobs/${id}`);

  it('doit laisser le propriétaire lire son job et la requête collection-group du side panel', async () => {
    // alors
    await assertSucceeds(getDoc(job()));
    await assertSucceeds(getDocs(query(collectionGroup(ext('brokerA'), 'ci_quoteJobs'), where('ownerUid', '==', 'brokerA'))));
    await assertFails(getDoc(job('other')));
  });

  it('doit accepter la chaîne requested -> analyzing -> filling -> awaiting_submit -> captured', async () => {
    // alors
    for (const s of ['analyzing', 'filling', 'awaiting_submit', 'captured']) {
      await assertSucceeds(updateDoc(job(), jobUpdate(s)));
    }
  });

  it('doit accepter needs_info avec ses missingFields, puis failed avec son erreur', async () => {
    // alors
    await assertSucceeds(updateDoc(job(), jobUpdate('needs_info', { missingFields: [{ key: 'birthDate', label: 'Date' }] })));
    await assertSucceeds(updateDoc(job(), jobUpdate('failed', { error: 'boom' })));
  });

  it('doit refuser de quitter un statut terminal : captured -> filling et failed -> captured', async () => {
    // alors
    await assertFails(updateDoc(job('allianz'), jobUpdate('filling')));
    await assertFails(updateDoc(job('maaf'), jobUpdate('captured')));
  });

  it('doit refuser un autre que le propriétaire, et le jeton de l’app', async () => {
    // alors
    await assertFails(updateDoc(job('axa', 'broker2A'), jobUpdate('analyzing')));
    await assertFails(updateDoc(doc(app('brokerA'), `ci_cabinets/${A}/ci_dossiers/${D}/ci_quoteJobs/axa`), jobUpdate('analyzing')));
  });

  it('doit refuser des missingFields ou une erreur trop gros, des clés interdites et le retour à requested', async () => {
    // alors
    await assertFails(updateDoc(job(), jobUpdate('needs_info', { missingFields: Array.from({ length: 201 }, (_, i) => ({ key: `f${i}` })) })));
    await assertFails(updateDoc(job(), jobUpdate('failed', { error: 'x'.repeat(2001) })));
    await assertFails(updateDoc(job(), jobUpdate('analyzing', { ownerUid: 'broker2A' })));
    await assertFails(updateDoc(job(), jobUpdate('analyzing', { quoteData: { a: 1 } })));
    await assertFails(updateDoc(job(), jobUpdate('requested')));
  });
});

describe('ci_offers (lot writeCapturedOffer de l’extension)', () => {
  function capture(id, offer = capturedOffer(), uid = 'brokerA') {
    const db = ext(uid);
    const base = `ci_cabinets/${A}/ci_dossiers/${D}`;
    const batch = writeBatch(db);
    batch.set(doc(db, `${base}/ci_offers/${id}`), offer);
    batch.update(doc(db, `${base}/ci_quoteJobs/${id}`), { status: 'captured', missingFields: [], error: null, updatedAt: serverTimestamp() });
    return batch.commit();
  }
  // L'extension n'écrit d'offre que pendant la tarification (ciExtDossierPricing).
  const setDossier = data =>
    env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), `ci_cabinets/${A}/ci_dossiers/${D}`), data));

  describe('étant donné un dossier en tarification', () => {
    beforeEach(() => setDossier({ status: 'tarification' }));

    it('doit refuser la capture quand le dossier n’est plus en tarification', async () => {
      // étant donné
      await setDossier({ status: 'en_cours' });

      // quand
      const ecriture = capture('axa');

      // alors
      await assertFails(ecriture);
    });

    it('doit refuser la capture quand le dossier est dans la corbeille', async () => {
      // étant donné
      await setDossier({ status: 'comparaison', deletedAt: new Date() });

      // quand
      const ecriture = capture('axa');

      // alors
      await assertFails(ecriture);
    });

    it('doit laisser le propriétaire écrire l’offre auto et passer le job à captured dans un même lot', async () => {
      // quand
      const ecriture = capture('axa');

      // alors
      await assertSucceeds(ecriture);
    });

    it('doit accepter une nouvelle capture par-dessus une offre auto tant que le job peut tourner', async () => {
      // étant donné
      await assertSucceeds(capture('axa'));
      await setJobStatus('axa', 'awaiting_submit');

      // quand
      const ecriture = capture('axa', capturedOffer({ premiumAnnual: 600 }));

      // alors
      await assertSucceeds(ecriture);
    });

    it('doit accepter une prime mensuelle seule et un numéro de devis nul', async () => {
      // quand
      const ecriture = capture('axa', capturedOffer({ premiumAnnual: null, quoteNumber: null }));

      // alors
      await assertSucceeds(ecriture);
    });

    it('doit refuser la capture par-dessus une offre manuelle', async () => {
      // quand
      const ecriture = capture('manual');

      // alors
      await assertFails(ecriture);
    });

    it('doit refuser la capture quand le job est déjà captured ou failed', async () => {
      // alors
      await assertFails(capture('allianz'));
      await assertFails(capture('maaf'));
    });

    it('doit refuser un autre que le propriétaire, le jeton de l’app et les offres invalides', async () => {
      // alors
      await assertFails(capture('other'));
      await assertFails(setDoc(doc(app('brokerA'), `ci_cabinets/${A}/ci_dossiers/${D}/ci_offers/axa`), capturedOffer()));
      await assertFails(capture('axa', capturedOffer({ source: 'manual' })));
      await assertFails(capture('axa', capturedOffer({ score: 99 })));
      await assertFails(capture('axa', capturedOffer({ premiumAnnual: null, premiumMonthly: null })));
      await assertFails(capture('axa', capturedOffer({ premiumAnnual: -1 })));
      await assertFails(capture('axa', capturedOffer({ quoteNumber: 'x'.repeat(61) })));
      await assertFails(capture('axa', capturedOffer({ capturedAt: new Date(0) })));
      await assertFails(capture('axa', capturedOffer({ guarantees: Array.from({ length: 61 }, () => ({ label: 'g' })) })));
    });

    it('doit ne accepter l’offre auto qu’écrite « à vérifier » (pending)', async () => {
      // alors
      await assertSucceeds(capture('axa', capturedOffer({ review: 'pending' })));
      await setJobStatus('axa', 'awaiting_submit');
      await assertFails(capture('axa', capturedOffer({ review: 'validated' })));
    });
  });
});

describe('ci_offers (l’app valide une offre auto)', () => {
  const offerPath = id => `ci_cabinets/${A}/ci_dossiers/${D}/ci_offers/${id}`;
  const validation = (uid = 'brokerA') => ({ review: 'validated', reviewedBy: uid, reviewedAt: serverTimestamp() });
  async function seedOffer(id, data) {
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), offerPath(id)), data));
  }

  describe('étant donné une offre auto à vérifier', () => {
    beforeEach(() => seedOffer('axa', { ...capturedOffer({ capturedAt: null }), review: 'pending' }));

    it('doit laisser un membre la valider', async () => {
      // quand
      const validationOffre = updateDoc(doc(app('brokerA'), offerPath('axa')), validation());

      // alors
      await assertSucceeds(validationOffre);
    });

    it('doit refuser d’autres champs, un autre vérificateur ou un mauvais état', async () => {
      // alors
      await assertFails(updateDoc(doc(app('brokerA'), offerPath('axa')), { ...validation(), premiumAnnual: 1 }));
      await assertFails(updateDoc(doc(app('brokerA'), offerPath('axa')), validation('adminA')));
      await assertFails(updateDoc(doc(app('brokerA'), offerPath('axa')), { review: 'pending', reviewedBy: 'brokerA', reviewedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(app('adminB'), offerPath('axa')), validation('adminB')));
    });
  });

  it('doit refuser la validation d’une offre manuelle ou déjà confirmée', async () => {
    // étant donné
    await seedOffer('allianz', capturedOffer({ capturedAt: null }));

    // alors
    await assertFails(updateDoc(doc(app('brokerA'), offerPath('allianz')), validation()));
    await assertFails(updateDoc(doc(app('brokerA'), offerPath('manual')), validation()));
  });
});

describe('ci_documents', () => {
  const docRef = (uid, id = 'doc1') => doc(app(uid), `ci_cabinets/${A}/ci_dossiers/${D}/ci_documents/${id}`);

  it('doit laisser supprimer celui qui a déposé le document', async () => {
    // quand
    const suppression = deleteDoc(docRef('brokerA'));

    // alors
    await assertSucceeds(suppression);
  });

  it('doit laisser supprimer un admin', async () => {
    // quand
    const suppression = deleteDoc(docRef('adminA'));

    // alors
    await assertSucceeds(suppression);
  });

  it('doit refuser la suppression par un autre membre', async () => {
    // quand
    const suppression = deleteDoc(docRef('broker2A'));

    // alors
    await assertFails(suppression);
  });

  it('doit réserver la création et la modification aux functions', async () => {
    // étant donné
    const base = { type: 'devis', fileName: 'a.pdf', ocrFields: [], status: 'pending', uploadedBy: 'brokerA' };

    // alors
    await assertFails(setDoc(docRef('brokerA', 'n1'), { ...base, storagePath: `cabinets/${A}/dossiers/${D}/a.pdf` }));
    await assertFails(updateDoc(docRef('brokerA'), { fileName: 'renamed.pdf' }));
    await assertFails(updateDoc(docRef('brokerA'), { status: 'analysed' }));
  });

  it('doit laisser les membres lire les documents de l’assuré, écrits par les functions seulement', async () => {
    // étant donné
    const ref = uid => doc(app(uid), `ci_cabinets/${A}/ci_assures/a1/ci_documents/p1`);

    // alors
    await assertSucceeds(getDoc(ref('brokerA')));
    await assertFails(getDoc(doc(app('adminB'), `ci_cabinets/${A}/ci_assures/a1/ci_documents/p1`)));
    await assertFails(setDoc(ref('brokerA'), { type: 'cni' }));
  });
});

describe('ci_events (notes)', () => {
  const col = uid => collection(app(uid), `ci_cabinets/${A}/ci_dossiers/${D}/ci_events`);

  it('doit accepter une note écrite par soi-même à l’heure du serveur', async () => {
    // alors
    await assertSucceeds(addDoc(col('brokerA'), { type: 'note', by: 'brokerA', at: serverTimestamp(), data: { text: 'Appel client' } }));
    await assertSucceeds(addDoc(col('brokerA'), { type: 'note', by: 'brokerA', at: serverTimestamp() }));
  });

  it('doit faire respecter les contraintes d’une note', async () => {
    // alors
    await assertFails(addDoc(col('brokerA'), { type: 'status_changed', by: 'brokerA', at: serverTimestamp() }));
    await assertFails(addDoc(col('brokerA'), { type: 'note', by: 'broker2A', at: serverTimestamp() }));
    await assertFails(addDoc(col('brokerA'), { type: 'note', by: 'brokerA', at: new Date(0) }));
    await assertFails(addDoc(col('brokerA'), { type: 'note', by: 'brokerA', at: serverTimestamp(), extra: 1 }));
    await assertFails(addDoc(col('brokerA'), { type: 'note', by: 'brokerA', at: serverTimestamp(), data: 'text' }));
    await assertFails(addDoc(col('brokerA'), { type: 'note', by: 'brokerA', at: serverTimestamp(), data: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 } }));
  });

  it('doit rendre les événements immuables', async () => {
    // étant donné
    await env.withSecurityRulesDisabled(ctx =>
      setDoc(doc(ctx.firestore(), `ci_cabinets/${A}/ci_dossiers/${D}/ci_events/e1`), { type: 'note', by: 'brokerA', at: new Date() }));
    const e1 = doc(app('brokerA'), `ci_cabinets/${A}/ci_dossiers/${D}/ci_events/e1`);

    // alors
    await assertFails(updateDoc(e1, { data: { text: 'edit' } }));
    await assertFails(deleteDoc(e1));
  });
});

describe('ressources globales', () => {
  it('doit n’accepter de l’extension que des signalements aux codes fermés, avec l’origine seule', async () => {
    // étant donné
    const db = ext('brokerA');
    const report = { insurerId: 'axa', origin: 'https://extranet.axa.fr', step: 'extract', issue: 'premium_not_found', at: serverTimestamp() };

    // alors
    await assertSucceeds(addDoc(collection(db, 'ci_extensionReports'), report));
    await assertFails(addDoc(collection(db, 'ci_extensionReports'), { ...report, origin: 'https://extranet.axa.fr/client?id=1' }));
    await assertFails(addDoc(collection(app('brokerA'), 'ci_extensionReports'), report));
  });

  it('doit ne accepter l’instantané d’étape bloquée qu’avec ses codes, et plafonné', async () => {
    // étant donné
    const db = ext('brokerA');
    const field = { label: 'Usage', kind: 'select', required: true, status: 'failed', path: 'vehicle.usage', failure: 'no_option', optionCount: 0 };
    const snapshot = { stepNumber: 2, fields: [field], buttons: ['Suivant'] };
    const blocked = { insurerId: 'axa', origin: 'https://extranet.axa.fr', step: 'fill', issue: 'step_blocked', snapshot, at: serverTimestamp() };

    // alors
    await assertSucceeds(addDoc(collection(db, 'ci_extensionReports'), blocked));
    await assertSucceeds(addDoc(collection(db, 'ci_extensionReports'), { ...blocked, issue: 'advance_refused' }));
    await assertFails(addDoc(collection(db, 'ci_extensionReports'), { ...blocked, issue: 'fill_failed' }));
    await assertFails(addDoc(collection(db, 'ci_extensionReports'), { ...blocked, snapshot: { ...snapshot, html: '<form>' } }));
    await assertFails(addDoc(collection(db, 'ci_extensionReports'), { ...blocked, snapshot: { ...snapshot, fields: Array(81).fill(field) } }));
  });

  it('doit laisser un membre actif lire le catalogue, sans pouvoir l’écrire', async () => {
    // alors
    await assertSucceeds(getDoc(doc(app('brokerA'), 'ci_products/p1')));
    await assertFails(setDoc(doc(app('adminA'), 'ci_products/p1'), { name: 'x' }));
  });
});
