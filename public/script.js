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
  appScreen.classList.add('hidden');
  loginScreen.classList.remove('hidden');
}
if (token) showApp(); else showLogin();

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
fab.addEventListener('click', () => {
  saveMsg.textContent = '';
  openOv(newSheet);
});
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
async function loadFiles() {
  try {
    const res = await authFetch(`${API}/files`);
    allFiles = await res.json();
    fileCount.textContent = `${allFiles.length} ${allFiles.length === 1 ? 'file' : 'files'}`;
    filterAndRender();
  } catch {
    /* handled in authFetch */
  }
}

function filterAndRender() {
  const q = searchInput.value.trim().toLowerCase();
  clearSearchBtn.classList.toggle('hidden', !q);
  const filtered = allFiles.filter((f) => {
    return f.name.toLowerCase().includes(q) ||
      (f.tag || '').toLowerCase().includes(q.replace('#', ''));
  });
  renderFiles(filtered);
}
searchInput.addEventListener('input', filterAndRender);
clearSearchBtn.addEventListener('click', () => {
  searchInput.value = '';
  filterAndRender();
});

const COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';

function renderFiles(files) {
  fileList.innerHTML = '';
  if (files.length === 0) {
    fileList.innerHTML = '<div class="empty">No files yet.<br>Tap + to add one.</div>';
    return;
  }
  files.forEach((file) => {
    const date = new Date(file.updatedAt || file.createdAt).toLocaleString([], {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    });
    const card = document.createElement('article');
    card.className = 'card' + (file.pinned ? ' pinned' : '');
    card.innerHTML = `
      <div class="card-main" data-act="open" data-id="${file._id}">
        <div class="card-title">${escapeHtml(file.name)}</div>
        <div class="card-meta">
          <span class="tag">${escapeHtml(file.tag || 'NOTE')}</span>
          <span>${date}</span>
        </div>
      </div>
      <div class="card-actions">
        <button class="icon-btn" data-act="copy" data-id="${file._id}" aria-label="Copy text">${COPY_ICON}</button>
        <button class="icon-btn" data-act="menu" data-id="${file._id}" aria-label="More">⋯</button>
      </div>`;
    fileList.appendChild(card);
  });
}

fileList.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const id = el.dataset.id;
  const act = el.dataset.act;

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