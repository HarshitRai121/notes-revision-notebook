/* ============================================================
   Notebook App — Quill + Highlight.js, Vanilla JS, LocalStorage
   ============================================================ */

const NOTES_KEY = 'notebook_notes_v1';
const THEME_KEY = 'notebook_theme_v1';

const body = document.body;
const themeToggleBtn = document.getElementById('themeToggle');
const toggleEditorBtn = document.getElementById('toggleEditorBtn');
const fullScreenBtn = document.getElementById('fullScreenBtn');
const exitFullScreenBtn = document.getElementById('exitFullScreenBtn');
const newNoteBtn = document.getElementById('newNoteBtn');
const notesListEl = document.getElementById('notesList');
const searchInput = document.getElementById('searchInput');
const titleInput = document.getElementById('noteTitle');
const saveBtn = document.getElementById('saveBtn');
const previewEl = document.getElementById('preview');

const hljsLight = document.getElementById('hljs-theme-light');
const hljsDark = document.getElementById('hljs-theme-dark');

// ---------------------
// Theme
// ---------------------
(function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || 'light';
  setTheme(saved);
})();

function setTheme(mode) {
  const isDark = mode === 'dark';
  body.setAttribute('data-theme', isDark ? 'dark' : 'light');
  hljsLight.disabled = isDark;
  hljsDark.disabled = !isDark;
  localStorage.setItem(THEME_KEY, mode);
  themeToggleBtn.innerHTML = isDark
    ? '<i class="fa-solid fa-sun"></i>'
    : '<i class="fa-solid fa-moon"></i>';
}

themeToggleBtn.addEventListener('click', () => {
  const current = body.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  setTheme(current === 'dark' ? 'light' : 'dark');
});

// ---------------------
// Initialize Quill
// ---------------------
const quill = new Quill('#editor', {
  theme: 'snow',
  modules: {
    syntax: true,
    toolbar: '#toolbar'
  },
  placeholder: 'Write your note here… Tip: Use the </> button for code blocks.'
});

// Hidden Quill for Delta->HTML conversion
const tempContainer = document.createElement('div');
tempContainer.style.position = 'fixed';
tempContainer.style.left = '-99999px';
tempContainer.style.top = '0';
document.body.appendChild(tempContainer);
const tempQuill = new Quill(tempContainer, { theme: 'snow', readOnly: true });

// ---------------------
// Storage helpers
// ---------------------
function loadNotes() {
  try {
    return JSON.parse(localStorage.getItem(NOTES_KEY)) || [];
  } catch {
    return [];
  }
}
function saveNotes(notes) {
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
}
function upsertNote(note) {
  const notes = loadNotes();
  const idx = notes.findIndex(n => n.id === note.id);
  if (idx >= 0) notes[idx] = note; else notes.unshift(note);
  saveNotes(notes);
  renderNotesList();
}
function deleteNote(id) {
  const notes = loadNotes().filter(n => n.id !== id);
  saveNotes(notes);
  renderNotesList();
  if (previewEl.dataset.noteId === String(id)) showEmptyPreview();
}

// ---------------------
// UI: Notes list
// ---------------------
function formatDate(ts) {
  const d = new Date(ts);
  return d.toLocaleString();
}

function renderNotesList(filter = '') {
  const q = filter.trim().toLowerCase();
  const notes = loadNotes();
  const filtered = q
    ? notes.filter(n => (n.title || '').toLowerCase().includes(q) || (n.plainText || '').includes(q))
    : notes;

  notesListEl.innerHTML = '';

  if (filtered.length === 0) {
    notesListEl.innerHTML = `<li style="cursor:default"><div class="note-title" style="opacity:.7">No notes found.</div></li>`;
    return;
  }

  filtered.forEach(note => {
    const li = document.createElement('li');
    const info = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'note-title';
    title.textContent = note.title || '(Untitled)';
    const meta = document.createElement('div');
    meta.className = 'note-meta';
    meta.textContent = `Updated: ${formatDate(note.updatedAt)}`;

    info.appendChild(title);
    info.appendChild(meta);

    const delBtn = document.createElement('button');
    delBtn.className = 'delete-btn';
    delBtn.title = 'Delete note';
    delBtn.innerHTML = '<i class="fa-regular fa-trash-can"></i>';
    delBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (confirm('Delete this note?')) deleteNote(note.id);
    });

    li.appendChild(info);
    li.appendChild(delBtn);

    // Click loads preview only
    li.addEventListener('click', () => {
      displayNote(note);
      previewEl.insertAdjacentHTML('beforeend',
        `<div style="margin-top:20px;">
          <button id="editNoteBtn" class="primary-btn"><i class="fa-solid fa-pen"></i> Edit This Note</button>
        </div>`
      );
      document.getElementById('editNoteBtn').addEventListener('click', () => {
        titleInput.value = note.title || '';
        quill.setContents(note.delta);
        document.body.classList.remove('editor-hidden');
      });
    });

    notesListEl.appendChild(li);
  });
}

// ---------------------
// Preview rendering
// ---------------------
function showEmptyPreview() {
  previewEl.dataset.noteId = '';
  previewEl.innerHTML = `
    <div class="empty-state">
      <i class="fa-regular fa-note-sticky"></i>
      <p>Select a note from the left to preview it, or write a new one.</p>
    </div>
  `;
}

function displayNote(note) {
  previewEl.dataset.noteId = String(note.id);
  tempQuill.setContents(note.delta);
  const html = tempQuill.root.innerHTML;
  previewEl.innerHTML = html;
  applySyntaxHighlighting(previewEl);
}

function applySyntaxHighlighting(container) {
  const preBlocks = container.querySelectorAll('pre.ql-syntax, pre:not(.ql-syntax) code');
  preBlocks.forEach(pre => {
    if (pre.matches('pre.ql-syntax')) {
      const code = document.createElement('code');
      code.textContent = pre.textContent;
      pre.textContent = '';
      pre.appendChild(code);
      hljs.highlightElement(code);
    } else if (pre.matches('pre:not(.ql-syntax) code')) {
      hljs.highlightElement(pre);
    }
  });
}

// ---------------------
// Actions
// ---------------------
saveBtn.addEventListener('click', () => {
  const title = titleInput.value.trim();
  const delta = quill.getContents();
  const plainText = quill.getText().toLowerCase();

  if (!title && plainText.trim() === '') {
    alert('Cannot save an empty note. Please add a title or some content.');
    return;
  }

  const now = Date.now();
  const existingId = previewEl.dataset.noteId ? Number(previewEl.dataset.noteId) : null;

  const note = {
    id: existingId || now,
    title: title || '(Untitled)',
    delta,
    plainText,
    createdAt: existingId ? (loadNotes().find(n => n.id === existingId)?.createdAt || now) : now,
    updatedAt: now
  };

  upsertNote(note);
  displayNote(note);
  alert('Note saved!');
});

newNoteBtn.addEventListener('click', () => {
  titleInput.value = '';
  quill.setContents([]);
  showEmptyPreview();
});

searchInput.addEventListener('input', e => {
  renderNotesList(e.target.value);
});

// Editor toggle
toggleEditorBtn.addEventListener('click', () => {
  document.body.classList.toggle('editor-hidden');
});

// Fullscreen controls
fullScreenBtn.addEventListener('click', () => {
  document.body.classList.add('fullscreen-preview');
});
exitFullScreenBtn.addEventListener('click', () => {
  document.body.classList.remove('fullscreen-preview');
});

// ---------------------
// Boot
// ---------------------
renderNotesList();

if (loadNotes().length === 0) {
  titleInput.value = 'Sample Note';
  const starter = [
    { insert: 'Welcome to your Notebook!\n', attributes: { header: 2 } },
    { insert: 'You can write text, add code blocks, and switch between light and dark mode.\n\n' },
    { insert: '#include <iostream>\nint main() { std::cout << "Hello World"; }\n', attributes: { 'code-block': true } }
  ];
  quill.setContents(starter);
}
