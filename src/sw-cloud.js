// Usado pelo service worker: grava "Feita" e "Lembrar em 1 hora" mesmo com o app fechado. Gera ../sw-cloud.js.
import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence } from 'firebase/auth';
import { getFirestore, doc, getDoc, updateDoc } from 'firebase/firestore/lite';
import { config } from './config.js';

const app = initializeApp(config);
export const auth = initializeAuth(app, { persistence: indexedDBLocalPersistence });
export const db = getFirestore(app);
const ref = async id => {
  await auth.authStateReady(); if (!auth.currentUser) throw Error('sem login');
  return doc(db, 'users', auth.currentUser.uid, 'tasks', id);
};
// day: dia do aviso; hoje: dia do toque (podem diferir perto da meia-noite).
export async function markDone(id, day, hoje) {
  const d = await ref(id), t = (await getDoc(d)).data();
  if (!t || t.type === 'gone') return;
  const f = { snooze: null };
  if (t.type === 'daily') {
    if (t.doneOn && t.log?.[t.doneOn] === undefined) f['log.' + t.doneOn] = true;
    f['log.' + day] = true; if (!(t.doneOn >= day)) f.doneOn = day;
  } else if (!t.doneOn) f.doneOn = hoje;
  await updateDoc(d, f);
}
export const snooze = async (id, day, until) => updateDoc(await ref(id), { snooze: until, snoozeDay: day });
