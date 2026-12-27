// Ligação com o Firebase: login, sincronização e avisos. Gera ../cloud.js com "npm run build".
import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, updateDoc, deleteDoc, getDocFromServer, onSnapshot, writeBatch, waitForPendingWrites } from 'firebase/firestore';
import { getMessaging, getToken, deleteToken, isSupported } from 'firebase/messaging';

// Valores públicos: identificam o projeto, mas não dão acesso aos dados (isso é papel das regras do banco).
const app = initializeApp({
  apiKey: 'AIzaSyBQurZ2sMpvOfguZ4JGNc7xo2YRnGbzF-k',
  authDomain: 'minhas-tarefas-c3497.firebaseapp.com',
  projectId: 'minhas-tarefas-c3497',
  storageBucket: 'minhas-tarefas-c3497.firebasestorage.app',
  messagingSenderId: '33967727737',
  appId: '1:33967727737:web:8314a89b429d1b604ae0a8'
});
const VAPID = 'BOE7b7zORu4gKWfMMeWeexfh4t9gmRoRgz1wUElE0oQxUtMjaOLlqP-j-SaBy0-9A5HmffN6g67CZmUxbn7E_kY';
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

const me = () => doc(db, 'users', auth.currentUser.uid);
const task = id => doc(me(), 'tasks', id);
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
export function watch(onTasks, onSettings, onError) {
  const a = onSnapshot(collection(me(), 'tasks'), s => onTasks(s.docs.map(d => ({ ...d.data(), id: d.id })), s.metadata.fromCache), onError);
  const b = onSnapshot(me(), s => s.exists() && onSettings(s.data()), onError);
  return () => { a(); b(); };
}

export const pushSupported = () => isSupported().catch(() => false);
export async function enablePush(deviceId) {
  const token = await getToken(getMessaging(app), { vapidKey: VAPID, serviceWorkerRegistration: await navigator.serviceWorker.ready });
  await setDoc(device(deviceId), { token, updated: Date.now() });
}
export async function disablePush(deviceId) {
  await deleteDoc(device(deviceId)); await deleteToken(getMessaging(app)).catch(() => {});
}
