const $ = id => document.getElementById(id);
const audio = $('audio'), list = $('list');

const songs = [];
const known = new Set();
let order = [];            // orden de reproducción (normal o mezclado)
let current = -1;
let shuffle = false;
let url = null, coverUrl = null;

/* ---------- Etiquetas ID3 (sin librerías) ---------- */
const FRAMES = {
  TIT2:'title', TT2:'title', TPE1:'artist', TP1:'artist', TALB:'album', TAL:'album',
  TCON:'genre', TCO:'genre', TYER:'year', TDRC:'year', TYE:'year',
  TPE2:'albumArtist', TP2:'albumArtist', TCOM:'composer', TCM:'composer',
  TRCK:'track', TRK:'track'
};
const ENCODINGS = ['latin1', 'utf-16le', 'utf-16be', 'utf-8'];

const bytes = async blob => new Uint8Array(await blob.arrayBuffer());
const latin = b => new TextDecoder('latin1').decode(b);
const syncsafe = (b, i) => (b[i] << 21) | (b[i+1] << 14) | (b[i+2] << 7) | b[i+3];
const resync = b => b.filter((v, i) => !(v === 0 && b[i-1] === 255));

function decode(data) {
  let enc = ENCODINGS[data[0]] || 'latin1';
  if (data[0] === 1 && data[1] === 254 && data[2] === 255) enc = 'utf-16be';
  return new TextDecoder(enc).decode(data.subarray(1))
    .split('\0').map(s => s.replace(/\uFEFF/g, '').trim()).filter(Boolean).join(', ');
}

function picture(data, version) {
  let i = 1, type = 'image/jpeg';
  if (version === 2) {
    if (latin(data.subarray(1, 4)) === 'PNG') type = 'image/png';
    i = 4;
  } else {
    const end = data.indexOf(0, 1);
    type = latin(data.subarray(1, end)) || type;
    i = end + 1;
  }
  i++;                                    // tipo de imagen
  if (data[0] === 1 || data[0] === 2) {   // descripción en UTF-16
    while (i < data.length && (data[i] || data[i+1])) i += 2;
    i += 2;
  } else {
    while (i < data.length && data[i]) i++;
    i++;
  }
  return new Blob([data.subarray(i)], { type });
}

async function readTags(file, withCover = false) {
  const tags = {};
  try {
    const head = await bytes(file.slice(0, 10));
    if (latin(head.subarray(0, 3)) === 'ID3') {
      const version = head[3], flags = head[5];
      let body = await bytes(file.slice(10, 10 + syncsafe(head, 6)));
      if (version < 4 && flags & 128) body = resync(body);
      const idLen = version === 2 ? 3 : 4;
      const headLen = version === 2 ? 6 : 10;
      let i = 0;
      if (version > 2 && flags & 64) {    // cabecera extendida
        i = version === 4 ? syncsafe(body, 0)
          : 4 + new DataView(body.buffer, body.byteOffset).getUint32(0);
      }
      while (i + headLen <= body.length && body[i]) {
        const id = latin(body.subarray(i, i + idLen));
        const size = version === 2 ? (body[i+3] << 16) | (body[i+4] << 8) | body[i+5]
          : version === 4 ? syncsafe(body, i + 4)
          : new DataView(body.buffer, body.byteOffset + i + 4).getUint32(0);
        const frameFlags = version === 2 ? 0 : body[i+9];
        let data = body.subarray(i + headLen, i + headLen + size);
        i += headLen + size;
        if (version === 4) {
          if (frameFlags & 1) data = data.subarray(4);
          if (frameFlags & 2 || flags & 128) data = resync(data);
        }
        if (FRAMES[id]) tags[FRAMES[id]] = decode(data);
        else if (withCover && (id === 'APIC' || id === 'PIC')) tags.cover = picture(data, version);
      }
    }
    if (!tags.title && !tags.artist) {    // respaldo ID3v1
      const end = await bytes(file.slice(-128));
      if (latin(end.subarray(0, 3)) === 'TAG') {
        const text = (a, b) => latin(end.subarray(a, b)).split('\0')[0].trim();
        tags.title = text(3, 33);
        tags.artist = text(33, 63);
        tags.album ||= text(63, 93);
        tags.year ||= text(93, 97);
      }
    }
  } catch { /* etiqueta dañada: se usa el nombre del archivo */ }
  return tags;
}

/* ---------- Biblioteca ---------- */
const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const time = s => Number.isFinite(s) ? `${s / 60 | 0}:${String(s % 60 | 0).padStart(2, '0')}` : '0:00';

function el(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function addRow(song, index) {
  const row = el('button', '');
  row.className = 'track';
  row.dataset.i = index;
  const info = el('span', '');
  info.style.minWidth = 0;
  info.append(el('b', song.title), el('small', song.artist));
  row.append(info, el('em', song.album), el('time', ''));
  row.hidden = !song.search.includes(normalize($('search').value));
  song.row = row;
  return row;
}

async function loadFiles(files) {
  const fresh = files.filter(f => {
    const key = `${f.name}|${f.size}|${f.lastModified}`;
    if (!/\.mp3$/i.test(f.name) && f.type !== 'audio/mpeg' || known.has(key)) return false;
    return known.add(key);
  });

  for (let i = 0; i < fresh.length; i += 20) {   // por lotes: no bloquea la página
    $('status').textContent = `Leyendo ${i} de ${fresh.length}…`;
    const batch = await Promise.all(fresh.slice(i, i + 20).map(async file => {
      const t = await readTags(file);
      const song = {
        file,
        title: t.title || file.name.replace(/\.mp3$/i, ''),
        artist: t.artist || 'Artista desconocido',
        album: t.album || 'Álbum desconocido',
        track: parseInt(t.track) || 0,
        genre: t.genre, year: t.year, albumArtist: t.albumArtist, composer: t.composer
      };
      song.search = normalize([song.title, song.artist, song.album, file.name].join(' '));
      return song;
    }));
    const rows = document.createDocumentFragment();
    for (const song of batch) rows.append(addRow(song, songs.push(song) - 1));
    list.append(rows);
  }

  if (fresh.length) {
    applySort();
    buildOrder();
    readDurations();
  }
  $('empty').hidden = songs.length > 0;
  $('status').textContent = `${songs.length} ${songs.length === 1 ? 'canción' : 'canciones'}`
    + (fresh.length ? '' : ' · no había MP3 nuevos');
}

/* ---------- Orden de la lista ---------- */
const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const SORTS = {               // criterios de desempate, en orden
  title: ['title', 'artist'],
  artist: ['artist', 'album', 'track', 'title'],
  album: ['album', 'track', 'title']
};
let view = [];                // índices en el orden en que se ven
let sortBy = 'added', reverse = false;

function compare(a, b) {
  for (const key of SORTS[sortBy] || []) {
    const result = collator.compare(songs[a][key], songs[b][key]);
    if (result) return result;
  }
  return a - b;
}

function applySort() {
  view = songs.map((_, i) => i).sort(compare);
  if (reverse) view.reverse();
  const rows = document.createDocumentFragment();
  for (const i of view) rows.append(songs[i].row);
  list.append(rows);          // solo mueve las filas, no las vuelve a crear
  for (const button of $('sort').children) {
    const active = button.dataset.sort === sortBy;
    button.setAttribute('aria-pressed', active);
    button.dataset.dir = active ? (reverse ? '↓' : '↑') : '';
  }
}

/* ---------- Duraciones ---------- */
// Un solo elemento de audio las lee una por una, en segundo plano
const probe = new Audio();
probe.preload = 'metadata';
let probing = false, probed = 0;

function duration(file) {
  return new Promise(resolve => {
    const src = URL.createObjectURL(file);
    const done = seconds => {
      probe.onloadedmetadata = probe.onerror = null;
      URL.revokeObjectURL(src);
      resolve(seconds);
    };
    probe.onloadedmetadata = () => done(probe.duration);
    probe.onerror = () => done(NaN);
    probe.src = src;
  });
}

function setDuration(song, seconds) {
  song.row.lastChild.textContent = Number.isFinite(seconds) ? time(seconds) : '—';
}

async function readDurations() {
  if (probing) return;
  probing = true;
  while (probed < songs.length) {
    const song = songs[probed++];
    setDuration(song, await duration(song.file));
  }
  probing = false;
}

/* ---------- Color según la portada ---------- */
const canvas = document.createElement('canvas');
canvas.width = canvas.height = 8;
const ctx = canvas.getContext('2d', { willReadFrequently: true });

async function tint(blob, index) {
  const root = document.documentElement.style;
  if (!blob) return;
  try {
    const image = await createImageBitmap(blob);
    if (current !== index) {
      image.close();
      return;
    }
    ctx.drawImage(image, 0, 0, 8, 8);
    image.close();
    const { data } = ctx.getImageData(0, 0, 8, 8);
    let best = 0, rgb = null;
    for (let i = 0; i < data.length; i += 4) {   // el píxel más colorido
      const c = data.subarray(i, i + 3);
      const chroma = Math.max(...c) - Math.min(...c);
      if (chroma > best) { best = chroma; rgb = c; }
    }
    if (best < 40) return;                       // portada gris: color original
    const [r, g, b] = rgb, max = Math.max(r, g, b);
    const h = max === r ? (g - b) / best : max === g ? (b - r) / best + 2 : (r - g) / best + 4;
    root.setProperty('--hue', Math.round((h * 60 + 360) % 360));
    root.setProperty('--sat', '75%');
  } catch { /* imagen no válida */ }
}

/* ---------- Orden y reproducción ---------- */
function buildOrder() {
  order = [...view];
  if (!shuffle) return;
  for (let i = order.length - 1; i > 0; i--) {   // Fisher-Yates
    const j = Math.random() * (i + 1) | 0;
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (current >= 0) {                            // la actual va primero
    order.splice(order.indexOf(current), 1);
    order.unshift(current);
  }
}

async function play(index) {
  const song = songs[index];
  if (!song) return;

  songs[current]?.row.classList.remove('active');
  current = index;
  song.row.classList.add('active');
  song.row.scrollIntoView({ block: 'nearest' });

  // Solo la canción actual ocupa memoria
  URL.revokeObjectURL(url);
  url = URL.createObjectURL(song.file);
  audio.src = url;
  audio.play().catch(e => {
    if (e.name !== 'AbortError') $('status').textContent = `No se pudo reproducir: ${song.file.name}`;
  });

  $('title').textContent = song.title;
  $('artist').textContent = song.artist;
  document.title = `${song.title} — Simple MP3`;

  URL.revokeObjectURL(coverUrl);
  coverUrl = null;
  $('cover').style.backgroundImage = '';
  document.documentElement.style.removeProperty('--hue');
  document.documentElement.style.removeProperty('--sat');
  setMediaMetadata(song);

  const { cover } = await readTags(song.file, true);
  if (current !== index) return;                 // ya se cambió de canción
  coverUrl = cover ? URL.createObjectURL(cover) : null;
  $('cover').style.backgroundImage = coverUrl ? `url("${coverUrl}")` : '';
  setMediaMetadata(song, cover);
  await tint(cover, index);
}

function step(direction) {
  if (!songs.length) return;
  if (current < 0) return play(order[0]);
  let pos = order.indexOf(current) + direction;
  if (shuffle && pos >= order.length) {          // vuelta completa: mezclar de nuevo
    buildOrder();
    pos = 1;
  }
  play(order[(pos + order.length) % order.length]);
}

function toggle() {
  if (current < 0) step(1);
  else if (audio.paused) {
    audio.play().catch(error => {
      if (error.name !== 'AbortError') $('status').textContent = `No se pudo reproducir: ${songs[current].file.name}`;
    });
  }
  else audio.pause();
}

/* ---------- Controles multimedia del sistema ---------- */
const mediaSession = navigator.mediaSession;

function setMediaMetadata(song, cover) {
  if (!mediaSession || typeof MediaMetadata !== 'function') return;
  mediaSession.metadata = song ? new MediaMetadata({
    title: song.title,
    artist: song.artist,
    album: song.album,
    artwork: coverUrl && cover ? [{
      src: coverUrl,
      type: cover.type || 'image/jpeg'
    }] : []
  }) : null;
}

if (mediaSession?.setActionHandler) {
  const actions = {
    play: toggle,
    pause: () => audio.pause(),
    previoustrack: () => $('prev').click(),
    nexttrack: () => step(1),
    seekto: details => {
      if (Number.isFinite(details.seekTime) && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.max(0, Math.min(details.seekTime, audio.duration));
      }
    },
    seekbackward: details => {
      audio.currentTime = Math.max(0, audio.currentTime - (details.seekOffset || 10));
    },
    seekforward: details => {
      if (Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(audio.duration, audio.currentTime + (details.seekOffset || 10));
      }
    }
  };
  for (const [action, handler] of Object.entries(actions)) {
    try {
      mediaSession.setActionHandler(action, handler);
    } catch (error) {
      if (error.name !== 'NotSupportedError' && error.name !== 'TypeError') throw error;
    }
  }
}

/* ---------- Barras ---------- */
const fill = input => input.style.setProperty('--fill', `${input.value / input.max * 100}%`);

/* ---------- Eventos ---------- */
$('addFiles').onclick = () => $('fileInput').click();
$('addFolder').onclick = () => $('folderInput').click();

let queue = Promise.resolve();
for (const input of [$('fileInput'), $('folderInput')]) {
  input.onchange = () => {
    const files = [...input.files];
    input.value = '';
    queue = queue.then(() => loadFiles(files));
  };
}

list.onclick = e => {
  const row = e.target.closest('.track');
  if (!row) return;
  const index = Number(row.dataset.i);
  if (shuffle && index !== current) {            // se inserta justo después de la actual
    order.splice(order.indexOf(index), 1);
    order.splice(order.indexOf(current) + 1, 0, index);
  }
  play(index);
};

$('search').oninput = e => {
  const query = normalize(e.target.value);
  for (const song of songs) song.row.hidden = !song.search.includes(query);
};

$('sort').onclick = e => {
  const key = e.target.dataset.sort;
  if (!key) return;
  reverse = key === sortBy && !reverse;   // segundo clic: invierte
  sortBy = key;
  applySort();
  if (!shuffle) buildOrder();             // se reproduce en el orden visible
  save('sort', sortBy);
  save('reverse', reverse);
};

$('play').onclick = toggle;
$('next').onclick = () => step(1);
$('prev').onclick = () => {
  if (audio.currentTime > 3) audio.currentTime = 0;
  else step(-1);
};

$('shuffle').onclick = () => {
  shuffle = !shuffle;
  $('shuffle').setAttribute('aria-pressed', shuffle);
  buildOrder();
  save('shuffle', shuffle);
};

$('info').onclick = () => {
  const song = songs[current];
  if (!song) return;
  const fields = [
    ['Archivo', song.file.name], ['Título', song.title], ['Artista', song.artist],
    ['Álbum', song.album], ['Género', song.genre], ['Año', song.year],
    ['Intérprete del álbum', song.albumArtist], ['Compositor/es', song.composer]
  ];
  $('meta').replaceChildren(...fields.flatMap(([k, v]) => [el('dt', k), el('dd', v || '—')]));
  $('details').showModal();
};

/* ---------- Volumen ---------- */
function save(key, value) {
  try { localStorage.setItem('simple.' + key, value); } catch {}
}
function load(key) {
  try { return localStorage.getItem('simple.' + key); } catch { return null; }
}

$('volume').oninput = e => {
  audio.muted = false;
  audio.volume = e.target.value;
};
$('mute').onclick = () => audio.muted = !audio.muted;

audio.onvolumechange = () => {
  const level = audio.muted ? 0 : audio.volume;
  $('volume').value = level;
  fill($('volume'));
  $('waves').setAttribute('d', level === 0 ? 'M17 9l5 6M22 9l-5 6'
    : level < .5 ? 'M16 9a4 4 0 0 1 0 6' : 'M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12');
  save('volume', audio.volume);
};

/* ---------- Audio ---------- */
audio.onplay = () => {
  $('playIcon').setAttribute('d', 'M7 5h4v14H7zM13 5h4v14h-4z');
  document.body.classList.add('playing');
  if (mediaSession) mediaSession.playbackState = 'playing';
};
audio.onpause = () => {
  $('playIcon').setAttribute('d', 'M8 5v14l11-7z');
  document.body.classList.remove('playing');
  if (mediaSession) mediaSession.playbackState = 'paused';
};
audio.onended = () => step(1);

audio.onloadedmetadata = () => {
  $('total').textContent = time(audio.duration);
  if (songs[current]) setDuration(songs[current], audio.duration);
  if (mediaSession?.setPositionState && Number.isFinite(audio.duration)) {
    mediaSession.setPositionState({
      duration: audio.duration,
      playbackRate: audio.playbackRate,
      position: Math.min(audio.currentTime, audio.duration)
    });
  }
};

let seeking = false, lastSecond = -1;
audio.ontimeupdate = () => {
  const second = audio.currentTime | 0;
  const secondChanged = second !== lastSecond;
  if (!seeking) {
    $('progress').value = audio.currentTime / audio.duration * 1000 || 0;
    fill($('progress'));
  }
  if (secondChanged) $('current').textContent = time(lastSecond = second);
  if (secondChanged && mediaSession?.setPositionState && Number.isFinite(audio.duration)) {
    mediaSession.setPositionState({
      duration: audio.duration,
      playbackRate: audio.playbackRate,
      position: Math.min(audio.currentTime, audio.duration)
    });
  }
};
$('progress').oninput = () => {
  seeking = true;
  fill($('progress'));
};
$('progress').onchange = e => {
  seeking = false;
  if (audio.duration) audio.currentTime = e.target.value / 1000 * audio.duration;
};

/* ---------- Preferencias guardadas ---------- */
audio.volume = Number(load('volume') ?? 1);
audio.onvolumechange();
if (load('shuffle') === 'true') $('shuffle').click();
sortBy = SORTS[load('sort')] ? load('sort') : 'added';
reverse = load('reverse') === 'true';
applySort();