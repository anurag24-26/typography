const API = '/api';
let token = localStorage.getItem('token') || null;
let allFiles = [];
let currentFile = null;
let isEditing = false;

// DOM Elements
const loginScreen = document.getElementById('loginScreen');
const appScreen = document.getElementById('appScreen');
const passwordInput = document.getElementById('passwordInput');
const loginBtn = document.getElementById('loginBtn');
const loginError = document.getElementById('loginError');
const logoutBtn = document.getElementById('logoutBtn');
const toast = document.getElementById('toast');

// Create Form Elements
const fileName = document.getElementById('fileName');
const fileTag = document.getElementById('fileTag');
const fileContent = document.getElementById('fileContent');
const filePinned = document.getElementById('filePinned');
const createStats = document.getElementById('createStats');
const saveBtn = document.getElementById('saveBtn');
const saveMsg = document.getElementById('saveMsg');
const pasteClipboardBtn = document.getElementById('pasteClipboardBtn');
const uploadFileInput = document.getElementById('uploadFileInput');

// List & Search Elements
const fileList = document.getElementById('fileList');
const fileCountBadge = document.getElementById('fileCountBadge');
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');

// Modal Elements
const viewModal = document.getElementById('viewModal');
const modalModeBadge = document.getElementById('modalModeBadge');
const viewName = document.getElementById('viewName');
const editNameInput = document.getElementById('editNameInput');
const viewTagBadge = document.getElementById('viewTagBadge');
const editTagInput = document.getElementById('editTagInput');
const modalStats = document.getElementById('modalStats');
const viewContent = document.getElementById('viewContent');
const editContentInput = document.getElementById('editContentInput');
const closeModal = document.getElementById('closeModal');
const modalCopyBtn = document.getElementById('modalCopyBtn');
const downloadBtn = document.getElementById('downloadBtn');
const toggleEditBtn = document.getElementById('toggleEditBtn');
const saveEditBtn = document.getElementById('saveEditBtn');

// ---- Helpers ----
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add('hidden'), 2200);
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
    showToast('✓ COPIED TO CLIPBOARD');
  } catch {
    // Fallback for older browsers/non-HTTPS
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('✓ COPIED TO CLIPBOARD');
  }
}

// ---- Auth & Navigation ----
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
  const password = passwordInput.value;
  try {
    const res = await fetch(`${API}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    if (!res.ok) {
      loginError.textContent = '! ' + (data.error || 'LOGIN FAILED').toUpperCase();
      return;
    }
    token = data.token;
    localStorage.setItem('token', token);
    passwordInput.value = '';
    showApp();
  } catch {
    loginError.textContent = '! COULD NOT REACH SERVER';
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
  options.headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${token}`,
  };
  const res = await fetch(url, options);
  if (res.status === 401) {
    token = null;
    localStorage.removeItem('token');
    showLogin();
    throw new Error('Unauthorized');
  }
  return res;
}

// ---- Create Entry Features ----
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
    showToast('✓ PASTED FROM CLIPBOARD');
  } catch {
    showToast('! CLIPBOARD PERMISSION DENIED');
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
    showToast(`✓ LOADED ${file.name.toUpperCase()}`);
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
    saveMsg.textContent = '! FILENAME + CONTENT REQUIRED';
    return;
  }

  try {
    const res = await authFetch(`${API}/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, content, tag, pinned }),
    });
    if (!res.ok) throw new Error('Save failed');

    fileName.value = '';
    fileTag.value = '';
    fileContent.value = '';
    filePinned.checked = false;
    createStats.textContent = '0 chars | 0 lines';
    showToast('✓ SAVED TO CLOUD');
    loadFiles();
  } catch {
    saveMsg.textContent = '! ERROR SAVING FILE';
  }
});

// ---- Load, Search & Render Files ----
async function loadFiles() {
  try {
    const res = await authFetch(`${API}/files`);
    allFiles = await res.json();
    fileCountBadge.textContent = `${allFiles.length} ${allFiles.length === 1 ? 'FILE' : 'FILES'}`;
    filterAndRender();
  } catch {
    // Handled by authFetch
  }
}

function filterAndRender() {
  const q = searchInput.value.trim().toLowerCase();
  clearSearchBtn.classList.toggle('hidden', !q);

  const filtered = allFiles.filter((f) => {
    const nameMatch = f.name.toLowerCase().includes(q);
    const tagMatch = (f.tag || '').toLowerCase().includes(q.replace('#', ''));
    return nameMatch || tagMatch;
  });

  renderFiles(filtered);
}

searchInput.addEventListener('input', filterAndRender);
clearSearchBtn.addEventListener('click', () => {
  searchInput.value = '';
  filterAndRender();
});

function renderFiles(files) {
  fileList.innerHTML = '';
  if (files.length === 0) {
    fileList.innerHTML = `
      <div class="border-2 border-dashed border-black p-8 text-center mono">
        <p class="font-bold uppercase text-sm">No matching files found</p>
        <p class="text-xs opacity-70 mt-1">Create a new entry on the left or clear search.</p>
      </div>`;
    return;
  }

  files.forEach((file) => {
    const date = new Date(file.updatedAt || file.createdAt).toLocaleString([], {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
    });

    const card = document.createElement('div');
    card.className = `flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-2 border-black px-3.5 py-3 transition ${
      file.pinned ? 'bg-neutral-100 border-l-8' : 'bg-white'
    }`;

    card.innerHTML = `
      <div class="flex items-start gap-3 min-w-0">
        <button
          class="pin-btn mt-0.5 text-xs font-black px-1.5 py-0.5 border border-black ${
            file.pinned ? 'bg-black text-white' : 'bg-white text-black opacity-40 hover:opacity-100'
          }"
          title="${file.pinned ? 'Unpin' : 'Pin to top'}"
          data-id="${file._id}"
          data-pinned="${file.pinned}"
        >
          ★
        </button>
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <p class="text-sm font-black truncate cursor-pointer hover:underline view-trigger" data-id="${file._id}">
              ${escapeHtml(file.name)}
            </p>
            <span class="mono text-[10px] font-bold uppercase px-1.5 py-0.2 border border-black bg-white">
              ${escapeHtml(file.tag || 'NOTE')}
            </span>
          </div>
          <p class="text-[11px] mono opacity-65 mt-0.5">Updated ${date}</p>
        </div>
      </div>

      <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
        <button class="quick-copy-btn mono text-[11px] font-bold uppercase px-2.5 py-1.5 border-2 border-black bg-white text-black hover:bg-black hover:text-white transition" data-id="${file._id}">
          Copy
        </button>
        <button class="view-btn mono text-[11px] font-bold uppercase px-2.5 py-1.5 border-2 border-black bg-white text-black hover:bg-black hover:text-white transition" data-id="${file._id}">
          Open
        </button>
        <button class="delete-btn mono text-[11px] font-bold uppercase px-2.5 py-1.5 border-2 border-black bg-black text-white hover:bg-white hover:text-black transition" data-id="${file._id}">
          Del
        </button>
      </div>
    `;
    fileList.appendChild(card);
  });
}

// ---- List Actions (Quick Copy, Pin, Open, Delete) ----
fileList.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-id]');
  if (!btn) return;
  const id = btn.dataset.id;

  // 1. Quick Copy directly from list
  if (btn.classList.contains('quick-copy-btn')) {
    const origText = btn.textContent;
    btn.textContent = '...';
    try {
      const res = await authFetch(`${API}/files/${id}`);
      const file = await res.json();
      await copyToClipboard(file.content);
    } finally {
      btn.textContent = origText;
    }
    return;
  }

  // 2. Toggle Pin
  if (btn.classList.contains('pin-btn')) {
    const currentlyPinned = btn.dataset.pinned === 'true';
    await authFetch(`${API}/files/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: !currentlyPinned }),
    });
    loadFiles();
    return;
  }

  // 3. Open Modal
  if (btn.classList.contains('view-btn') || btn.classList.contains('view-trigger')) {
    const res = await authFetch(`${API}/files/${id}`);
    currentFile = await res.json();
    openModalInViewMode(currentFile);
    return;
  }

  // 4. Delete
  if (btn.classList.contains('delete-btn')) {
    if (!confirm('Delete this file permanently?')) return;
    await authFetch(`${API}/files/${id}`, { method: 'DELETE' });
    showToast('✓ FILE DELETED');
    loadFiles();
  }
});

// ---- Modal: View & Edit Mode ----
function openModalInViewMode(file) {
  isEditing = false;
  modalModeBadge.textContent = 'VIEW';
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
  toggleEditBtn.textContent = 'Edit File';
  saveEditBtn.classList.add('hidden');

  viewModal.classList.remove('hidden');
}

function switchToEditMode() {
  if (!currentFile) return;
  isEditing = true;
  modalModeBadge.textContent = 'EDITING';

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
  if (isEditing) {
    openModalInViewMode(currentFile);
  } else {
    switchToEditMode();
  }
});

editContentInput.addEventListener('input', () => {
  modalStats.textContent = getStatsText(editContentInput.value);
});

saveEditBtn.addEventListener('click', async () => {
  if (!currentFile) return;
  const updatedName = editNameInput.value.trim();
  const updatedContent = editContentInput.value;
  const updatedTag = editTagInput.value.trim().toUpperCase() || 'NOTE';

  if (!updatedName) {
    showToast('! FILENAME CANNOT BE EMPTY');
    return;
  }

  try {
    const res = await authFetch(`${API}/files/${currentFile._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: updatedName,
        content: updatedContent,
        tag: updatedTag,
      }),
    });
    if (!res.ok) throw new Error();
    currentFile = await res.json();
    openModalInViewMode(currentFile);
    showToast('✓ CHANGES SAVED');
    loadFiles();
  } catch {
    showToast('! FAILED TO UPDATE');
  }
});

modalCopyBtn.addEventListener('click', () => {
  const textToCopy = isEditing ? editContentInput.value : (currentFile?.content || '');
  copyToClipboard(textToCopy);
});

downloadBtn.addEventListener('click', () => {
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

closeModal.addEventListener('click', () => {
  viewModal.classList.add('hidden');
  currentFile = null;
  isEditing = false;
});

// ---- Keyboard Shortcuts ----
document.addEventListener('keydown', (e) => {
  // ESC closes modal
  if (e.key === 'Escape' && !viewModal.classList.contains('hidden')) {
    closeModal.click();
  }
  // Ctrl+S / Cmd+S saves active editor
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    if (!viewModal.classList.contains('hidden') && isEditing) {
      e.preventDefault();
      saveEditBtn.click();
    } else if (document.activeElement === fileContent || document.activeElement === fileName) {
      e.preventDefault();
      saveBtn.click();
    }
  }
});