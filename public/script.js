const API = '/api';
let token = localStorage.getItem('token') || null;
let allFiles = [];
let currentFile = null;
let isEditing = false;
let actionId = null;

const $ = (id) => document.getElementById(id);

const loginScreen = $('loginScreen');
const appScreen = $('appScreen');
const passwordInput = $('passwordInput');
const loginBtn = $('loginBtn');
const loginError = $('loginError');
const logoutBtn = $('logoutBtn');
const toast = $('toast');

const fab = $('fab');
const newSheet = $('newSheet');
const fileName = $('fileName');
const fileTag = $('fileTag');
const fileContent = $('fileContent');
const filePinned = $('filePinned');
const createStats = $('createStats');
const saveBtn = $('saveBtn');
const saveMsg = $('saveMsg');
const pasteClipboardBtn = $('pasteClipboardBtn');
const uploadFileInput = $('uploadFileInput');

const fileList = $('fileList');
const fileCount = $('fileCount');
const searchInput = $('searchInput');
const clearSearchBtn = $('clearSearchBtn');

const actionSheet = $('actionSheet');
const actionTitle = $('actionTitle');
const renameSheet = $('renameSheet');
const renameInput = $('renameInput');

const viewModal = $('viewModal');
const viewName = $('viewName');
const editNameInput = $('editNameInput');
const viewTagBadge = $('viewTagBadge');
const editTagInput = $('editTagInput');
const modalStats = $('modalStats');
const viewContent = $('viewContent');
const editContentInput = $('editContentInput');
const toggleEditBtn = $('toggleEditBtn');
const saveEditBtn = $('saveEditBtn');

// ---------- Helpers ----------
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toast.classList.add('hidden'), 2000);
}

function openOv(el) {
  el.classList.remove('hidden');
  document.body.classList.add('locked');
}
function closeOv(el) {
  el.classList.add('hidden');
  if (!document.querySelector('.overlay:not(.hidden)')) {
    document.body.classList.remove('locked');
  }
}

function getStatsText(text) {
  const chars = text.length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const lines = text ? text.split('\n').length : 0;
  return `${chars} chars | ${words} words | ${lines} lines`;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  showToast('Copied');
}

// ---------- Auth ----------
function showApp() {
  loginScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');
  loadFiles();
}
function showLogin() {
  allFiles = [];
  document.getElementById('fileList').innerHTML = '';
  appScreen.classList.add('hidden');
  loginScreen.classList.remove('hidden');
}

loginBtn.addEventListener('click', async () => {
  loginError.textContent = '';
  try {
    const res = await fetch(`${API}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: passwordInput.value }),
    });
    const data = await res.json();
    if (!res.ok) {
      loginError.textContent = data.error || 'Login failed';
      return;
    }
    token = data.token;
    localStorage.setItem('token', token);
    passwordInput.value = '';
    showApp();
  } catch {
    loginError.textContent = 'Could not reach server';
  }
});
passwordInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loginBtn.click();
});
logoutBtn.addEventListener('click', () => {
  token = null;
  localStorage.removeItem('token');
  showLogin();
});

async function authFetch(url, options = {}) {
  options.headers = { ...(options.headers || {}), Authorization: `Bearer ${token}` };
  const res = await fetch(url, options);
  if (res.status === 401) {
    token = null;
    localStorage.removeItem('token');
    showLogin();
    throw new Error('Unauthorized');
  }
  return res;
}

async function getFull(id) {
  const res = await authFetch(`${API}/files/${id}`);
  if (!res.ok) throw new Error('Not found');
  return res.json();
}

function putFile(id, body) {
  return authFetch(`${API}/files/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// ---------- New entry ----------
fab.addEventListener('click', () => openNew(false));
$('closeNew').addEventListener('click', () => closeOv(newSheet));

fileContent.addEventListener('input', () => {
  createStats.textContent = getStatsText(fileContent.value);
});

pasteClipboardBtn.addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    fileContent.value = text;
    createStats.textContent = getStatsText(text);
    if (!fileName.value) {
      fileName.value = `clip-${new Date().toISOString().slice(11, 16).replace(':', '')}.txt`;
    }
    showToast('Pasted');
  } catch {
    showToast('Clipboard permission denied');
  }
});

uploadFileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    fileName.value = file.name;
    fileContent.value = ev.target.result;
    createStats.textContent = getStatsText(fileContent.value);
    const ext = file.name.split('.').pop().toUpperCase();
    if (ext && ext.length <= 8) fileTag.value = ext;
    showToast(`Loaded ${file.name}`);
  };
  reader.readAsText(file);
  uploadFileInput.value = '';
});

saveBtn.addEventListener('click', async () => {
  saveMsg.textContent = '';
  const name = fileName.value.trim();
  const content = fileContent.value;
  const tag = fileTag.value.trim().toUpperCase() || 'NOTE';
  const pinned = filePinned.checked;

  if (!name || !content) {
    saveMsg.textContent = 'Name and content are required';
    return;
  }

  saveBtn.classList.add('hidden');
  $('saving').classList.remove('hidden');
  const started = Date.now();

  try {
    const res = await authFetch(`${API}/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, content, tag, pinned }),
    });
    if (!res.ok) throw new Error();

    // keep the loader visible briefly so it doesn't just flash
    const wait = 450 - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));

    fileName.value = '';
    fileTag.value = '';
    fileContent.value = '';
    filePinned.checked = false;
    createStats.textContent = '0 chars | 0 lines';
    closeOv(newSheet);
    showToast('Saved');
    loadFiles();
  } catch {
    saveMsg.textContent = 'Error saving file';
  } finally {
    $('saving').classList.add('hidden');
    saveBtn.classList.remove('hidden');
  }
});

// ---------- List ----------
const COLORS = 6;
const phone = window.matchMedia('(max-width: 799px)');
let view = 'all';      // 'all' | 'pinned' | 'tag:NAME'
let range = 'all';     // 'all' | 'today' | 'yesterday' | 'week'

// Colours are handed out to tags in the order they were first used,
// so neighbouring folders differ and a folder always matches its notes
let tagColors = new Map();
function assignColors() {
  const oldestFirst = [...allFiles].sort((x, y) => new Date(x.createdAt) - new Date(y.createdAt));
  const tags = new Set(oldestFirst.map((f) => f.tag || 'NOTE'));
  tagColors = new Map([...tags].map((t, i) => [t, i % COLORS]));
}
function colorOf(tag) {
  return tagColors.get(tag || 'NOTE') ?? 0;
}

async function loadFiles() {
  try {
    const res = await authFetch(`${API}/files`);
    allFiles = await res.json();
    fileCount.textContent = `${allFiles.length} ${allFiles.length === 1 ? 'note' : 'notes'}`;
    assignColors();
    renderFolders();
    filterAndRender();
  } catch {
    /* handled in authFetch */
  }
}

function inRange(file) {
  if (range === 'all') return true;
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const t = new Date(file.updatedAt || file.createdAt);
  if (range === 'today') return t >= day;
  if (range === 'yesterday') {
    const y = new Date(day); y.setDate(y.getDate() - 1);
    return t >= y && t < day;
  }
  const w = new Date(day); w.setDate(w.getDate() - 6);
  return t >= w;
}

function filterAndRender() {
  const q = searchInput.value.trim().toLowerCase().replace('#', '');
  clearSearchBtn.classList.toggle('hidden', !searchInput.value);
  const filtered = allFiles.filter((f) => {
    if (view === 'pinned' && !f.pinned) return false;
    if (view.startsWith('tag:') && (f.tag || 'NOTE') !== view.slice(4)) return false;
    if (!inRange(f)) return false;
    return f.name.toLowerCase().includes(q) || (f.tag || '').toLowerCase().includes(q);
  });
  renderFiles(filtered);
}
searchInput.addEventListener('input', filterAndRender);
clearSearchBtn.addEventListener('click', () => {
  searchInput.value = '';
  filterAndRender();
});

function setView(next) {
  view = next;
  $('listTitle').textContent =
    view === 'all' ? 'My Notes' : view === 'pinned' ? 'Pinned' : view.slice(4);
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === view);
  });
  closeDrawer();
  filterAndRender();
}

function renderFolders() {
  const counts = new Map();
  allFiles.forEach((f) => {
    const t = f.tag || 'NOTE';
    counts.set(t, (counts.get(t) || 0) + 1);
  });
  const tags = [...counts.keys()];

  $('tagNav').innerHTML = tags.map((t) => `
    <button class="nav-item${view === 'tag:' + t ? ' active' : ''}" data-view="tag:${escapeAttr(t)}">
      <i class="swatch c${colorOf(t)}"></i>${escapeHtml(t)}<small>${counts.get(t)}</small>
    </button>`).join('');

  $('folderRow').innerHTML = tags.map((t) => `
    <button class="folder c${colorOf(t)}" data-view="tag:${escapeAttr(t)}">
      <span class="folder-icon"></span>
      <strong>${escapeHtml(t)}</strong>
      <small>${counts.get(t)} ${counts.get(t) === 1 ? 'note' : 'notes'}</small>
    </button>`).join('') +
    '<button class="folder dashed" data-new="folder"><span class="plus">+</span><strong>New Folder</strong></button>';

  // the selected folder may have just lost its last note
  if (view.startsWith('tag:') && !counts.has(view.slice(4))) setView('all');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, '&quot;');
}

const COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';

function cardFor(file) {
  const date = new Date(file.updatedAt || file.createdAt)
    .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const card = document.createElement('article');
  card.className = `note c${colorOf(file.tag)}`;
  card.innerHTML = `
    <div class="note-main" data-act="open" data-id="${file._id}" tabindex="0" role="button">
      <span class="note-date">${file.pinned ? '📌 ' : ''}${date}</span>
      <h3>${escapeHtml(file.name)}</h3>
      <p class="note-preview">${file.secret ? '•••••••• preview hidden' : escapeHtml(file.preview || '')}</p>
    </div>
    <div class="note-actions">
      <button class="icon-btn" data-act="copy" data-id="${file._id}" aria-label="Copy text">${COPY_ICON}</button>
      <button class="icon-btn" data-act="menu" data-id="${file._id}" aria-label="More">⋯</button>
    </div>`;
  return card;
}

function renderFiles(files) {
  fileList.innerHTML = '';

  const addCard = document.createElement('button');
  addCard.className = 'note new-note only-pc';
  addCard.dataset.new = 'note';
  addCard.innerHTML = '<span class="plus">+</span><strong>New Note</strong>';

  if (!phone.matches) {
    files.forEach((f) => fileList.appendChild(cardFor(f)));
    fileList.appendChild(addCard);
    return;
  }

  if (files.length === 0) {
    fileList.innerHTML = '<div class="empty">No notes here.<br>Tap + to add one.</div>';
    return;
  }
  // Phone: two staggered columns, each new card goes into the shorter one
  const cols = [0, 1].map(() => {
    const el = document.createElement('div');
    el.className = 'col';
    fileList.appendChild(el);
    return el;
  });
  const heights = [0, 0];
  files.forEach((f) => {
    const i = heights[0] <= heights[1] ? 0 : 1;
    cols[i].appendChild(cardFor(f));
    heights[i] += 90 + Math.min((f.preview || '').length, 200);
  });
}
phone.addEventListener('change', filterAndRender);

async function handleAct(act, id) {
  try {
    if (act === 'copy') {
      const file = await getFull(id);
      await copyToClipboard(file.content);
    } else if (act === 'menu') {
      openActions(id);
    } else if (act === 'open') {
      currentFile = await getFull(id);
      openModalInViewMode(currentFile);
    }
  } catch {
    showToast('Something went wrong');
  }
}
fileList.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) handleAct(el.dataset.act, el.dataset.id);
});
fileList.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset.act === 'open') handleAct('open', e.target.dataset.id);
});

// ---------- Sidebar, folders, tabs ----------
function openNew(focusTag) {
  saveMsg.textContent = '';
  closeDrawer();
  if (view.startsWith('tag:') && !focusTag) fileTag.value = view.slice(4);
  if (focusTag) fileTag.value = '';
  openOv(newSheet);
  setTimeout(() => (focusTag ? fileTag : fileName).focus(), 80);
}
function closeDrawer() {
  $('sidebar').classList.remove('open');
  $('scrim').classList.add('hidden');
}
$('menuBtn').addEventListener('click', () => {
  $('sidebar').classList.add('open');
  $('scrim').classList.remove('hidden');
});
$('scrim').addEventListener('click', closeDrawer);
$('addNewBtn').addEventListener('click', () => openNew(false));
$('drawerLock').addEventListener('click', () => { closeDrawer(); logoutBtn.click(); });
$('searchToggle').addEventListener('click', () => {
  const open = document.querySelector('.topbar').classList.toggle('searching');
  if (open) searchInput.focus();
  else { searchInput.value = ''; filterAndRender(); }
});
$('appScreen').addEventListener('click', (e) => {
  const v = e.target.closest('[data-view]');
  if (v) return setView(v.dataset.view);
  const n = e.target.closest('[data-new]');
  if (n) return openNew(n.dataset.new === 'folder');
  const t = e.target.closest('[data-range]');
  if (t) {
    range = t.dataset.range;
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === t));
    filterAndRender();
  }
});

// ---------- Action sheet: copy / rename / duplicate / pin / delete ----------
function openActions(id) {
  const f = allFiles.find((x) => x._id === id);
  if (!f) return;
  actionId = id;
  actionTitle.textContent = f.name;
  $('actPin').textContent = f.pinned ? 'Unpin' : 'Pin to top';
  openOv(actionSheet);
}
$('closeAction').addEventListener('click', () => closeOv(actionSheet));

$('actCopy').addEventListener('click', async () => {
  const id = actionId;
  closeOv(actionSheet);
  try {
    const file = await getFull(id);
    await copyToClipboard(file.content);
  } catch {
    showToast('Copy failed');
  }
});

$('actRename').addEventListener('click', () => {
  const f = allFiles.find((x) => x._id === actionId);
  if (!f) return;
  closeOv(actionSheet);
  renameInput.value = f.name;
  openOv(renameSheet);
  setTimeout(() => {
    renameInput.focus();
    const dot = f.name.lastIndexOf('.');
    renameInput.setSelectionRange(0, dot > 0 ? dot : f.name.length);
  }, 80);
});

async function doRename() {
  const name = renameInput.value.trim();
  if (!name) { showToast('Name cannot be empty'); return; }
  try {
    const res = await putFile(actionId, { name });
    if (!res.ok) throw new Error();
    closeOv(renameSheet);
    showToast('Renamed');
    loadFiles();
  } catch {
    showToast('Rename failed');
  }
}
$('renameSave').addEventListener('click', doRename);
$('renameCancel').addEventListener('click', () => closeOv(renameSheet));
$('closeRename').addEventListener('click', () => closeOv(renameSheet));
renameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doRename();
});

$('actDup').addEventListener('click', async () => {
  const id = actionId;
  closeOv(actionSheet);
  try {
    const file = await getFull(id);
    const name = file.name.replace(/(\.[^./]+)?$/, ' copy$1');
    const res = await authFetch(`${API}/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, content: file.content, tag: file.tag, pinned: false }),
    });
    if (!res.ok) throw new Error();
    showToast('Duplicated');
    loadFiles();
  } catch {
    showToast('Duplicate failed');
  }
});

$('actPin').addEventListener('click', async () => {
  const f = allFiles.find((x) => x._id === actionId);
  if (!f) return;
  closeOv(actionSheet);
  try {
    await putFile(f._id, { pinned: !f.pinned });
    loadFiles();
  } catch {
    showToast('Failed');
  }
});

$('actDelete').addEventListener('click', async () => {
  const id = actionId;
  closeOv(actionSheet);
  if (!confirm('Delete this file permanently?')) return;
  try {
    await authFetch(`${API}/files/${id}`, { method: 'DELETE' });
    showToast('Deleted');
    loadFiles();
  } catch {
    showToast('Delete failed');
  }
});

// ---------- View / edit modal ----------
function openModalInViewMode(file) {
  isEditing = false;
  $('noteSheet').className = `sheet tall note-sheet c${colorOf(file.tag)}`;
  viewName.textContent = file.name;
  viewName.classList.remove('hidden');
  editNameInput.classList.add('hidden');

  viewTagBadge.textContent = file.tag || 'NOTE';
  viewTagBadge.classList.remove('hidden');
  editTagInput.classList.add('hidden');

  viewContent.textContent = file.content;
  viewContent.classList.remove('hidden');
  editContentInput.classList.add('hidden');

  modalStats.textContent = getStatsText(file.content);
  toggleEditBtn.textContent = 'Edit';
  saveEditBtn.classList.add('hidden');
  openOv(viewModal);
}

function switchToEditMode() {
  if (!currentFile) return;
  isEditing = true;
  viewName.classList.add('hidden');
  editNameInput.value = currentFile.name;
  editNameInput.classList.remove('hidden');

  viewTagBadge.classList.add('hidden');
  editTagInput.value = currentFile.tag || 'NOTE';
  editTagInput.classList.remove('hidden');

  viewContent.classList.add('hidden');
  editContentInput.value = currentFile.content;
  editContentInput.classList.remove('hidden');
  editContentInput.focus();

  toggleEditBtn.textContent = 'Cancel';
  saveEditBtn.classList.remove('hidden');
}

toggleEditBtn.addEventListener('click', () => {
  if (isEditing) openModalInViewMode(currentFile);
  else switchToEditMode();
});

editContentInput.addEventListener('input', () => {
  modalStats.textContent = getStatsText(editContentInput.value);
});

saveEditBtn.addEventListener('click', async () => {
  if (!currentFile) return;
  const name = editNameInput.value.trim();
  if (!name) { showToast('Name cannot be empty'); return; }
  try {
    const res = await putFile(currentFile._id, {
      name,
      content: editContentInput.value,
      tag: editTagInput.value.trim().toUpperCase() || 'NOTE',
    });
    if (!res.ok) throw new Error();
    currentFile = await res.json();
    openModalInViewMode(currentFile);
    showToast('Saved');
    loadFiles();
  } catch {
    showToast('Update failed');
  }
});

$('modalCopyBtn').addEventListener('click', () => {
  copyToClipboard(isEditing ? editContentInput.value : (currentFile?.content || ''));
});

$('downloadBtn').addEventListener('click', () => {
  if (!currentFile) return;
  const name = isEditing ? editNameInput.value : currentFile.name;
  const content = isEditing ? editContentInput.value : currentFile.content;
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name || 'file.txt';
  a.click();
  URL.revokeObjectURL(url);
});

function closeView() {
  closeOv(viewModal);
  currentFile = null;
  isEditing = false;
}
$('closeModal').addEventListener('click', closeView);
$('viewMenuBtn').addEventListener('click', () => {
  if (!currentFile) return;
  const id = currentFile._id;
  closeView(); // the menu acts on the saved note
  openActions(id);
});

// ---------- Backdrop tap + keyboard ----------
[newSheet, actionSheet, renameSheet].forEach((ov) => {
  ov.addEventListener('click', (e) => { if (e.target === ov) closeOv(ov); });
});
viewModal.addEventListener('click', (e) => { if (e.target === viewModal) closeView(); });

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!renameSheet.classList.contains('hidden')) closeOv(renameSheet);
    else if (!actionSheet.classList.contains('hidden')) closeOv(actionSheet);
    else if (!newSheet.classList.contains('hidden')) closeOv(newSheet);
    else if (!viewModal.classList.contains('hidden')) closeView();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    if (!viewModal.classList.contains('hidden') && isEditing) {
      e.preventDefault();
      saveEditBtn.click();
    } else if (!newSheet.classList.contains('hidden')) {
      e.preventDefault();
      saveBtn.click();
    }
  }
});

// ---------- Liquid motion ----------
// Pause looping animations when the tab is hidden (saves battery)
document.addEventListener('visibilitychange', () => {
  document.documentElement.style.setProperty(
    '--anim-state',
    document.hidden ? 'paused' : 'running'
  );
});

// Liquid ripple on the + button
fab.addEventListener('pointerdown', (e) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rect = fab.getBoundingClientRect();
  const ripple = document.createElement('span');
  ripple.className = 'ripple';
  ripple.style.left = `${e.clientX - rect.left}px`;
  ripple.style.top = `${e.clientY - rect.top}px`;
  fab.appendChild(ripple);
  ripple.addEventListener('animationend', () => ripple.remove());
});

// Start last, once everything above is defined
if (token) showApp(); else showLogin();
