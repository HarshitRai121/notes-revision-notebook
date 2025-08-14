/* ============================================================
   Notebook App — Quill + Highlight.js, Vanilla JS, LocalStorage
   ============================================================

   STORAGE MODEL
   -------------
   We persist notes to LocalStorage under the key NOTES_KEY as an array
   of objects: { id, title, delta, plainText, createdAt, updatedAt }

   - delta: The Quill Delta object from editor.getContents().
            This preserves all rich formatting (including code blocks).
   - plainText: Lowercased plain text (editor.getText()) to speed up search.

   DISPLAY / PREVIEW
   -----------------
   To render a saved note, we convert its Delta back into HTML. We do this
   by creating a hidden, offscreen Quill instance only for conversion:
     tempQuill.setContents(delta);
     const html = tempQuill.root.innerHTML;

   Then we inject that HTML into the preview panel and run Highlight.js
   over any code blocks to apply syntax highlighting.

   NOTE: Quill code blocks are <pre class="ql-syntax"> with text content.
   Highlight.js expects <pre><code>...</code></pre>. We wrap those blocks
   on-the-fly so Highlight.js can reliably highlight them.
   ============================================================ */

const NOTES_KEY = 'notebook_notes_v1';
const THEME_KEY = 'notebook_theme_v1';

const body = document.body;
const themeToggleBtn = document.getElementById('themeToggle');
const newNoteBtn = document.getElementById('newNoteBtn');
const notesListEl = document.getElementById('notesList');
const searchInput = document.getElementById('searchInput');
const titleInput = document.getElementById('noteTitle');
const saveBtn = document.getElementById('saveBtn');
const previewEl = document.getElementById('preview');

const hljsLight = document.getElementById('hljs-theme-light');
const hljsDark = document.getElementById('hljs-theme-dark');

// ---------------------
// Initialize Theme
// ---------------------
(function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || 'light';
  setTheme(saved);
})();

function setTheme(mode) {
  const isDark = mode === 'dark';
  body.setAttribute('data-theme', isDark ? 'dark' : 'light');

  // Toggle Highlight.js css to fit theme
  hljsLight.disabled = isDark;
  hljsDark.disabled = !isDark;

  localStorage.setItem(THEME_KEY, mode);

  // Update header icon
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
    // syntax: true uses Highlight.js in the editor for code blocks
    syntax: true,
    toolbar: '#toolbar'
  },
  placeholder: 'Write your note here… Tip: Use the </> button for code blocks.'
});

// Hidden Quill instance for Delta -> HTML conversion (not visible to users)
const tempContainer = document.createElement('div');
tempContainer.style.position = 'fixed';
tempContainer.style.left = '-99999px';
tempContainer.style.top = '0';
document.body.appendChild(tempContainer);
const tempQuill = new Quill(tempContainer, { theme: 'snow', readOnly: true });

// ---------------------
// LocalStorage helpers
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
  // If the preview is showing the deleted note, clear it
  const currentPreviewId = previewEl.dataset.noteId;
  if (currentPreviewId === String(id)) showEmptyPreview();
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

  // Basic search on title or plain text
  const filtered = q
    ? notes.filter(n => (n.title || '').toLowerCase().includes(q) || (n.plainText || '').includes(q))
    : notes;

  notesListEl.innerHTML = '';

  if (filtered.length === 0) {
    const li = document.createElement('li');
    li.style.cursor = 'default';
    li.innerHTML = `<div class="note-title" style="opacity:.7">No notes found.</div>`;
    notesListEl.appendChild(li);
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

    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('Delete this note?')) deleteNote(note.id);
    });

    li.appendChild(info);
    li.appendChild(delBtn);

    li.addEventListener('click', () => {
      displayNote(note);
      // Load into editor for further edits
      titleInput.value = note.title || '';
      quill.setContents(note.delta);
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

/**
 * Convert a Delta to HTML by using a hidden Quill instance.
 * Then inject into the preview and run syntax highlighting.
 */
function displayNote(note) {
  previewEl.dataset.noteId = String(note.id);

  // 1) Convert Delta -> HTML
  tempQuill.setContents(note.delta);
  const html = tempQuill.root.innerHTML;

  // 2) Inject into preview
  previewEl.innerHTML = html;

  // 3) Normalize code blocks for highlight.js and apply highlighting
  applySyntaxHighlighting(previewEl);
}

/**
 * Quill code blocks are <pre class="ql-syntax"> with raw text inside.
 * For Highlight.js we wrap them into <pre><code>...</code></pre> if needed,
 * then call hljs.highlightElement for each.
 */
function applySyntaxHighlighting(container) {
  // Wrap <pre class="ql-syntax"> nodes in <code> if not already
  const preBlocks = container.querySelectorAll('pre.ql-syntax, pre:not(.ql-syntax) code');
  preBlocks.forEach(pre => {
    if (pre.matches('pre.ql-syntax')) {
      const code = document.createElement('code');
      code.textContent = pre.textContent; // preserve text
      pre.textContent = '';
      pre.appendChild(code);
      // let HLJS manage classes (no language enforced)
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
  const delta = quill.getContents();      // <— precise Quill Delta (preserves formatting)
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
    delta: delta,           // Stored as Delta object in LocalStorage
    plainText,              // For search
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

searchInput.addEventListener('input', (e) => {
  renderNotesList(e.target.value);
});

// ---------------------
// Boot
// ---------------------
renderNotesList();
// Provide a gentle starter template for your DSA sample if user is new
if (loadNotes().length === 0) {
  titleInput.value = 'DSA Practice Session 11: "Unique Paths" - Ideal Solution & Deep Dive';
  const starter = [
    { insert: 'Problem Statement:\n', attributes: { header: 2 } },
    { insert: 'A robot is located at the top-left corner of a m x n grid...' + '\n\n' },
    { insert: 'Examples:\n', attributes: { bold: true } },
    { insert: 'Input: m = 3, n = 7\nOutput: 28\nInput: m = 3, n = 2\nOutput: 3\n\n' },
    { insert: 'Explanation:\n', attributes: { italic: true } },
    { insert: 'Right -> Down -> Down\nDown -> Down -> Right\nDown -> Right -> Down\n\n' },
    { insert: 'Constraints:\n\n1 ≤ m, n ≤ 100\n\n' },
    { insert: '1. Initial Thought Process (Towards Dynamic Programming)\n', attributes: { header: 2 } },
    { insert: 'Recursive Thinking (Brute-Force):\n', attributes: { bold: true } },
    { insert: 'Let paths(row, col) be the number of unique paths...' + '\n\n' },
    { insert: 'Tabulation (Bottom-Up DP):\n', attributes: { bold: true } },
    { insert: 'This is the ideal approach...' + '\n\n' },
    { insert: '2. Ideal Solution: Tabulation (Bottom-Up DP) (C++ Example)\n', attributes: { header: 2 } },
    { insert: '\n' },
    // Code block:
    { insert: '#include <vector>\n\nint uniquePaths(int m, int n) {\n  if (m == 1 || n == 1) return 1;\n  std::vector<std::vector<int>> dp(m, std::vector<int>(n, 0));\n  for (int j = 0; j < n; ++j) dp[0][j] = 1;\n  for (int i = 0; i < m; ++i) dp[i][0] = 1;\n  for (int i = 1; i < m; ++i)\n    for (int j = 1; j < n; ++j)\n      dp[i][j] = dp[i-1][j] + dp[i][j-1];\n  return dp[m-1][n-1];\n}\n', attributes: { 'code-block': true } },
    { insert: '\n3. Explanation of Ideal Solution (DP Tabulation)\n', attributes: { header: 2 } },
    { insert: 'Algorithm Description: The number of ways to reach (i, j) = dp[i-1][j] + dp[i][j-1].\nTime: O(m*n), Space: O(m*n).\n' }
  ];
  quill.setContents(starter);
}

/* End of script */
