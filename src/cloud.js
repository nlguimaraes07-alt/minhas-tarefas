// Ligação com o Firebase: login, sincronização e avisos. Gera ../cloud.js com "npm run build".
import { initializeApp } from 'firebase/app';
import { config } from './config.js';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, updateDoc, deleteDoc, getDocFromServer, onSnapshot, writeBatch, waitForPendingWrites } from 'firebase/firestore';
import { getMessaging, getToken, deleteToken, isSupported } from 'firebase/messaging';

const app = initializeApp(config);
const VAPID = 'BOE7b7zORu4gKWfMMeWeexfh4t9gmRoRgz1wUElE0oQxUtMjaOLlqP-j-SaBy0-9A5HmffN6g67CZmUxbn7E_kY';
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

const me = () => doc(db, 'users', auth.currentUser.uid);
// Ids começados com "n/" são notas; o resto são tarefas.
const task = id => id.startsWith('n/') ? doc(me(), 'notes', id.slice(2)) : doc(me(), 'tasks', id);
const device = id => doc(me(), 'devices', id);
const strip = ({ id, ...rest }) => rest;

export const onUser = cb => onAuthStateChanged(auth, cb);
export const login = () => signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver);
export async function logout() { await waitForPendingWrites(db); await signOut(auth); }

export const put = t => setDoc(task(t.id), strip(t));
export const patch = (id, fields) => updateDoc(task(id), fields);
export const del = id => deleteDoc(task(id));
export async function upload(tasks) {
  for (let i = 0; i < tasks.length; i += 400) {
    const b = writeBatch(db); tasks.slice(i, i + 400).forEach(t => b.set(task(t.id), strip(t))); await b.commit();
  }
}
// Lê do servidor: confirma que o banco aceita esta conta antes de enviar qualquer coisa.
export async function ensureSettings(defaults) {
  const s = await getDocFromServer(me()); if (!s.exists()) await setDoc(me(), defaults);
}
export const saveSettings = s => setDoc(me(), s, { merge: true });
export function watch(onTasks, onNotes, onSettings, onError) {
  const a = onSnapshot(collection(me(), 'tasks'), s => onTasks(s.docs.map(d => ({ ...d.data(), id: d.id })), s.metadata.fromCache), onError);
  const b = onSnapshot(me(), s => s.exists() && onSettings(s.data()), onError);
  const c = onSnapshot(collection(me(), 'notes'), s => onNotes(s.docs.map(d => ({ ...d.data(), id: d.id })), s.metadata.fromCache), onError);
  return () => { a(); b(); c(); };
}

export const pushSupported = () => isSupported().catch(() => false);
export async function enablePush(deviceId) {
  const token = await getToken(getMessaging(app), { vapidKey: VAPID, serviceWorkerRegistration: await navigator.serviceWorker.ready });
  await setDoc(device(deviceId), { token, updated: Date.now() });
}
export async function disablePush(deviceId) {
  await deleteDoc(device(deviceId)); await deleteToken(getMessaging(app)).catch(() => {});
}
