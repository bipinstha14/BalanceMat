'use strict';

const SUPABASE =
  'https://zdqkzhvzzvjusoeohaxi.supabase.co';

const KEY =
  'sb_publishable_dKcu3ASNkjV7QZTgouSOQA_WNbPkUSQ';

const API =
  'https://balancemat-vdr.balancebm.workers.dev';

const PDF_BASE =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';

const $ = id => document.getElementById(id);

let session = null;
let path = '';
let entries = [];
let generation = 0;
let requestId = 0;

let pdfDoc = null;
let loadingTask = null;
let renderTask = null;
let pdfLibrary = null;
let pageNumber = 1;
let scale = 1;
let renderVersion = 0;

const status = message => {
  $('status').textContent = message;
};

// Load PDF.js when required.

async function loadPDFLibrary() {
  if (!pdfLibrary) {
    pdfLibrary = await import(PDF_BASE + 'pdf.min.mjs');

    pdfLibrary.GlobalWorkerOptions.workerSrc =
      PDF_BASE + 'pdf.worker.min.mjs';
  }

  return pdfLibrary;
}

// Close and clear PDF preview.

function closePreview() {
  renderVersion++;

  if (renderTask) {
    renderTask.cancel();
    renderTask = null;
  }

  if (loadingTask) {
    loadingTask.destroy().catch(() => {});
    loadingTask = null;
  }

  pdfDoc = null;
  pageNumber = 1;
  scale = 1;

  const canvas = $('pdfCanvas');

  canvas.width = 0;
  canvas.height = 0;

  $('preview').hidden = true;
  $('previewTitle').textContent = '';
}

// Reset session and interface.

function reset() {
  generation++;
  requestId++;

  session = null;
  entries = [];
  path = '';

  closePreview();

  $('entries').replaceChildren();
  $('identity').textContent = '';
  $('crumb').replaceChildren();
  $('search').value = '';
  $('room').hidden = true;
  $('login').hidden = false;
  $('password').value = '';
}

// Authenticated Cloudflare API request.

async function api(endpoint, p) {
  if (!session) {
    throw Error('Please sign in.');
  }

  const currentGeneration = generation;

  const r = await fetch(
    `${API}/${endpoint}?${new URLSearchParams({path: p})}`,
    {
      headers: {
        Authorization: `Bearer ${session.access_token}`
      },
      cache: 'no-store'
    }
  );

  if (r.status === 401) {
    if (currentGeneration === generation) {
      reset();
    }

    throw Error('Session expired. Please sign in again.');
  }

  if (!r.ok) {
    const e = await r.json().catch(() => ({}));

    throw Error(
      e.error || 'Document request failed.'
    );
  }

  return r;
}

// Create interface buttons.

function button(label, fn, cls = 'secondary') {
  const b = document.createElement('button');

  b.type = 'button';
  b.textContent = label;
  b.className = cls;
  b.onclick = fn;

  return b;
}

// Display Dropbox folders and documents.

function render() {
  const q = $('search').value.toLowerCase();

  $('entries').replaceChildren();

  const visible = entries.filter(
    e => e.name.toLowerCase().includes(q)
  );

  for (const e of visible) {

    if (e.type === 'folder') {

      const b = button(
        '',
        () => browse(e.path),
        'folder'
      );

      const icon = document.createElement('span');

      icon.className = 'symbol';
      icon.textContent = '📁';

      b.append(
        icon,
        document.createTextNode(e.name)
      );

      $('entries').append(b);

    } else if (e.type === 'file') {

      const card = document.createElement('article');
      card.className = 'entry';

      const title = document.createElement('strong');
      title.textContent = e.name;

      const actions = document.createElement('div');
      actions.className = 'actions';

      if (e.name.toLowerCase().endsWith('.pdf')) {
        actions.append(
          button('Preview', () => file(e, true))
        );
      }

      actions.append(
        button('Download', () => file(e, false))
      );

      card.append(title, actions);

      $('entries').append(card);
    }
  }

  if (!visible.length) {
    $('entries').textContent =
      'No matching documents in this folder.';
  }
}

// Folder navigation breadcrumbs.

function crumbs() {
  const nav = $('crumb');

  nav.replaceChildren(
    button('Data Room', () => browse(''))
  );

  let p = '';

  for (const part of path.split('/').filter(Boolean)) {

    p += '/' + part;

    const target = p;

    nav.append(
      document.createTextNode(' / '),
      button(part, () => browse(target))
    );
  }
}

// Retrieve Dropbox folder contents.

async function browse(p) {
  const g = generation;
  const id = ++requestId;

  closePreview();

  status('Loading documents…');

  try {
    const r = await api('folders', p);
    const data = await r.json();

    if (g !== generation || id !== requestId) {
      return;
    }

    path = p;

    entries = data.entries.sort(
      (a, b) =>
        Number(b.type === 'folder') -
        Number(a.type === 'folder') ||
        a.name.localeCompare(b.name)
    );

    $('search').value = '';

    crumbs();
    render();

    status('');

  } catch (e) {
    if ((g === generation && id === requestId) || !session) {
      status(e.message);
    }
  }
}

// Render PDF page using PDF.js.

async function renderPage() {
  if (!pdfDoc) return;

  const version = ++renderVersion;
  const doc = pdfDoc;
  const number = pageNumber;

  if (renderTask) {
    const previous = renderTask;
    previous.cancel();
    await previous.promise.catch(() => {});
  }

  try {
    const page = await doc.getPage(number);

    if (version !== renderVersion || doc !== pdfDoc) {
      return;
    }

    const canvas = $('pdfCanvas');
    const context = canvas.getContext('2d');

    const baseViewport = page.getViewport({scale: 1});

    const availableWidth = Math.max(
      200,
      $('pdfContainer').clientWidth - 40
    );

    const fitScale = availableWidth / baseViewport.width;

    const viewport = page.getViewport({
      scale: fitScale * scale
    });

    const pixelRatio = Math.min(
      window.devicePixelRatio || 1,
      2
    );

    canvas.width = Math.ceil(viewport.width * pixelRatio);
    canvas.height = Math.ceil(viewport.height * pixelRatio);

    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;

    const task = page.render({
      canvasContext: context,
      viewport: viewport,
      transform: [
        pixelRatio, 0, 0, pixelRatio, 0, 0
      ]
    });

    renderTask = task;

    await task.promise;

    if (version !== renderVersion || doc !== pdfDoc) {
      return;
    }

    renderTask = null;

    $('pageInfo').textContent =
      `Page ${number} of ${doc.numPages}`;

    $('zoomInfo').textContent =
      `${Math.round(scale * 100)}%`;

    $('prevPage').disabled = number <= 1;
    $('nextPage').disabled = number >= doc.numPages;

    $('zoomOut').disabled = scale <= 0.5;
    $('zoomIn').disabled = scale >= 3;

    status('');

  } catch (e) {
    if (
      version === renderVersion &&
      e.name !== 'RenderingCancelledException'
    ) {
      status('Unable to render PDF: ' + e.message);
    }
  }
}

// Preview or download a document securely.

async function file(e, preview) {
  const g = generation;
  const id = ++requestId;

  closePreview();

  status('Retrieving document…');

  try {
    const r = await api(
      preview ? 'preview' : 'download',
      e.path
    );

    if (preview) {

      const bytes = await r.arrayBuffer();

      if (g !== generation || id !== requestId) {
        return;
      }

      status('Preparing PDF preview…');

      const pdfjs = await loadPDFLibrary();

      if (g !== generation || id !== requestId) {
        return;
      }

      const task = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        isEvalSupported: false,
        enableXfa: false
      });

      loadingTask = task;

      const doc = await task.promise;

      if (g !== generation || id !== requestId) {
        await task.destroy().catch(() => {});
        return;
      }

      pdfDoc = doc;
      pageNumber = 1;
      scale = 1;

      $('previewTitle').textContent = e.name;
      $('preview').hidden = false;

      await renderPage();

      if (g === generation && id === requestId) {
        $('preview').scrollIntoView({
          behavior: 'smooth'
        });
      }

    } else {

      const blob = await r.blob();

      if (g !== generation || id !== requestId) {
        return;
      }

      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');

      a.href = u;
      a.download = e.name;

      document.body.append(a);

      a.click();
      a.remove();

      setTimeout(
        () => URL.revokeObjectURL(u),
        30000
      );

      status('');
    }

  } catch (e) {
    if ((g === generation && id === requestId) || !session) {
      status(e.message);
    }
  }
}

// Supabase secure login.

$('form').onsubmit = async e => {
  e.preventDefault();

  $('signin').disabled = true;

  status('Signing in…');

  try {
    const r = await fetch(
      `${SUPABASE}/auth/v1/token?grant_type=password`,
      {
        method: 'POST',

        headers: {
          apikey: KEY,
          'Content-Type': 'application/json'
        },

        body: JSON.stringify({
          email: $('email').value,
          password: $('password').value
        })
      }
    );

    const data = await r.json();

   if (!r.ok || !data.access_token) {
  if (r.status === 400 || r.status === 401) {
    status('');
    $('password').value = '';
    $('accessPopup').showModal();
    return;
  }

  throw Error('Sign-in is temporarily unavailable. Please try again.');
}

    session = data;
    generation++;

    $('password').value = '';

    $('identity').textContent =
      data.user?.email || '';

    $('login').hidden = true;
    $('room').hidden = false;

    await browse('');

  } catch (e) {
    status(e.message);

  } finally {
    $('signin').disabled = false;
  }
};

// Secure logout.

$('logout').onclick = async () => {
  const token = session?.access_token;

  reset();

  status('Signed out on this page.');

  if (token) {
    try {
      const r = await fetch(
        `${SUPABASE}/auth/v1/logout?scope=local`,
        {
          method: 'POST',
          headers: {
            apikey: KEY,
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (!r.ok) throw Error();

    } catch {
      status(
        'Signed out locally; server logout could not be confirmed.'
      );
    }
  }
};

// Folder search and refresh.

$('search').oninput = render;

$('refresh').onclick = () => browse(path);

// Close PDF preview.

$('closePreview').onclick = () => {
  requestId++;
  closePreview();
  status('');
};

// PDF page navigation.

$('prevPage').onclick = () => {
  if (pdfDoc && pageNumber > 1) {
    pageNumber--;
    renderPage();
  }
};

$('nextPage').onclick = () => {
  if (pdfDoc && pageNumber < pdfDoc.numPages) {
    pageNumber++;
    renderPage();
  }
};

// PDF zoom controls.

$('zoomIn').onclick = () => {
  if (!pdfDoc) return;

  scale = Math.min(3, scale + 0.25);

  renderPage();
};

$('zoomOut').onclick = () => {
  if (!pdfDoc) return;

  scale = Math.max(0.5, scale - 0.25);

  renderPage();
};

// Back: close preview, then go up one folder, then previous page.
$('back').onclick = () => {
  if (session && !$('preview').hidden) { $('closePreview').click(); }
  else if (session && path) { browse(path.slice(0, path.lastIndexOf('/'))); }
  else if (history.length > 1) { history.back(); }
  else { location.href = location.protocol === 'file:' ? '../index.html' : '../'; }
};
