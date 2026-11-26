const GENRES = [
  "hiphop",
  "pop",
  "rock",
  "rnb",
  "jazz",
  "electronic",
  "classical",
  "lainnya",
];

const GENRE_LABELS = {
  hiphop: "Hip Hop",
  pop: "Pop",
  rock: "Rock",
  rnb: "R&B",
  jazz: "Jazz",
  electronic: "Electronic",
  classical: "Classical",
  lainnya: "Lainnya",
};

const COVER_STYLES = ["sunset", "half", "rings", "corner", "block", "line"];

const elements = {
  audio: document.getElementById("audio-player"),
  dropzone: document.getElementById("dropzone"),
  fileInput: document.getElementById("file-input"),
  uploadMessages: document.getElementById("upload-messages"),
  dropzoneCount: document.getElementById("dropzone-count"),
  playerTitle: document.getElementById("player-title"),
  playerStatus: document.getElementById("player-status"),
  playerTimeCurrent: document.getElementById("player-time-current"),
  playerTimeDuration: document.getElementById("player-time-duration"),
  playerSeek: document.getElementById("player-seek"),
  playerVolume: document.getElementById("player-volume"),
  btnPlay: document.getElementById("btn-play"),
  btnPrev: document.getElementById("btn-prev"),
  btnNext: document.getElementById("btn-next"),
  btnVolume: document.getElementById("btn-volume"),
  themeToggle: document.getElementById("theme-toggle"),
  visualizer: document.getElementById("player-visualizer"),
};

let playlist = [];
let activeIndex = null;
let audioContext = null;
let analyser = null;
let sourceNode = null;
let animationFrame = null;
let isSeeking = false;
let isVolumeMuted = false;
let lastVolume = 1;

function genreIdFor(genre) {
  return genre.toLowerCase().replace(/\s+/g, "");
}

function listElementForGenre(genre) {
  return document.getElementById(`list-${genreIdFor(genre)}`);
}

function emptyElementForGenre(genre) {
  return document.getElementById(`empty-${genreIdFor(genre)}`);
}

function parseFilename(name) {
  let base = name;
  if (base.toLowerCase().endsWith(".mp3")) {
    base = base.slice(0, -4);
  }

  let artist = "Artis tidak diketahui";
  let title = base;

  const separators = [" – ", " - ", "_", "-"];
  for (const sep of separators) {
    if (base.includes(sep)) {
      const parts = base.split(sep);
      if (parts.length >= 2) {
        artist = parts[0].trim();
        title = parts.slice(1).join(sep).trim();
        if (artist && title) break;
      }
    }
  }

  if (!artist || artist === base) artist = "Artis tidak diketahui";
  if (!title) title = base;

  return { artist, title };
}

function coverStyleFor(index) {
  return COVER_STYLES[index % COVER_STYLES.length];
}

function addSong(file) {
  const { artist, title } = parseFilename(file.name);
  const url = URL.createObjectURL(file);
  const song = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(),
    file,
    url,
    title,
    artist,
    genre: "lainnya",
    cover: coverStyleFor(playlist.length),
    duration: null,
  };
  playlist.push(song);
  return song;
}

function removeSong(songId) {
  const index = playlist.findIndex((s) => s.id === songId);
  if (index === -1) return;

  const song = playlist[index];
  if (song.url) {
    URL.revokeObjectURL(song.url);
  }

  const wasActive = activeIndex === index;
  playlist.splice(index, 1);

  if (wasActive) {
    stopAudio();
    activeIndex = null;
  } else if (activeIndex !== null && activeIndex > index) {
    activeIndex -= 1;
  }

  renderAll();
  updateTransport();
}

function updateSongMeta(songId, fields) {
  const song = playlist.find((s) => s.id === songId);
  if (!song) return;
  Object.assign(song, fields);
  renderAll();
}

function setActiveIndex(index) {
  activeIndex = index;
  updateTransport();
}

function getActiveSong() {
  return activeIndex !== null ? playlist[activeIndex] : null;
}

function visibleSongsForGenre(genre) {
  return playlist.filter((s) => s.genre === genre);
}

function renderGenre(genre) {
  const listEl = listElementForGenre(genre);
  const emptyEl = emptyElementForGenre(genre);
  const songs = visibleSongsForGenre(genre);

  listEl.replaceChildren();

  for (const song of songs) {
    const isActive = activeIndex !== null && playlist[activeIndex].id === song.id;
    const isPlaying = isActive && !elements.audio.paused;

    const row = document.createElement("article");
    row.className = "song-row";

    const playCell = document.createElement("div");
    playCell.className = "song-play";
    const playButton = document.createElement("button");
    playButton.className = "play-button";
    playButton.type = "button";
    playButton.dataset.action = "play";
    playButton.dataset.songId = song.id;
    playButton.dataset.songTitle = song.title;
    playButton.textContent = isPlaying ? "Jeda" : "Putar";
    playButton.setAttribute("aria-label", `${isPlaying ? "Jeda" : "Putar"} ${song.title}`);
    playCell.append(playButton);

    const cover = document.createElement("div");
    cover.className = `song-cover cover--${song.cover}`;
    cover.setAttribute("aria-hidden", "true");

    const copy = document.createElement("div");
    copy.className = "song-copy";
    const artistEl = document.createElement("p");
    artistEl.className = "song-meta";
    artistEl.textContent = song.artist;
    const titleEl = document.createElement("h3");
    titleEl.textContent = song.title;
    copy.append(artistEl, titleEl);

    const actions = document.createElement("div");
    actions.className = "song-actions";

    const genreSelect = document.createElement("select");
    genreSelect.className = "genre-select";
    genreSelect.name = "genre";
    genreSelect.dataset.action = "genre";
    genreSelect.dataset.songId = song.id;
    for (const g of GENRES) {
      const option = document.createElement("option");
      option.value = g;
      option.textContent = GENRE_LABELS[g];
      if (g === song.genre) option.selected = true;
      genreSelect.append(option);
    }

    const removeButton = document.createElement("button");
    removeButton.className = "remove-button";
    removeButton.type = "button";
    removeButton.dataset.action = "remove";
    removeButton.dataset.songId = song.id;
    removeButton.textContent = "Hapus";
    removeButton.setAttribute("aria-label", `Hapus ${song.title}`);

    actions.append(genreSelect, removeButton);

    row.append(playCell, cover, copy, actions);
    listEl.append(row);
  }

  const hasSongs = songs.length > 0;
  listEl.hidden = !hasSongs;
  emptyEl.hidden = hasSongs;
  listEl.setAttribute("aria-busy", "false");
}

function renderAll() {
  for (const genre of GENRES) {
    renderGenre(genre);
  }
  updateDropzoneCount();
  updateTransport();
}

function updateDropzoneCount() {
  elements.dropzoneCount.textContent = `${playlist.length} file siap diputar`;
  elements.dropzoneCount.hidden = playlist.length === 0;
}

function showUploadMessage(message, type = "info") {
  elements.uploadMessages.textContent = message;
  elements.uploadMessages.className = `upload-message ${type}`;
  elements.uploadMessages.hidden = false;
  setTimeout(() => {
    elements.uploadMessages.hidden = true;
  }, 5000);
}

function handleFiles(fileList) {
  if (!fileList || fileList.length === 0) return;

  let added = 0;
  let rejected = 0;

  for (const file of fileList) {
    if (file.type !== "audio/mpeg" && !file.name.toLowerCase().endsWith(".mp3")) {
      rejected += 1;
      continue;
    }
    addSong(file);
    added += 1;
  }

  renderAll();

  if (added > 0 && rejected > 0) {
    showUploadMessage(`${added} file ditambahkan, ${rejected} file bukan MP3 dan diabaikan.`);
  } else if (added > 0) {
    showUploadMessage(`${added} file MP3 ditambahkan ke playlist.`);
  } else if (rejected > 0) {
    showUploadMessage(`${rejected} file bukan MP3 dan diabaikan.`, "error");
  }
}

elements.dropzone.addEventListener("click", () => {
  elements.fileInput.value = "";
  elements.fileInput.click();
});

elements.dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  elements.dropzone.classList.add("dragover");
});

elements.dropzone.addEventListener("dragleave", () => {
  elements.dropzone.classList.remove("dragover");
});

elements.dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  elements.dropzone.classList.remove("dragover");
  handleFiles(event.dataTransfer.files);
});

elements.fileInput.addEventListener("change", (event) => {
  handleFiles(event.target.files);
  event.target.value = "";
});

// ---- Audio / transport ----

function initAudio() {
  if (!audioContext) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      audioContext = new AudioContext();
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(audioContext.destination);
    }
  }
  if (audioContext && audioContext.state === "suspended") {
    audioContext.resume();
  }
}

function connectVisualizer() {
  if (!audioContext || !analyser || !audioContext.createMediaElementSource) return;
  disconnectVisualizer();
  sourceNode = audioContext.createMediaElementSource(elements.audio);
  sourceNode.connect(analyser);
  analyser.connect(audioContext.destination);
}

function disconnectVisualizer() {
  if (sourceNode) {
    try { sourceNode.disconnect(); } catch (e) {}
    sourceNode = null;
  }
}

function startVisualizer() {
  cancelAnimationFrame(animationFrame);
  if (!analyser) return;
  const canvas = elements.visualizer;
  const ctx = canvas.getContext("2d");
  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  const width = canvas.width;
  const height = canvas.height;
  const barWidth = (width / bufferLength) * 2.5;

  function draw() {
    if (elements.audio.paused) {
      cancelAnimationFrame(animationFrame);
      return;
    }
    animationFrame = requestAnimationFrame(draw);
    analyser.getByteFrequencyData(dataArray);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#a9432b";
    for (let i = 0; i < bufferLength; i++) {
      const barHeight = dataArray[i] / 2;
      ctx.fillRect(i * barWidth, height - barHeight, barWidth, barHeight);
    }
  }
  draw();
}

function stopVisualizer() {
  cancelAnimationFrame(animationFrame);
  const canvas = elements.visualizer;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function formatTime(seconds) {
  if (!seconds || seconds < 0 || !isFinite(seconds)) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function updateTimeDisplay() {
  const audio = elements.audio;
  elements.playerTimeCurrent.textContent = formatTime(audio.currentTime);
  elements.playerTimeDuration.textContent = formatTime(audio.duration);
  if (!isSeeking && audio.duration) {
    elements.playerSeek.max = audio.duration;
    elements.playerSeek.value = audio.currentTime;
  }
}

function updateTransport() {
  const song = getActiveSong();
  const isPlaying = song && !elements.audio.paused;

  elements.btnPlay.textContent = isPlaying ? "⏸" : "▶";
  elements.btnPlay.setAttribute("aria-label", isPlaying ? "Jeda" : "Putar");
  elements.btnPrev.disabled = playlist.length === 0;
  elements.btnNext.disabled = playlist.length === 0;

  const activeSong = getActiveSong();
  for (const button of document.querySelectorAll("button[data-action='play']")) {
    const songId = button.dataset.songId;
    const isActiveSong = activeSong && songId === activeSong.id;
    const isPlayingButton = isActiveSong && !elements.audio.paused;
    button.textContent = isPlayingButton ? "Jeda" : "Putar";
    button.setAttribute("aria-label", `${isPlayingButton ? "Jeda" : "Putar"} ${button.dataset.songTitle || ""}`);
  }

  if (song) {
    elements.playerTitle.textContent = `${song.title} / ${song.artist}`;
    elements.playerStatus.textContent = isPlaying
      ? "Sedang diputar dari file lokal."
      : "Pemutaran dijeda.";
  } else {
    elements.playerTitle.textContent = "Pilih lagu untuk memulai";
    elements.playerStatus.textContent = "Audio diputar langsung dari file lokal.";
  }

  if (isPlaying) {
    startVisualizer();
  } else {
    stopVisualizer();
  }
}

function playSong(song) {
  if (!song) return;

  initAudio();
  connectVisualizer();

  if (activeIndex !== null && playlist[activeIndex].id === song.id && !elements.audio.paused) {
    elements.audio.pause();
    return;
  }

  const index = playlist.findIndex((s) => s.id === song.id);
  if (index === -1) return;
  activeIndex = index;

  elements.audio.src = song.url;
  elements.playerTitle.textContent = `${song.title} / ${song.artist}`;
  elements.playerStatus.textContent = "Memuat file audio...";

  renderAll();

  elements.audio.play().catch((error) => {
    console.error("Pemutaran gagal:", error);
    elements.playerStatus.textContent = "Pemutaran gagal. Tekan tombol Putar pada pemutar.";
  });
}

function togglePlay() {
  const song = getActiveSong();
  if (!song) {
    const first = playlist[0];
    if (first) {
      playSong(first);
    }
    return;
  }

  if (elements.audio.paused) {
    elements.audio.play().catch((error) => {
      console.error("Pemutaran gagal:", error);
      elements.playerStatus.textContent = "Pemutaran gagal. Tekan tombol Putar pada pemutar.";
    });
  } else {
    elements.audio.pause();
  }
}

function playNext() {
  if (playlist.length === 0) return;
  const nextIndex = (activeIndex === null || activeIndex >= playlist.length - 1) ? 0 : activeIndex + 1;
  playSong(playlist[nextIndex]);
}

function playPrev() {
  if (playlist.length === 0) return;
  const prevIndex = activeIndex === null || activeIndex <= 0 ? playlist.length - 1 : activeIndex - 1;
  playSong(playlist[prevIndex]);
}

function stopAudio() {
  elements.audio.pause();
  elements.audio.src = "";
  stopVisualizer();
  updateTransport();
}

elements.btnPlay.addEventListener("click", togglePlay);
elements.btnPrev.addEventListener("click", playPrev);
elements.btnNext.addEventListener("click", playNext);

elements.btnVolume.addEventListener("click", () => {
  if (elements.audio.muted || elements.audio.volume === 0) {
    elements.audio.muted = false;
    elements.audio.volume = lastVolume > 0 ? lastVolume : 1;
    elements.playerVolume.value = elements.audio.volume;
    isVolumeMuted = false;
  } else {
    lastVolume = elements.audio.volume;
    elements.audio.muted = true;
    elements.audio.volume = 0;
    elements.playerVolume.value = 0;
    isVolumeMuted = true;
  }
});

elements.playerVolume.addEventListener("input", () => {
  const val = parseFloat(elements.playerVolume.value);
  elements.audio.volume = val;
  elements.audio.muted = val === 0;
  isVolumeMuted = val === 0;
  if (val > 0) lastVolume = val;
});

elements.playerSeek.addEventListener("input", () => {
  isSeeking = true;
  elements.audio.currentTime = parseFloat(elements.playerSeek.value);
});

elements.playerSeek.addEventListener("change", () => {
  isSeeking = false;
});

elements.audio.addEventListener("loadedmetadata", () => {
  updateTimeDisplay();
  if (getActiveSong()) {
    getActiveSong().duration = elements.audio.duration;
  }
});

elements.audio.addEventListener("timeupdate", updateTimeDisplay);
elements.audio.addEventListener("play", () => {
  updateTransport();
});
elements.audio.addEventListener("pause", () => {
  updateTransport();
});
elements.audio.addEventListener("ended", () => {
  playNext();
});
elements.audio.addEventListener("error", () => {
  elements.playerStatus.textContent = "File audio tidak dapat dibuka.";
  updateTransport();
});

// ---- Click delegation on song lists ----

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const songId = button.dataset.songId;
  const song = playlist.find((s) => s.id === songId);
  if (!song) return;

  if (button.dataset.action === "play") {
    playSong(song);
  } else if (button.dataset.action === "remove") {
    removeSong(songId);
  } else if (button.dataset.action === "genre") {
    updateSongMeta(songId, { genre: button.value });
  }
});

// ---- Genre nav scroll ----

document.querySelectorAll(".genre-nav a").forEach((link) => {
  link.addEventListener("click", (event) => {
    const targetId = link.getAttribute("href");
    if (targetId && targetId.startsWith("#")) {
      event.preventDefault();
      const target = document.querySelector(targetId);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  });
});

// ---- Theme toggle ----

elements.themeToggle.addEventListener("click", () => {
  const isDark = document.documentElement.dataset.theme !== "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  elements.themeToggle.textContent = isDark ? "Mode terang" : "Mode gelap";
  elements.themeToggle.setAttribute("aria-pressed", String(isDark));
  elements.themeToggle.setAttribute(
    "aria-label",
    isDark ? "Aktifkan tema terang" : "Aktifkan tema gelap",
  );
});

// ---- Init ----

renderAll();
