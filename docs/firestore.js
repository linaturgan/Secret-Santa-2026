import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInAnonymously } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  collection, deleteDoc, doc, getFirestore, onSnapshot, orderBy, query, runTransaction, serverTimestamp, updateDoc
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

export function connectFirestore(config, nameKey, onState, onError) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const database = getFirestore(app);
  const participants = collection(database, 'participants');
  const contributions = collection(database, 'contributions');
  let names;
  let entries;
  let signIn;

  function emit() {
    if (names && entries) onState({ names, entries });
  }

  onAuthStateChanged(auth, emit);
  const options = { includeMetadataChanges: true };
  onSnapshot(participants, options, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    names = snapshot.docs.map(record => record.data().name);
    emit();
  }, onError);
  onSnapshot(query(contributions, orderBy('createdAt')), options, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    entries = snapshot.docs.map(record => {
      const { name, type, description, quantity, unit, comments, ownerUid } = record.data();
      return { id: record.id, name, type, description, quantity, unit, comments, ownerUid };
    });
    emit();
  }, onError);

  function participantId(name) {
    return 'n-' + encodeURIComponent(nameKey(name));
  }

  async function getAuthor() {
    await auth.authStateReady();
    if (auth.currentUser) return auth.currentUser;
    signIn ??= signInAnonymously(auth).finally(() => { signIn = undefined; });
    return (await signIn).user;
  }

  return {
    canEdit(entry) {
      return Boolean(auth.currentUser && auth.currentUser.uid === entry.ownerUid);
    },

    registerName(name) {
      const participant = doc(participants, participantId(name));
      return runTransaction(database, async transaction => {
        const saved = await transaction.get(participant);
        if (saved.exists()) return saved.data().name;
        transaction.set(participant, { name });
        return name;
      });
    },

    async addEntry({ id, ...entry }) {
      const author = await getAuthor();
      const contribution = doc(contributions, id);
      return runTransaction(database, async transaction => {
        if ((await transaction.get(contribution)).exists()) return;
        transaction.set(contribution, {
          ...entry,
          participantId: participantId(entry.name),
          ownerUid: author.uid,
          createdAt: serverTimestamp()
        });
      });
    },

    updateEntry({ id, type, description, quantity, unit, comments }) {
      return updateDoc(doc(contributions, id), { type, description, quantity, unit, comments });
    },

    deleteEntry(id) {
      return deleteDoc(doc(contributions, id));
    }
  };
}
