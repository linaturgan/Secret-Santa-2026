'use strict';
const byId = id => document.getElementById(id);
const types = ['alcool', 'soft', 'bouffe sucrée', 'bouffe salée'];
const summaryCategories = new Map([
  ['alcool', { theme: 'wine', icon: '🍷' }],
  ['soft', { theme: 'pine', icon: '🥤' }],
  ['bouffe sucrée', { theme: 'berry', icon: '🍪' }],
  ['bouffe salée', { theme: 'gold', icon: '🧀' }]
]);
const columns = [['Nom','name'], ['Type','type'], ['Description','description'], ['Quantité','amount'], ['Commentaires','comments']];
let data = { names: [], entries: [] };
const browserPreview = new URLSearchParams(location.search).get('essai') === '1';
const testMode = browserPreview || location.protocol === 'file:' ||
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const api = window.SECRET_SANTA_API;
const firebaseConfig = window.SECRET_SANTA_FIREBASE;
const local = testMode || (!firebaseConfig && !api);
const storageKey = local && !testMode ? 'secret-santa-2026-v1-hosted' : 'secret-santa-2026-v1';
const mode = byId('mode');
let firestore;
let ready = false;
let busy = false;
let editing = null;
let editingRecap = false;
let pendingEntry = null;
let storageAvailable = true;
let current = '';
const units = new Map([
  ['bouteille','bouteilles'], ['paquet','paquets'], ['canette','canettes'],
  ['pièce','pièces'], ['portion','portions'], ['boîte','boîtes'],
  ['sachet','sachets'], ['litre','litres'], ['kg','kg'], ['g','g']
]);
for (const [unit, plural] of units) {
  byId('unit').add(new Option(unit === plural ? unit : unit + '(s)', unit));
}
const numberFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
function amount(quantity, unit) {
  if (!Number.isFinite(quantity) || !units.has(unit)) return '';
  return numberFormat.format(quantity) + ' ' + (quantity > 1 ? units.get(unit) : unit);
}
function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

const plantDietTerms = [
  /v[ée]g[ée](?:(?:tarien|talien)(?:ne)?s?|(?:tarisme|talisme)s?|s)?/,
  /v[ée]gan(?:e?s?|ismes?|isms?)/,
  /vegetarians?/,
  /sans[\s-]+viande/,
  /sans[\s-]+produits?[\s-]+d['’]origine[\s-]+animale/,
  /100\s*%\s*v[ée]g[ée]ta(?:le?s?|ux)/
];
const glutenFreeTerms = [
  /sans[\s-]+(?:(?:aucun|aucune)[\s-]+)?(?:traces?[\s-]+de[\s-]+)?gluten/,
  /(?:exempt|d[ée]pourvu)(?:e?s?)[\s-]+de[\s-]+gluten/,
  /ne\s+contient\s+pas\s+de\s+gluten/,
  /(?:z[ée]ro|0(?:\s*%)?)(?:\s+de)?\s+gluten/,
  /gluten[\s-]*free/,
  /(?:no|without|free[\s-]+from)[\s-]+gluten/
];
const dietaryMentions = new RegExp(
  String.raw`(?<![\p{L}\p{M}\p{N}])` +
  `(?:(?<gluten>${glutenFreeTerms.map(term => term.source).join('|')})|${plantDietTerms.map(term => term.source).join('|')})` +
  String.raw`(?![\p{L}\p{M}\p{N}])`,
  'giu'
);
const deniedDiet = /(?:\b(?:pas|non|not)(?:\s+(?:du tout|vraiment|forc[ée]ment|garanti(?:e?s?)|certifi[ée](?:e?s?)))?[\s-]+|\b(?:sans|pas de)\s+garantie(?:\s+de\s+|\s+d['’])?\s*)$/iu;

function dietaryComment(text) {
  text = text.normalize('NFC');
  const node = element('span', text);
  const searchText = text.replace(/[‐‑‒–−]/g, '-');
  const mentions = [...searchText.matchAll(dietaryMentions)];
  const matches = mentions.filter(match => !deniedDiet.test(searchText.slice(0, match.index)) &&
    !/^\s*\?/.test(text.slice(match.index + match[0].length)));
  if (!matches.length) return node;
  const styleFor = match => match.groups.gluten ? 'diet-gluten-free' : 'diet-vegetarian';
  const styles = new Set(matches.map(styleFor));
  if (styles.size === 1 && matches.length === mentions.length) {
    node.className = styleFor(matches[0]);
    return node;
  }
  let start = 0;
  node.textContent = '';
  for (const match of matches) {
    const end = match.index + match[0].length;
    const mention = element('span', text.slice(match.index, end));
    mention.className = styleFor(match);
    node.append(text.slice(start, match.index), mention);
    start = end;
  }
  node.append(text.slice(start));
  return node;
}
function fillNames(select, selected) {
  select.replaceChildren(new Option('Choisir un nom', ''));
  for (const name of [...data.names].sort((a,b) => a.localeCompare(b, 'fr'))) select.add(new Option(name, name));
  select.value = data.names.includes(selected) ? selected : '';
}
function makeTable(entries, showActions) {
  const table = document.createElement('table');
  table.className = 'responsive';
  if (showActions) table.classList.add('recap-editing');
  const header = table.createTHead().insertRow();
  for (const [label] of columns) {
    const cell = element('th', label);
    cell.scope = 'col';
    header.append(cell);
  }
  if (showActions) {
    const cell = element('th', 'Actions');
    cell.scope = 'col';
    header.append(cell);
  }
  const body = table.createTBody();
  for (const entry of entries) {
    const row = body.insertRow();
    for (const [label, key] of columns) {
      const cell = row.insertCell();
      cell.dataset.label = label;
      if (key === 'comments' && entry.comments) cell.append(dietaryComment(entry.comments));
      else cell.textContent = (key === 'amount' ? amount(entry.quantity, entry.unit) : entry[key]) || '—';
    }
    if (showActions) {
      const cell = row.insertCell();
      cell.dataset.label = 'Actions';
      if (canEditEntry(entry)) {
        const actions = element('div', '');
        actions.className = 'toolbar';
        const modify = managementButton('Modifier', () => beginEntryEdit(entry, byId('recap')));
        const remove = managementButton('Supprimer', () => deleteRecapEntry(entry));
        modify.disabled = busy;
        remove.disabled = busy;
        modify.setAttribute('aria-label', 'Modifier ' + entry.description);
        remove.setAttribute('aria-label', 'Supprimer ' + entry.description);
        actions.append(modify, remove);
        cell.append(actions);
      } else {
        cell.textContent = '—';
      }
    }
  }
  return table;
}
function summaryQuantity(hundredths, unit) {
  const quantity = element('span', amount(hundredths / 100, unit) || 'Quantité non précisée');
  quantity.className = 'summary-value summary-quantity';
  return quantity;
}

function summaryComments(total, id, open) {
  const groups = [...total.comments.values()];
  const label = element('span', '');
  for (const { comment } of groups) {
    if (!comment) continue;
    if (label.hasChildNodes()) label.append(' · ');
    label.append(dietaryComment(comment));
  }
  if (groups.length === 1) {
    const note = element('p', '');
    note.className = 'summary-comments muted note';
    note.append(label);
    return note;
  }

  const details = element('details', '');
  details.className = 'summary-comments';
  details.dataset.group = id;
  details.open = open;
  const summary = element('summary', '');
  summary.className = 'muted note';
  summary.append(label);
  const breakdown = element('ul', '');
  breakdown.className = 'summary-breakdown';
  for (const { comment, hundredths } of groups) {
    const line = element('li', '');
    line.append(dietaryComment(comment || 'Sans commentaire'), summaryQuantity(hundredths, total.unit));
    breakdown.append(line);
  }
  details.append(summary, breakdown);
  return details;
}

function renderSummary() {
  const result = byId('table');
  const openGroups = new Set([...result.querySelectorAll('details[open]')].map(details => details.dataset.group));
  result.replaceChildren();
  if (!data.entries.length) {
    const empty = element('p', 'Aucune contribution pour le moment.');
    empty.className = 'summary-empty';
    result.append(empty);
    return;
  }
  for (const type of types) {
    const totals = new Map();
    for (const entry of data.entries) {
      if (entry.type !== type) continue;
      const description = entry.description.trim().replace(/\s+/g, ' ');
      const unit = amount(entry.quantity, entry.unit) ? entry.unit : '';
      const key = JSON.stringify([description.toLocaleLowerCase('fr-FR'), unit]);
      if (!totals.has(key)) totals.set(key, { description, unit, hundredths: 0, comments: new Map() });
      const total = totals.get(key);
      const hundredths = unit ? Math.round(entry.quantity * 100) : 0;
      total.hundredths += hundredths;
      const comment = (entry.comments || '').trim().replace(/\s+/g, ' ');
      const commentKey = comment.toLocaleLowerCase('fr-FR');
      if (!total.comments.has(commentKey)) total.comments.set(commentKey, { comment, hundredths: 0 });
      total.comments.get(commentKey).hundredths += hundredths;
    }
    if (!totals.size) continue;
    const group = document.createElement('section');
    group.className = 'group';
    const category = summaryCategories.get(type);
    group.dataset.theme = category.theme;
    const heading = element('h3', '');
    const icon = element('span', category.icon);
    icon.setAttribute('aria-hidden', 'true');
    heading.append(icon, element('span', type[0].toUpperCase() + type.slice(1)));
    const list = document.createElement('ul');
    for (const [key, total] of totals) {
      const row = document.createElement('li');
      const description = element('span', total.description);
      description.className = 'summary-value';
      row.append(description, summaryQuantity(total.hundredths, total.unit));
      if (total.comments.size > 1 || !total.comments.has('')) {
        const id = JSON.stringify([type, key]);
        row.append(summaryComments(total, id, openGroups.has(id)));
      }
      list.append(row);
    }
    group.append(heading, list);
    result.append(group);
  }
}
function renderRecap() {
  const selected = byId('filter').value;
  const entries = data.entries.filter(entry => entry.name === selected);
  const message = selected ? 'Aucune contribution pour cette personne.' : 'Choisissez une personne dans la liste.';
  const canEdit = entries.some(canEditEntry);
  const showActions = editingRecap && canEdit;
  const toggle = byId('recap-edit');
  toggle.hidden = !canEdit;
  toggle.disabled = busy;
  toggle.textContent = showActions ? 'Terminer' : 'Modifier';
  const note = byId('recap-edit-note');
  const notices = [];
  if (firestore && entries.some(entry => !entry.ownerUid)) {
    notices.push('Les apports saisis avec l’ancien formulaire se modifient dans la console Firebase.');
  }
  if (firestore && entries.some(entry => entry.ownerUid && !canEditEntry(entry))) {
    notices.push('Pour modifier un apport ajouté depuis un autre navigateur, rouvre le site sur ce navigateur.');
  }
  note.hidden = !notices.length;
  note.textContent = notices.join(' ');
  byId('recap-content').replaceChildren(entries.length ? makeTable(entries, showActions) : element('p', message));
}

function canEditEntry(entry) {
  return local || Boolean(firestore?.canEdit(entry));
}

function makeId() {
  const values = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(values, value => value.toString(16).padStart(2, '0')).join('');
}

function cleanName(value) {
  return value.trim().replace(/\s+/g, ' ');
}

function nameKey(name) {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR');
}

function storageFailed() {
  storageAvailable = false;
  mode.textContent = 'Le navigateur bloque la sauvegarde locale. Les saisies seront perdues en fermant ou en rechargeant cette page.';
}

function readLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Array.isArray(saved.names) && Array.isArray(saved.entries)) {
      data = {
        names: saved.names,
        entries: saved.entries.map(entry => ({ ...entry, id: entry.id || makeId() }))
      };
    }
  } catch {
    storageFailed();
  }
}

function persistLocal() {
  if (!storageAvailable) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(data));
  } catch {
    storageFailed();
  }
}

const personKey = local ? storageKey + '-person' : storageKey + '-shared-person';

function selectPerson(name) {
  current = name;
  try {
    localStorage.setItem(personKey, name);
  } catch {
    // The selection still works for the open page.
  }
}

function render() {
  const selected = data.names.includes(current);
  fillNames(byId('person'), current);
  byId('person').disabled = !ready || busy;
  byId('name').disabled = !ready || busy;
  byId('register').disabled = !ready || busy;
  byId('fields').disabled = !ready || !selected || busy;
  byId('gate').hidden = !ready || selected;
  byId('save-entry').textContent = editing ? 'Enregistrer la modification' : 'Ajouter au tableau';
  byId('cancel-edit').hidden = !editing;
  const identity = byId('identity-status');
  identity.textContent = selected ? 'Vous complétez le tableau au nom de ' + current + '.' : '';
  if (selected && local && !testMode && storageAvailable) {
    identity.append(' Les saisies sont conservées dans ce navigateur.');
  }
  byId('individual').disabled = !ready;
  renderSummary();
  if (byId('recap').open) {
    fillNames(byId('filter'), byId('filter').value);
    renderRecap();
  }
}

async function request(path = '', payload) {
  const options = payload ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  } : {};
  const response = await fetch(api.replace(/\/$/, '') + path, {
    ...options,
    cache: 'no-store',
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Le tableau est temporairement indisponible.');
  return result;
}

async function change(action, status = byId('status')) {
  busy = true;
  status.textContent = '';
  render();
  try {
    await action();
    return true;
  } catch (error) {
    status.textContent = error instanceof TypeError || error.name === 'TimeoutError' || error.name === 'FirebaseError'
      ? 'Impossible de joindre le tableau. Réessayez dans un instant.'
      : error.message;
    return false;
  } finally {
    busy = false;
    render();
  }
}

function resetEntry() {
  editing = null;
  pendingEntry = null;
  byId('add').reset();
  byId('quantity').min = '1';
  byId('quantity').step = '1';
  byId('quantity').inputMode = 'numeric';
  byId('status').textContent = '';
}

byId('person').addEventListener('change', event => {
  resetEntry();
  selectPerson(event.target.value);
  render();
});

byId('new-person').addEventListener('submit', async event => {
  event.preventDefault();
  if (!ready || busy) return;
  const input = byId('name');
  const name = cleanName(input.value);
  if (!name || !nameKey(name)) {
    input.value = '';
    input.reportValidity();
    return;
  }
  const done = await change(async () => {
    let savedName;
    if (local) {
      savedName = data.names.find(saved => nameKey(saved) === nameKey(name));
      if (!savedName) {
        savedName = name;
        data.names.push(name);
        persistLocal();
      }
    } else if (firestore) {
      savedName = await firestore.registerName(name);
      if (!data.names.includes(savedName)) data.names = [...data.names, savedName];
    } else {
      const result = await request('/names', { name });
      data = result.state;
      savedName = result.name;
    }
    if (current !== savedName) resetEntry();
    selectPerson(savedName);
    input.value = '';
  });
  if (done) byId('type').focus();
});

byId('add').addEventListener('submit', async event => {
  event.preventDefault();
  if (!ready || busy || !data.names.includes(current)) return;
  const entry = {
    name: current,
    type: byId('type').value,
    description: byId('description').value.trim(),
    quantity: byId('quantity').valueAsNumber,
    unit: byId('unit').value,
    comments: byId('comments').value.trim()
  };
  if (!entry.description || !types.includes(entry.type) ||
      !byId('quantity').validity.valid || !Number.isFinite(entry.quantity) || !units.has(entry.unit)) {
    byId('status').textContent = 'Indiquez un type, une description, une quantité et une unité.';
    return;
  }
  if (!Number.isInteger(entry.quantity) &&
      entry.quantity !== data.entries.find(item => item.id === editing)?.quantity) {
    byId('status').textContent = 'Saisissez une quantité entière.';
    byId('quantity').focus();
    return;
  }
  const fingerprint = JSON.stringify(entry);
  if (pendingEntry?.fingerprint !== fingerprint) pendingEntry = { fingerprint, id: makeId() };
  entry.id = editing || pendingEntry.id;
  const changed = Boolean(editing);
  const done = await change(async () => {
    if (local) {
      if (editing) data.entries = data.entries.map(item => item.id === editing ? entry : item);
      else data.entries.push(entry);
      persistLocal();
    } else if (firestore) {
      if (editing) await firestore.updateEntry(entry);
      else await firestore.addEntry(entry);
    } else {
      data = (await request('/entries', entry)).state;
    }
    resetEntry();
    byId('status').textContent = changed ? 'Contribution modifiée.' : 'Contribution ajoutée au tableau.';
  });
  if (done) byId('type').focus();
});

byId('cancel-edit').addEventListener('click', () => {
  resetEntry();
  render();
  byId('type').focus();
});

byId('individual').addEventListener('click', () => {
  editingRecap = false;
  byId('recap-status').textContent = '';
  fillNames(byId('filter'), current);
  renderRecap();
  byId('recap').showModal();
});
byId('filter').addEventListener('change', () => {
  editingRecap = false;
  byId('recap-status').textContent = '';
  renderRecap();
});
byId('recap-edit').addEventListener('click', () => {
  editingRecap = !editingRecap;
  byId('recap-status').textContent = '';
  renderRecap();
});

function beginEntryEdit(entry, dialog) {
  if (busy || !canEditEntry(entry)) return;
  resetEntry();
  editing = entry.id;
  selectPerson(entry.name);
  for (const field of ['type', 'description', 'quantity', 'unit', 'comments']) {
    byId(field).value = entry[field] ?? '';
  }
  if (!Number.isInteger(entry.quantity)) {
    byId('quantity').min = '0.01';
    byId('quantity').step = 'any';
    byId('quantity').inputMode = 'decimal';
  }
  dialog.close();
  render();
  byId('type').focus();
}

async function deleteRecapEntry(entry) {
  if (busy || !canEditEntry(entry) || !confirm('Supprimer la contribution « ' + entry.description + ' » ?')) return;
  const status = byId('recap-status');
  await change(async () => {
    if (local) {
      data.entries = data.entries.filter(item => item.id !== entry.id);
      persistLocal();
    } else {
      await firestore.deleteEntry(entry.id);
    }
    if (editing === entry.id) resetEntry();
    status.textContent = 'Contribution supprimée.';
  }, status);
  byId('filter').focus();
}

function managementButton(label, action) {
  const button = element('button', label);
  button.type = 'button';
  button.className = 'secondary';
  button.addEventListener('click', action);
  return button;
}

function renderManagement(selected) {
  fillNames(byId('managed-person'), selected);
  const name = byId('managed-person').value;
  byId('rename-person').hidden = !name;
  byId('delete-person').hidden = !name;
  byId('renamed-person').value = name;
  byId('clear-tests').disabled = !data.names.length && !data.entries.length;
  const container = byId('managed-entries');
  container.replaceChildren();
  if (!name) return;
  const entries = data.entries.filter(entry => entry.name === name);
  if (!entries.length) {
    container.append(element('p', 'Aucune contribution pour cette personne.'));
    return;
  }
  const list = element('ul', '');
  list.className = 'management-list';
  for (const entry of entries) {
    const item = element('li', entry.description + ' · ' + amount(entry.quantity, entry.unit));
    const actions = element('div', '');
    actions.className = 'toolbar';
    actions.append(
      managementButton('Modifier', () => beginEntryEdit(entry, byId('management'))),
      managementButton('Supprimer', () => {
        if (!confirm('Supprimer cette contribution ?')) return;
        data.entries = data.entries.filter(item => item.id !== entry.id);
        if (editing === entry.id) resetEntry();
        saveManagement(name, 'Contribution supprimée.');
      })
    );
    item.append(actions);
    list.append(item);
  }
  container.append(list);
}

function saveManagement(name, message) {
  persistLocal();
  render();
  renderManagement(name);
  byId('management-status').textContent = message;
  byId('managed-person').focus();
}

if (local) {
  byId('manage').hidden = false;
  byId('manage').addEventListener('click', () => {
    byId('management-status').textContent = '';
    renderManagement(current);
    byId('management').showModal();
  });
  byId('managed-person').addEventListener('change', event => {
    byId('management-status').textContent = '';
    renderManagement(event.target.value);
  });
  byId('rename-person').addEventListener('submit', event => {
    event.preventDefault();
    const previous = byId('managed-person').value;
    const name = cleanName(byId('renamed-person').value);
    if (!name || !nameKey(name)) {
      byId('management-status').textContent = 'Saisissez un prénom.';
      return;
    }
    if (data.names.some(saved => saved !== previous && nameKey(saved) === nameKey(name))) {
      byId('management-status').textContent = 'Ce prénom est déjà enregistré.';
      return;
    }
    data.names = data.names.map(saved => saved === previous ? name : saved);
    for (const entry of data.entries) if (entry.name === previous) entry.name = name;
    if (current === previous) selectPerson(name);
    saveManagement(name, 'Prénom mis à jour.');
  });
  byId('delete-person').addEventListener('click', () => {
    const name = byId('managed-person').value;
    if (!confirm('Supprimer ' + name + ' et ses contributions ?')) return;
    data.names = data.names.filter(saved => saved !== name);
    data.entries = data.entries.filter(entry => entry.name !== name);
    if (current === name) {
      selectPerson('');
      resetEntry();
    }
    saveManagement('', 'Prénom et contributions supprimés.');
  });
  byId('clear-tests').addEventListener('click', () => {
    if (!confirm('Effacer tous les prénoms et toutes les contributions de ce navigateur ?')) return;
    data = { names: [], entries: [] };
    selectPerson('');
    resetEntry();
    saveManagement('', 'Données d’essai effacées.');
  });
}

async function refresh() {
  if (busy) return;
  busy = true;
  try {
    data = await request();
    ready = true;
    if (!data.names.includes(current)) selectPerson('');
    mode.textContent = '';
  } catch {
    mode.textContent = 'Impossible de synchroniser le tableau. Rechargez la page pour réessayer.';
  } finally {
    busy = false;
    render();
  }
}

function showFirestoreError() {
  ready = false;
  mode.textContent = 'Impossible de synchroniser le tableau partagé. Rechargez la page pour réessayer.';
  render();
}

async function startFirestore() {
  try {
    const { connectFirestore } = await import('./firestore.js?v=20261203-modifier');
    firestore = connectFirestore(firebaseConfig, nameKey, state => {
      data = state;
      ready = true;
      mode.textContent = '';
      render();
    }, showFirestoreError);
  } catch {
    showFirestoreError();
  }
}

try {
  current = localStorage.getItem(personKey) || '';
} catch {
  // The page can still open without a remembered selection.
}
if (local) {
  if (testMode) mode.textContent = 'Mode essai · Les prénoms et les contributions sont conservés dans ce navigateur.';
  readLocal();
  if (!data.names.includes(current)) current = '';
  ready = true;
} else {
  mode.textContent = 'Chargement du tableau…';
  if (firebaseConfig) {
    startFirestore();
  } else {
    window.addEventListener('focus', refresh);
    refresh();
  }
}
render();
