// Firebase connection: sign-in and the synced database.
// Data lives at users/{uid}/accounts, notes, files and settings.
const V = '11.10.0';
const B = `https://www.gstatic.com/firebasejs/${V}/`;

export async function makeBackend(cfg) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(B + 'firebase-app.js'),
    import(B + 'firebase-auth.js'),
    import(B + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(cfg);
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
  });
  let uid = null;
  const coll = c => F.collection(db, 'users', uid, c);
  const ref = (c, id) => F.doc(db, 'users', uid, c, id);
  const google = new A.GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  A.getRedirectResult(auth).catch(() => {});

  return {
    onAuth: cb => A.onAuthStateChanged(auth, u => { uid = u ? u.uid : null; cb(u ? { email: u.email || u.displayName || '' } : null); }),
    signIn: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    signUp: (e, p) => A.createUserWithEmailAndPassword(auth, e, p),
    google: async () => {
      try { await A.signInWithPopup(auth, google); }
      catch (e) {
        if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) return A.signInWithRedirect(auth, google);
        throw e;
      }
    },
    reset: e => A.sendPasswordResetEmail(auth, e),
    signOut: () => A.signOut(auth),
    watch: (c, next, err) => F.onSnapshot(coll(c), { includeMetadataChanges: true },
      s => next(s.docs.map(d => [d.id, d.data()]), s.metadata.fromCache, s.metadata.hasPendingWrites), err),
    set: (c, id, d) => F.setDoc(ref(c, id), d),
    merge: (c, id, d) => F.setDoc(ref(c, id), d, { merge: true }),
    del: (c, id) => F.deleteDoc(ref(c, id)),
    watchFiles: (acct, next, err) => F.onSnapshot(F.query(coll('files'), F.where('acct', '==', acct)),
      s => next(s.docs.map(d => ({ id: d.id, ...d.data() }))), err),
    fileIds: async acct => (await F.getDocs(F.query(coll('files'), F.where('acct', '==', acct)))).docs.map(d => d.id),
  };
}
