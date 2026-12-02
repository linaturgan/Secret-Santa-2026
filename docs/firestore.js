import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  collection, doc, getFirestore, onSnapshot, orderBy, query, runTransaction, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

export function connectFirestore(config, nameKey, onState, onError) {
  const database = getFirestore(initializeApp(config));
  const participants = collection(database, 'participants');
  const contributions = collection(database, 'contributions');
  let names;
  let entries;

  function emit() {
    if (names && entries) onState({ names, entries });
  }

  const options = { includeMetadataChanges: true };
  onSnapshot(participants, options, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    names = snapshot.docs.map(record => record.data().name);
    emit();
  }, onError);
  onSnapshot(query(contributions, orderBy('createdAt')), options, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    entries = snapshot.docs.map(record => {
      const { name, type, description, quantity, unit, comments } = record.data();
      return { id: record.id, name, type, description, quantity, unit, comments };
    });
    emit();
  }, onError);

  function participantId(name) {
    return 'n-' + encodeURIComponent(nameKey(name));
  }

  return {
    registerName(name) {
      const participant = doc(participants, participantId(name));
      return runTransaction(database, async transaction => {
        const saved = await transaction.get(participant);
        if (saved.exists()) return saved.data().name;
        transaction.set(participant, { name });
        return name;
      });
    },

    addEntry({ id, ...entry }) {
      const contribution = doc(contributions, id);
      return runTransaction(database, async transaction => {
        if ((await transaction.get(contribution)).exists()) return;
        transaction.set(contribution, {
          ...entry,
          participantId: participantId(entry.name),
          createdAt: serverTimestamp()
        });
      });
    }
  };
}
