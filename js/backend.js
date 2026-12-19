import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';

export function createBackend() {
  return firebaseConfig.apiKey ? firebaseBackend() : previewBackend();
}

async function firebaseBackend() {
  const [A, U, F] = await Promise.all(
    ['app', 'auth', 'firestore'].map((m) => import(`${SDK}firebase-${m}.js`)));
  const app = A.initializeApp(firebaseConfig);
  const auth = U.getAuth(app);
  const fs = F.getFirestore(app);
  const snap = (s) => ({ id: s.id, exists: s.exists(), data: () => s.data() });
  const db = {
    doc(path) {
      const ref = F.doc(fs, path);
      return {
        get: async () => snap(await F.getDoc(ref)),
        set: (data) => F.setDoc(ref, data),
        update: (data) => F.updateDoc(ref, data),
        delete: () => F.deleteDoc(ref),
      };
    },
    collection: (path) => ({
      onSnapshot: (next, error) =>
        F.onSnapshot(F.collection(fs, path), (s) => next({ docs: s.docs.map(snap) }), error),
    }),
  };
  return {
    preview: false,
    db,
    onUser: (cb) => U.onAuthStateChanged(auth, (u) => cb(u && { uid: u.uid })),
    signUp: (email, pass) => U.createUserWithEmailAndPassword(auth, email, pass),
    signIn: (email, pass) => U.signInWithEmailAndPassword(auth, email, pass),
    resetPassword: (email) => U.sendPasswordResetEmail(auth, email),
    signOut: () => U.signOut(auth),
    isJoined: async (uid) => (await db.doc(`joins/${uid}`).get()).exists,
    joinGroup: (uid, code) => db.doc(`joins/${uid}`).set({ code }),
    isAdmin: async (uid) => (await db.doc(`admins/${uid}`).get()).exists,
    claimAdmin: (uid, code) => db.doc(`admins/${uid}`).set({ code }),
  };
}

// Same interface, backed by localStorage, for trying the app before Firebase is set up.
async function previewBackend() {
  const KEY = 'workout-preview';
  const all = JSON.parse(localStorage.getItem(KEY) || '{}');
  const watchers = new Set();
  let listener;
  const save = () => {
    localStorage.setItem(KEY, JSON.stringify(all));
    watchers.forEach((f) => f());
  };
  const db = {
    doc: (path) => ({
      get: async () => ({ exists: path in all, data: () => all[path] }),
      set: async (data) => { all[path] = data; save(); },
      update: async (data) => { all[path] = { ...all[path], ...data }; save(); },
      delete: async () => { delete all[path]; save(); },
    }),
    collection: (path) => ({
      onSnapshot(next) {
        const emit = () => next({
          docs: Object.keys(all).filter((k) => k.startsWith(path + '/'))
            .map((k) => ({ id: k.slice(path.length + 1), data: () => all[k] })),
        });
        watchers.add(emit);
        queueMicrotask(emit);
        return () => watchers.delete(emit);
      },
    }),
  };
  const enter = async () => listener({ uid: 'preview' });
  return {
    preview: true,
    db,
    onUser: (cb) => { listener = cb; cb('joins/preview' in all ? { uid: 'preview' } : null); },
    signUp: enter,
    signIn: enter,
    resetPassword: async () => {},
    signOut: async () => listener(null),
    isJoined: async (uid) => `joins/${uid}` in all,
    joinGroup: (uid) => db.doc(`joins/${uid}`).set({ code: '' }),
    isAdmin: async (uid) => `admins/${uid}` in all,
    claimAdmin: (uid) => db.doc(`admins/${uid}`).set({ code: '' }),
  };
}
