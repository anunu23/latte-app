const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

const CATALOG = [
  {
    source_type: "youtube",
    youtube_id: "jfKfPfyJRdk",
    thumbnail_url: "https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg",
    title: "lofi hip hop radio 📚 beats to relax/study to",
    artist: "Lofi Girl • YouTube Music",
    url: "https://music.youtube.com/watch?v=jfKfPfyJRdk"
  },
  {
    source_type: "youtube",
    youtube_id: "4xDzrJKXOOY",
    thumbnail_url: "https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg",
    title: "synthwave radio 🌌 beats to chill/game to",
    artist: "Lofi Girl • YouTube Music",
    url: "https://music.youtube.com/watch?v=4xDzrJKXOOY"
  },
  {
    source_type: "youtube",
    youtube_id: "DWcJFNfaw9c",
    thumbnail_url: "https://i.ytimg.com/vi/DWcJFNfaw9c/hqdefault.jpg",
    title: "ambient, chill & lofi beats for late nights",
    artist: "Lofi Chill • YouTube Music",
    url: "https://music.youtube.com/watch?v=DWcJFNfaw9c"
  },
  {
    source_type: "audio",
    youtube_id: null,
    thumbnail_url: "",
    title: "Latte Acoustic Dự Phòng (Không quảng cáo)",
    artist: "Latte Studio Audio",
    url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3"
  }
];

const REACTIONS = [
  { code: "like", icon: "👍", label: "Thích" },
  { code: "love", icon: "❤️", label: "Yêu" },
  { code: "care", icon: "🥰", label: "Thương" },
  { code: "haha", icon: "😂", label: "Haha" },
  { code: "wow", icon: "😮", label: "Wow" }
];

const SCHEMES = ["latte", "mocha", "matcha"];
let schemeIdx = 0;
let currentUser = null;
let ytBridgeUrl = "";
let feedPosts = [];
let inboxCache = { online_users: [], threads: [] };

let activeChat = null;
let activeStranger = { room_id: null, partner_uid: null, partner_name: "Người lạ" };
let songPickerTarget = "chat";
let activeAudioOwner = null; // "chat" | "stranger"
let videoDisplayMode = { chat: false, stranger: false }; // false = Chế độ Nhạc, true = Xem MV
let roomQueues = { chat: [], stranger: [] };

let currentTrackMeta = {
  source_type: "youtube",
  youtube_id: CATALOG[0].youtube_id,
  thumbnail_url: CATALOG[0].thumbnail_url,
  title: CATALOG[0].title,
  artist: CATALOG[0].artist,
  url: CATALOG[0].url
};

let resolvedSheetTrack = null;
let resolvedPostTrack = null;
let detectedChatTrack = null;

let activeCommentPostId = null;
let replyQuote = null;
let selectedGenre = "lofi";
let isDraggingSeek = false;
let applyingRemoteUntil = 0;
let audioUnlockedByGesture = false;
const playedStickerMsgIds = new Set();

const audio = document.getElementById("globalAudio");
const ytStage = document.getElementById("ytPersistentStage");

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function initialOf(name) {
  return (name || "L").trim().charAt(0).toUpperCase();
}

function quickDetectYoutubeUrl(text) {
  if (!text) return null;
  const m = text.match(/https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/[^\s]+|youtu\.be\/[^\s]+)/i);
  return m ? m[0] : null;
}

// ==================== HYBRID YOUTUBE + AUDIO MEDIA ENGINE ====================

const YTEngine = {
  mode: "direct", // "direct" (YT.Player) | "bridge" (GitHub Pages HTTPS postMessage)
  player: null,
  ready: false,
  currentVideoId: null,
  state: -1, // 1 = playing, 2 = paused, 0 = ended
  currentTime: 0,
  duration: 0,
  pendingLoad: null,
  bridgeFrame: null,

  init() {
    if (window.YT && window.YT.Player) {
      this.createDirectPlayer();
      return;
    }
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    tag.onerror = () => {
      if (ytBridgeUrl) this.switchToBridge();
    };
    document.head.appendChild(tag);

    window.onYouTubeIframeAPIReady = () => {
      this.createDirectPlayer();
    };

    window.addEventListener("message", (ev) => {
      const msg = ev.data;
      if (!msg || msg.source !== "latte-yt-bridge") return;
      if (msg.type === "ready") {
        this.ready = true;
        if (this.pendingLoad) {
          this.load(this.pendingLoad.videoId, this.pendingLoad.startSec, this.pendingLoad.autoPlay);
          this.pendingLoad = null;
        }
      } else if (msg.type === "time") {
        this.currentTime = msg.currentTime || 0;
        this.duration = msg.duration || 0;
        this.state = msg.state;
        onUnifiedTimeUpdate();
      } else if (msg.type === "state") {
        this.handleStateChange(msg.state);
      } else if (msg.type === "error") {
        this.handleError(msg.code);
      }
    });
  },

  createDirectPlayer() {
    this.player = new YT.Player("ytIframeMount", {
      width: "100%",
      height: "100%",
      playerVars: {
        autoplay: 1,
        playsinline: 1,
        controls: 0,
        rel: 0,
        modestbranding: 1,
        enablejsapi: 1,
        origin: window.location.origin
      },
      events: {
        onReady: () => {
          this.ready = true;
          const ifr = ytStage.querySelector("iframe");
          if (ifr) {
            ifr.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
            ifr.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture");
          }
          if (this.pendingLoad) {
            const p = this.pendingLoad;
            this.pendingLoad = null;
            this.load(p.videoId, p.startSec, p.autoPlay);
          }
          setInterval(() => {
            if (this.mode === "direct" && this.player && typeof this.player.getCurrentTime === "function") {
              this.currentTime = this.player.getCurrentTime() || 0;
              this.duration = this.player.getDuration() || 0;
              this.state = this.player.getPlayerState();
              if (currentTrackMeta.source_type === "youtube") {
                onUnifiedTimeUpdate();
              }
            }
          }, 500);
        },
        onStateChange: (e) => this.handleStateChange(e.data),
        onError: (e) => this.handleError(e.data)
      }
    });
  },

  switchToBridge() {
    if (!ytBridgeUrl || this.mode === "bridge") return;
    this.mode = "bridge";
    this.ready = false;
    ytStage.innerHTML = "";
    const ifr = document.createElement("iframe");
    ifr.src = ytBridgeUrl;
    ifr.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    ifr.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture");
    ytStage.appendChild(ifr);
    this.bridgeFrame = ifr;
    if (this.currentVideoId) {
      this.pendingLoad = {
        videoId: this.currentVideoId,
        startSec: this.currentTime || 0,
        autoPlay: true
      };
    }
  },

  postBridge(payload) {
    if (this.bridgeFrame && this.bridgeFrame.contentWindow) {
      this.bridgeFrame.contentWindow.postMessage({ target: "latte-yt-bridge", ...payload }, "*");
    }
  },

  load(videoId, startSec = 0, autoPlay = true) {
    clearEmbedErrors();
    audio.pause();
    this.currentVideoId = videoId;
    if (!this.ready) {
      this.pendingLoad = { videoId, startSec, autoPlay };
      return;
    }
    if (this.mode === "direct" && this.player) {
      if (autoPlay) {
        this.player.loadVideoById({ videoId, startSeconds: startSec });
      } else {
        this.player.cueVideoById({ videoId, startSeconds: startSec });
      }
    } else if (this.mode === "bridge") {
      this.postBridge({ cmd: "load", videoId, startSeconds: startSec });
      if (!autoPlay) setTimeout(() => this.pause(), 400);
    }
  },

  play() {
    audio.pause();
    if (!this.ready) return;
    if (this.mode === "direct" && this.player) {
      this.player.playVideo();
    } else {
      this.postBridge({ cmd: "play" });
    }
  },

  pause() {
    if (!this.ready) return;
    if (this.mode === "direct" && this.player) {
      this.player.pauseVideo();
    } else {
      this.postBridge({ cmd: "pause" });
    }
  },

  seek(sec) {
    this.currentTime = sec;
    if (!this.ready) return;
    if (this.mode === "direct" && this.player) {
      this.player.seekTo(sec, true);
    } else {
      this.postBridge({ cmd: "seek", seconds: sec });
    }
  },

  isPlaying() {
    return this.state === 1 || this.state === 3;
  },

  handleStateChange(stateCode) {
    this.state = stateCode;
    if (stateCode === 1) {
      audioUnlockedByGesture = true;
      hideUnlockBanners();
    }
    // Hết bài (state === 0) -> Tự động chuyển bài kế tiếp trong Hàng đợi nghe chung
    if (stateCode === 0 && Date.now() > applyingRemoteUntil) {
      const rid = activeAudioOwner === "chat" ? activeChat?.thread_id : activeStranger.room_id;
      if (activeAudioOwner && rid) {
        invoke("play_next_in_queue", { targetType: activeAudioOwner, roomId: rid }).catch(() => {});
      }
    }
    updateMiniPlayerUI();
  },

  handleError(code) {
    // Error 153 = Thiếu HTTP Referer -> tự chuyển qua cầu nối HTTPS nếu có
    if (code === 153 && ytBridgeUrl && this.mode !== "bridge") {
      this.switchToBridge();
      return;
    }
    // Error 101 / 150 = Chủ sở hữu chặn nhúng ngoài YouTube
    const msg = (code === 101 || code === 150)
      ? "Chủ sở hữu MV này khóa phát nhúng ngoài YouTube. Hãy chọn bản Audio/Lyrics từ YouTube Music hoặc chạm vào đây để mở trên YT Music."
      : `Không phát nhúng được video này (Mã ${code}). Chạm để mở trực tiếp trên YouTube Music.`;
    showEmbedError(msg);
  }
};

function clearEmbedErrors() {
  ["chatEmbedErrorBox", "stEmbedErrorBox"].forEach(id => {
    const el = document.getElementById(id);
    el.classList.remove("show");
    el.textContent = "";
  });
}

function showEmbedError(msg) {
  ["chatEmbedErrorBox", "stEmbedErrorBox"].forEach(id => {
    const el = document.getElementById(id);
    el.textContent = `⚠️ ${msg}`;
    el.classList.add("show");
    el.onclick = () => {
      if (currentTrackMeta.url) {
        invoke("plugin:opener|open_url", { url: currentTrackMeta.url });
      }
    };
  });
}

function hideUnlockBanners() {
  document.getElementById("chatUnlockAudioBtn").classList.remove("show");
  document.getElementById("stUnlockAudioBtn").classList.remove("show");
}

["chatUnlockAudioBtn", "stUnlockAudioBtn"].forEach(id => {
  document.getElementById(id).onclick = () => {
    audioUnlockedByGesture = true;
    hideUnlockBanners();
    if (currentTrackMeta.source_type === "youtube") {
      YTEngine.play();
    } else {
      audio.play().catch(() => {});
    }
  };
});

// Điều phối vị trí khung hình MV YouTube (Ẩn chỉ nghe nhạc <-> Hiện 16:9 MV mượt mà)
function refreshYoutubeStagePlacement() {
  const isYt = currentTrackMeta.source_type === "youtube" && currentTrackMeta.youtube_id;
  const chatOpen = document.getElementById("chatOverlay").classList.contains("open");

  if (isYt && activeAudioOwner === "chat" && chatOpen && videoDisplayMode.chat) {
    document.getElementById("chatVideoAnchor").appendChild(ytStage);
    ytStage.classList.add("docked-visible");
  } else if (isYt && activeAudioOwner === "stranger" && !chatOpen && videoDisplayMode.stranger) {
    document.getElementById("stVideoAnchor").appendChild(ytStage);
    ytStage.classList.add("docked-visible");
    document.getElementById("strangerVinylWrap").style.display = "none";
  } else {
    document.body.appendChild(ytStage);
    ytStage.classList.remove("docked-visible");
    document.getElementById("strangerVinylWrap").style.display = "block";
  }
}

document.getElementById("chatAudioModeBtn").onclick = () => {
  videoDisplayMode.chat = false;
  document.getElementById("chatAudioModeBtn").classList.add("active");
  document.getElementById("chatVideoModeBtn").classList.remove("active");
  refreshYoutubeStagePlacement();
};

document.getElementById("chatVideoModeBtn").onclick = () => {
  videoDisplayMode.chat = true;
  document.getElementById("chatVideoModeBtn").classList.add("active");
  document.getElementById("chatAudioModeBtn").classList.remove("active");
  refreshYoutubeStagePlacement();
};

document.getElementById("stAudioModeBtn").onclick = () => {
  videoDisplayMode.stranger = false;
  document.getElementById("stAudioModeBtn").classList.add("active");
  document.getElementById("stVideoModeBtn").classList.remove("active");
  refreshYoutubeStagePlacement();
};

document.getElementById("stVideoModeBtn").onclick = () => {
  videoDisplayMode.stranger = true;
  document.getElementById("stVideoModeBtn").classList.add("active");
  document.getElementById("stAudioModeBtn").classList.remove("active");
  refreshYoutubeStagePlacement();
};

// ==================== VOICE STICKER SYNTHESIZER ====================

function playVoiceSticker(type) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const patterns = {
      haha: [523, 659, 784, 659, 784],
      love: [440, 554, 659, 880],
      chill: [392, 493, 587, 740],
      okia: [640, 420]
    };
    (patterns[type] || [523, 659]).forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.16, ctx.currentTime + idx * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.1 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.1);
      osc.stop(ctx.currentTime + idx * 0.1 + 0.17);
    });
  } catch (_) {}
}

// ==================== KHỞI ĐỘNG & GIAO DIỆN ====================

(async () => {
  YTEngine.init();
  try {
    const boot = await invoke("get_boot_status");
    ytBridgeUrl = boot.yt_bridge_url || "";
    if (boot.user) {
      enterApp(boot.user);
    }
  } catch (_) {}
})();

document.getElementById("paletteBtn").onclick = () => {
  schemeIdx = (schemeIdx + 1) % SCHEMES.length;
  document.documentElement.setAttribute("data-scheme", SCHEMES[schemeIdx]);
};

document.getElementById("themeModeBtn").onclick = () => {
  const cur = document.documentElement.getAttribute("data-mode");
  document.documentElement.setAttribute("data-mode", cur === "light" ? "dark" : "light");
};

function switchTab(tabId) {
  document.querySelectorAll(".nav-item").forEach(btn => {
    const matched = btn.dataset.tab === tabId;
    btn.classList.toggle("active", matched);
    if (matched) {
      document.getElementById("topBarTitle").textContent = btn.dataset.title;
    }
  });
  document.querySelectorAll(".tab-pane").forEach(p => {
    p.classList.toggle("active", p.id === tabId);
  });

  refreshYoutubeStagePlacement();
  updateMiniPlayerUI();
  if (tabId === "tabFeed") refreshFeed();
  if (tabId === "tabChat") refreshInbox();
}

document.querySelectorAll(".nav-item").forEach(btn => {
  btn.onclick = () => switchTab(btn.dataset.tab);
});

function enterApp(user) {
  currentUser = user;
  document.getElementById("authScreen").style.display = "none";
  document.getElementById("appShell").classList.add("active");
  document.getElementById("myFeedAvatar").textContent = initialOf(user.display_name);
  populateCatalogUI();
  refreshFeed();
  refreshInbox();
}

document.getElementById("googleLoginBtn").onclick = async () => {
  const statusEl = document.getElementById("authStatus");
  try {
    statusEl.textContent = "Đang mở trình duyệt đăng nhập Google...";
    const { session_id, login_url } = await invoke("start_google_login");
    await invoke("plugin:opener|open_url", { url: login_url });
    statusEl.textContent = "Đang chờ xác thực từ Google...";

    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 2000));
      const user = await invoke("poll_google_login", { sessionId: session_id });
      if (user) {
        enterApp(user);
        return;
      }
    }
    statusEl.textContent = "Hết thời gian chờ đăng nhập. Bạn hãy thử lại nhé.";
  } catch (err) {
    statusEl.textContent = String(err);
  }
};

document.getElementById("demoLoginBtn").onclick = async () => {
  audioUnlockedByGesture = true;
  const nick = document.getElementById("demoNickname").value;
  const user = await invoke("demo_login", { nickname: nick });
  enterApp(user);
};

// ==================== MINI-PLAYER NỔI XUYÊN SUỐT CÁC TAB ====================

function isCurrentMediaPlaying() {
  if (currentTrackMeta.source_type === "youtube") {
    return YTEngine.isPlaying();
  }
  return !audio.paused && !!audio.src;
}

function updateMiniPlayerUI() {
  const bar = document.getElementById("floatingMiniPlayer");
  const chatOpen = document.getElementById("chatOverlay").classList.contains("open");
  const onStrangerRoom = document.getElementById("tabStranger").classList.contains("active") && !!activeStranger.room_id;

  const hasActiveSession = (activeAudioOwner === "chat" && activeChat && !chatOpen)
    || (activeAudioOwner === "stranger" && activeStranger.room_id && !onStrangerRoom);

  if (!hasActiveSession || !currentTrackMeta.title) {
    bar.classList.remove("visible");
    return;
  }

  bar.classList.add("visible");
  const playing = isCurrentMediaPlaying();
  document.getElementById("miniPlayerThumb").src =
    currentTrackMeta.thumbnail_url || "https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg";
  document.getElementById("miniPlayerTitle").textContent = currentTrackMeta.title;
  document.getElementById("miniPlayerSub").textContent =
    activeAudioOwner === "chat"
      ? `Đang nghe chung với ${activeChat?.partner_name || "bạn chat"} • Chạm để mở lại`
      : `Phòng Làm quen • Chạm để quay lại`;
  document.getElementById("miniEq").classList.toggle("playing", playing);
  const btn = document.getElementById("miniPlayPauseBtn");
  btn.textContent = playing ? "⏸" : "▶";
  btn.classList.toggle("playing", playing);
}

document.getElementById("miniPlayerInfo").onclick = () => {
  if (activeAudioOwner === "chat" && activeChat) {
    document.getElementById("chatOverlay").classList.add("open");
    refreshYoutubeStagePlacement();
    updateMiniPlayerUI();
  } else if (activeAudioOwner === "stranger" && activeStranger.room_id) {
    switchTab("tabStranger");
  }
};

document.getElementById("miniPlayPauseBtn").onclick = async () => {
  if (activeAudioOwner === "chat") {
    document.getElementById("chatPlayBtn").click();
  } else if (activeAudioOwner === "stranger") {
    document.getElementById("stPlayBtn").click();
  }
};

// ==================== GIẢI MÃ NHANH LINK YOUTUBE / YOUTUBE MUSIC ====================

let resolveTimer = null;

async function resolveAndPreviewSheetLink(rawUrl) {
  const statusEl = document.getElementById("ytResolveStatus");
  const card = document.getElementById("ytResolvedCard");
  if (!rawUrl || !rawUrl.trim()) {
    card.classList.remove("visible");
    statusEl.textContent = "";
    resolvedSheetTrack = null;
    return;
  }

  statusEl.textContent = "⏳ Đang lấy ảnh bìa & tên bài hát từ YouTube...";
  try {
    const info = await invoke("resolve_youtube_link", { input: rawUrl.trim() });
    resolvedSheetTrack = {
      source_type: "youtube",
      youtube_id: info.video_id,
      thumbnail_url: info.thumbnail_url,
      title: info.title,
      artist: info.artist,
      url: info.canonical_url,
      source_label: info.source_label
    };
    document.getElementById("ytResolvedThumb").src = info.thumbnail_url;
    document.getElementById("ytResolvedBadge").textContent = `▶ ${info.source_label}`;
    document.getElementById("ytResolvedTitle").textContent = info.title;
    document.getElementById("ytResolvedArtist").textContent = info.artist;
    card.classList.add("visible");
    statusEl.textContent = "";
  } catch (err) {
    card.classList.remove("visible");
    resolvedSheetTrack = null;
    statusEl.textContent = "Hãy dán link youtube.com, youtu.be hoặc music.youtube.com hợp lệ.";
  }
}

document.getElementById("ytLinkInput").oninput = (e) => {
  clearTimeout(resolveTimer);
  resolveTimer = setTimeout(() => resolveAndPreviewSheetLink(e.target.value), 260);
};

document.getElementById("pasteClipboardYtBtn").onclick = async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (text) {
      document.getElementById("ytLinkInput").value = text;
      resolveAndPreviewSheetLink(text);
    }
  } catch (_) {
    document.getElementById("ytLinkInput").focus();
    document.getElementById("ytResolveStatus").textContent =
      "Nhấn giữ vào ô nhập phía trên và chọn Dán (Paste) nhé!";
  }
};

document.getElementById("ytPlayNowBtn").onclick = async () => {
  if (!resolvedSheetTrack) return;
  audioUnlockedByGesture = true;
  await applyTrackToActiveRoom(resolvedSheetTrack);
  document.getElementById("ytLinkInput").value = "";
  document.getElementById("ytResolvedCard").classList.remove("visible");
  document.getElementById("songPickerSheet").classList.remove("open");
};

document.getElementById("ytEnqueueBtn").onclick = async () => {
  if (!resolvedSheetTrack) return;
  await addTrackToRoomQueue(songPickerTarget, resolvedSheetTrack);
  document.getElementById("ytLinkInput").value = "";
  document.getElementById("ytResolvedCard").classList.remove("visible");
  document.getElementById("songPickerSheet").classList.remove("open");
};

function populateCatalogUI() {
  const catList = document.getElementById("songCatalogList");
  catList.innerHTML = "";
  CATALOG.forEach(song => {
    const row = document.createElement("div");
    row.className = "thread-row";
    row.style.padding = "10px 12px";
    row.innerHTML = `
      ${song.thumbnail_url
        ? `<img class="thumb-squircle" src="${esc(song.thumbnail_url)}" alt="cover" />`
        : `<div class="avatar-circle">🎵</div>`}
      <div style="flex:1; min-width:0;">
        <div style="font-weight:700; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(song.title)}</div>
        <div class="body-muted" style="font-size:11px;">${esc(song.artist)}</div>
      </div>
      <button class="icon-pill play-cat" style="background:var(--md-primary); color:var(--md-on-primary); height:32px;">▶ Phát</button>
      <button class="icon-pill queue-cat" style="height:32px;">➕</button>
    `;
    row.querySelector(".play-cat").onclick = (e) => {
      e.stopPropagation();
      audioUnlockedByGesture = true;
      applyTrackToActiveRoom(song);
      document.getElementById("songPickerSheet").classList.remove("open");
    };
    row.querySelector(".queue-cat").onclick = (e) => {
      e.stopPropagation();
      addTrackToRoomQueue(songPickerTarget, song);
      document.getElementById("songPickerSheet").classList.remove("open");
    };
    catList.appendChild(row);
  });
}

// ==================== TAB 1: BẢNG TIN FACEBOOK VỚI THẺ YOUTUBE MUSIC ====================

async function refreshFeed() {
  if (!currentUser) return;
  feedPosts = await invoke("fetch_feed");
  renderStories();
  renderFeed();
}

function renderStories() {
  const strip = document.getElementById("storiesStrip");
  strip.innerHTML = "";

  const myCard = document.createElement("div");
  myCard.className = "story-card";
  myCard.innerHTML = `
    <div class="avatar-circle">＋</div>
    <div>
      <div style="font-weight:700; font-size:12px;">Ghi chú nhạc</div>
      <div style="font-size:10px; opacity:0.85;">${esc(currentUser.note || "Chia sẻ tần số")}</div>
    </div>
  `;
  myCard.onclick = async () => {
    const note = prompt("Cập nhật ghi chú âm nhạc (hiển thị ở cả Bảng tin & Messenger):", currentUser.note);
    if (note !== null) {
      currentUser = await invoke("update_user_note", { note });
      renderStories();
    }
  };
  strip.appendChild(myCard);

  inboxCache.online_users.forEach(u => {
    const card = document.createElement("div");
    card.className = "story-card";
    card.innerHTML = `
      <div class="avatar-circle">${esc(initialOf(u.display_name))}</div>
      <div>
        <div style="font-weight:700; font-size:12px;">${esc(u.display_name)}</div>
        <div style="font-size:10px; opacity:0.85;">${esc(u.note || "Đang online")}</div>
      </div>
    `;
    card.onclick = () => startChatWith(u.uid, u.display_name, u.avatar_url);
    strip.appendChild(card);
  });
}

function renderFeed() {
  const box = document.getElementById("feedList");
  box.innerHTML = "";

  feedPosts.forEach(post => {
    const card = document.createElement("article");
    card.className = "post-card";

    const myReact = post.reactions?.[currentUser.uid] || "";
    const totalReacts = Object.keys(post.reactions || {}).length;
    const cmtCount = Object.keys(post.comments || {}).length;

    const header = document.createElement("div");
    header.className = "post-header";
    header.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px;">
        <div class="avatar-circle">${esc(initialOf(post.author_name))}</div>
        <div>
          <div style="font-weight:700; font-size:15px;">${esc(post.author_name)}</div>
          <div style="display:flex; gap:6px; align-items:center; margin-top:2px;">
            ${post.feeling ? `<span class="feeling-chip">${esc(post.feeling)}</span>` : ""}
          </div>
        </div>
      </div>
    `;

    if (post.author_uid !== currentUser.uid) {
      const msgBtn = document.createElement("button");
      msgBtn.className = "icon-pill";
      msgBtn.textContent = "💬 Nhắn tin";
      msgBtn.onclick = () => startChatWith(post.author_uid, post.author_name, post.author_avatar);
      header.appendChild(msgBtn);
    }
    card.appendChild(header);

    const contentEl = document.createElement("p");
    contentEl.style.margin = "0";
    contentEl.style.fontSize = "14px";
    contentEl.style.lineHeight = "1.5";
    contentEl.textContent = post.content;
    card.appendChild(contentEl);

    if (post.music_title && (post.music_url || post.music_youtube_id)) {
      const isYt = post.music_source === "youtube" || !!post.music_youtube_id;
      const thumb = post.music_thumbnail
        || (post.music_youtube_id ? `https://i.ytimg.com/vi/${post.music_youtube_id}/hqdefault.jpg` : "");

      const musicBox = document.createElement("div");
      musicBox.className = "attached-music";
      musicBox.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
          ${thumb ? `<img class="thumb-squircle" src="${esc(thumb)}" alt="cover" />` : `<div class="avatar-circle">🎵</div>`}
          <div style="min-width:0; flex:1;">
            ${isYt ? `<span class="yt-badge">▶ YouTube Music</span>` : ""}
            <div style="font-weight:700; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:2px;">
              ${esc(post.music_title)}
            </div>
            <div class="body-muted" style="font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              ${esc(post.music_artist || "Latte Music")}
            </div>
          </div>
        </div>
      `;

      const listenBtn = document.createElement("button");
      listenBtn.className = "icon-pill";
      listenBtn.style.background = "var(--md-primary)";
      listenBtn.style.color = "var(--md-on-primary)";
      listenBtn.textContent = post.author_uid === currentUser.uid ? "▶ Phát" : "🎧 Nghe chung";
      listenBtn.onclick = async () => {
        audioUnlockedByGesture = true;
        const trackObj = {
          source_type: isYt ? "youtube" : "audio",
          youtube_id: post.music_youtube_id || null,
          thumbnail_url: thumb,
          title: post.music_title,
          artist: post.music_artist || "YouTube Music",
          url: post.music_url || ""
        };
        if (post.author_uid !== currentUser.uid) {
          await startChatWith(post.author_uid, post.author_name, post.author_avatar, trackObj);
        } else {
          currentTrackMeta = trackObj;
          if (isYt && trackObj.youtube_id) {
            YTEngine.load(trackObj.youtube_id, 0, true);
          } else {
            YTEngine.pause();
            audio.src = trackObj.url;
            audio.play().catch(() => {});
          }
        }
      };
      musicBox.appendChild(listenBtn);
      card.appendChild(musicBox);
    }

    const stats = document.createElement("div");
    stats.className = "body-muted";
    stats.style.fontSize = "12px";
    stats.textContent = `${totalReacts} lượt cảm xúc • ${cmtCount} bình luận`;
    card.appendChild(stats);

    const reactBar = document.createElement("div");
    reactBar.className = "reaction-bar";
    REACTIONS.forEach(r => {
      const b = document.createElement("button");
      b.className = `react-chip ${myReact === r.code ? "selected" : ""}`;
      b.textContent = `${r.icon} ${r.label}`;
      b.onclick = async () => {
        const next = myReact === r.code ? "remove" : r.code;
        await invoke("react_post", { postId: post.id, reaction: next });
        refreshFeed();
      };
      reactBar.appendChild(b);
    });

    const cmtBtn = document.createElement("button");
    cmtBtn.className = "react-chip";
    cmtBtn.textContent = `💬 Bình luận (${cmtCount})`;
    cmtBtn.onclick = () => openComments(post.id);
    reactBar.appendChild(cmtBtn);

    card.appendChild(reactBar);
    box.appendChild(card);
  });
}

// Tự nhận diện link YouTube ngay khi người dùng viết bài hoặc dán link trên Bảng tin
async function tryResolvePostYoutube(raw) {
  if (!raw) return;
  try {
    const info = await invoke("resolve_youtube_link", { input: raw });
    resolvedPostTrack = info;
    document.getElementById("postYtThumb").src = info.thumbnail_url;
    document.getElementById("postYtBadge").textContent = `▶ ${info.source_label}`;
    document.getElementById("postYtTitle").textContent = info.title;
    document.getElementById("postYtArtist").textContent = info.artist;
    document.getElementById("postYtPreview").classList.add("visible");
  } catch (_) {}
}

document.getElementById("postYtUrlInput").oninput = (e) => {
  tryResolvePostYoutube(e.target.value);
};

document.getElementById("postContentInput").oninput = (e) => {
  if (!resolvedPostTrack) {
    const found = quickDetectYoutubeUrl(e.target.value);
    if (found) tryResolvePostYoutube(found);
  }
};

document.getElementById("postPasteYtBtn").onclick = async () => {
  try {
    const txt = await navigator.clipboard.readText();
    if (txt) {
      document.getElementById("postYtUrlInput").value = txt;
      tryResolvePostYoutube(txt);
    }
  } catch (_) {
    document.getElementById("postYtUrlInput").focus();
  }
};

document.getElementById("clearPostYtBtn").onclick = () => {
  resolvedPostTrack = null;
  document.getElementById("postYtUrlInput").value = "";
  document.getElementById("postYtPreview").classList.remove("visible");
};

document.getElementById("openComposerBtn").onclick = () => {
  document.getElementById("postSheet").classList.add("open");
};
document.getElementById("closePostSheetBtn").onclick = () => {
  document.getElementById("postSheet").classList.remove("open");
};
document.getElementById("submitPostBtn").onclick = async () => {
  const content = document.getElementById("postContentInput").value.trim();
  if (!content && !resolvedPostTrack) return;
  const feeling = document.getElementById("postFeelingSelect").value || null;

  await invoke("create_post", {
    content: content || `Đang nghe ${resolvedPostTrack.title} 🎧`,
    feeling,
    musicSource: resolvedPostTrack ? "youtube" : null,
    musicYoutubeId: resolvedPostTrack ? resolvedPostTrack.video_id : null,
    musicThumbnail: resolvedPostTrack ? resolvedPostTrack.thumbnail_url : null,
    musicTitle: resolvedPostTrack ? resolvedPostTrack.title : null,
    musicArtist: resolvedPostTrack ? resolvedPostTrack.artist : null,
    musicUrl: resolvedPostTrack ? resolvedPostTrack.canonical_url : null
  });

  document.getElementById("postContentInput").value = "";
  document.getElementById("postYtUrlInput").value = "";
  document.getElementById("postYtPreview").classList.remove("visible");
  resolvedPostTrack = null;
  document.getElementById("postSheet").classList.remove("open");
  refreshFeed();
};

function openComments(postId) {
  activeCommentPostId = postId;
  const post = feedPosts.find(p => p.id === postId);
  const list = document.getElementById("commentList");
  list.innerHTML = "";

  const cmts = Object.values(post?.comments || {}).sort((a, b) => a.created_at_ms - b.created_at_ms);
  if (cmts.length === 0) {
    list.innerHTML = `<p class="body-muted">Chưa có bình luận nào. Hãy là người đầu tiên!</p>`;
  } else {
    cmts.forEach(c => {
      const item = document.createElement("div");
      item.style.background = "var(--md-surface-high)";
      item.style.padding = "10px 14px";
      item.style.borderRadius = "18px";
      item.innerHTML = `<strong style="font-size:13px;">${esc(c.author_name)}</strong><div style="font-size:14px; margin-top:2px;">${esc(c.text)}</div>`;
      list.appendChild(item);
    });
  }
  document.getElementById("commentSheet").classList.add("open");
}

document.getElementById("closeCommentSheetBtn").onclick = () => {
  document.getElementById("commentSheet").classList.remove("open");
};

document.getElementById("submitCommentBtn").onclick = async () => {
  const inp = document.getElementById("commentInput");
  const text = inp.value.trim();
  if (!text || !activeCommentPostId) return;
  inp.value = "";
  await invoke("comment_post", { postId: activeCommentPostId, text });
  await refreshFeed();
  openComments(activeCommentPostId);
};

// ==================== TAB 2: TRÒ CHUYỆN MESSENGER & YOUTUBE CO-LISTENING ====================

async function refreshInbox() {
  if (!currentUser) return;
  inboxCache = await invoke("list_conversations");
  renderStories();
  renderInbox();
}

function renderInbox() {
  const q = document.getElementById("chatSearchInput").value.trim().toLowerCase();
  const rail = document.getElementById("activeNowRail");
  rail.innerHTML = "";

  inboxCache.online_users.forEach(u => {
    if (q && !u.display_name.toLowerCase().includes(q)) return;
    const el = document.createElement("div");
    el.className = "active-peer";
    el.innerHTML = `
      <div class="note-bubble">${esc(u.note || "Online")}</div>
      <div class="online-dot-wrap">
        <div class="avatar-circle" style="width:50px; height:50px;">${esc(initialOf(u.display_name))}</div>
        <span class="online-dot"></span>
      </div>
      <span style="font-size:12px; margin-top:4px; font-weight:600;">${esc(u.display_name)}</span>
    `;
    el.onclick = () => startChatWith(u.uid, u.display_name, u.avatar_url);
    rail.appendChild(el);
  });

  const tList = document.getElementById("threadList");
  tList.innerHTML = "";

  if (inboxCache.threads.length === 0) {
    tList.innerHTML = `<p class="body-muted" style="text-align:center; padding:20px;">Chạm vào bạn bè ở thanh Đang hoạt động hoặc kết bạn từ Tab Làm quen để bắt đầu trò chuyện.</p>`;
    return;
  }

  inboxCache.threads.forEach(t => {
    if (q && !t.partner_name.toLowerCase().includes(q)) return;
    const row = document.createElement("div");
    row.className = "thread-row";
    row.innerHTML = `
      <div class="avatar-circle" style="width:48px; height:48px;">${esc(initialOf(t.partner_name))}</div>
      <div style="flex:1; min-width:0;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <strong style="font-size:15px;">${esc(t.partner_name)}</strong>
          ${t.active_track ? `<span class="feeling-chip" style="max-width:150px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">▶ ${esc(t.active_track)}</span>` : ""}
        </div>
        <div class="body-muted" style="font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:3px;">
          ${esc(t.last_message)}
        </div>
      </div>
    `;
    row.onclick = () => startChatWith(t.partner_uid, t.partner_name, t.partner_avatar);
    tList.appendChild(row);
  });
}

document.getElementById("chatSearchInput").oninput = renderInbox;

async function startChatWith(partnerUid, partnerName, partnerAvatar = "", autoTrack = null) {
  const summary = await invoke("open_chat_thread", {
    partnerUid,
    partnerName,
    partnerAvatar: partnerAvatar || ""
  });
  activeChat = summary;
  songPickerTarget = "chat";
  activeAudioOwner = "chat";
  document.getElementById("chatPartnerName").textContent = summary.partner_name;
  document.getElementById("chatMessages").innerHTML = "";
  document.getElementById("chatOverlay").classList.add("open");
  refreshYoutubeStagePlacement();
  updateMiniPlayerUI();

  if (autoTrack) {
    await applyTrackToActiveRoom(autoTrack);
  }
}

// Thu nhỏ cửa sổ Messenger nhưng vẫn giữ đồng bộ nhạc qua Mini-Player nổi
document.getElementById("closeChatBtn").onclick = () => {
  document.getElementById("chatOverlay").classList.remove("open");
  refreshYoutubeStagePlacement();
  updateMiniPlayerUI();
  refreshInbox();
};

// Tự nhận diện link YouTube ngay khi dán vào ô nhập tin nhắn Messenger
document.getElementById("chatMsgInput").oninput = async (e) => {
  const hint = document.getElementById("chatSmartLinkHint");
  const url = quickDetectYoutubeUrl(e.target.value);
  if (!url) {
    detectedChatTrack = null;
    hint.classList.remove("visible");
    return;
  }
  try {
    const info = await invoke("resolve_youtube_link", { input: url });
    detectedChatTrack = {
      source_type: "youtube",
      youtube_id: info.video_id,
      thumbnail_url: info.thumbnail_url,
      title: info.title,
      artist: info.artist,
      url: info.canonical_url
    };
    document.getElementById("chatSmartLinkText").textContent = `🎵 ${info.source_label}: ${info.title}`;
    hint.classList.add("visible");
  } catch (_) {
    detectedChatTrack = null;
    hint.classList.remove("visible");
  }
};

document.getElementById("chatSmartPlayNowBtn").onclick = async () => {
  if (!detectedChatTrack || !activeChat) return;
  audioUnlockedByGesture = true;
  const track = detectedChatTrack;
  await applyTrackToActiveRoom(track);
  await invoke("send_chat_message", {
    threadId: activeChat.thread_id,
    partnerUid: activeChat.partner_uid,
    partnerName: activeChat.partner_name,
    kind: "music_invite",
    content: `Đã bật nghe chung: ${track.title}`,
    stickerId: null,
    replyPreview: null,
    sharedTrack: {
      id: `share_${Date.now()}`,
      source_type: "youtube",
      youtube_id: track.youtube_id,
      thumbnail_url: track.thumbnail_url,
      track_title: track.title,
      track_artist: track.artist,
      stream_url: track.url,
      added_by: currentUser.display_name,
      added_at_ms: Date.now()
    }
  });
  document.getElementById("chatMsgInput").value = "";
  detectedChatTrack = null;
  document.getElementById("chatSmartLinkHint").classList.remove("visible");
};

function renderMessageList(container, messages, roomType) {
  container.innerHTML = "";
  messages.forEach(m => {
    if (m.kind === "sticker" && !playedStickerMsgIds.has(m.id)) {
      playedStickerMsgIds.add(m.id);
      playVoiceSticker(m.sticker_id);
    } else {
      playedStickerMsgIds.add(m.id);
    }

    const div = document.createElement("div");
    const isMe = currentUser && m.sender_uid === currentUser.uid;
    if (m.kind === "system") {
      div.className = "msg-bubble system";
      div.textContent = m.content;
    } else {
      div.className = `msg-bubble ${isMe ? "me" : "them"}`;
      if (m.reply_preview) {
        const rep = document.createElement("div");
        rep.className = "msg-reply-tag";
        rep.textContent = `↩ ${m.reply_preview}`;
        div.appendChild(rep);
      }
      if (m.content) {
        const txt = document.createElement("div");
        txt.textContent = m.kind === "sticker" ? `🔊 ${m.content}` : m.content;
        div.appendChild(txt);
      }

      // Thẻ mời nghe chung YouTube / YouTube Music nhúng ngay trong bong bóng tin nhắn
      if (m.shared_track && m.shared_track.track_title) {
        const st = m.shared_track;
        const card = document.createElement("div");
        card.className = "chat-music-card";
        card.innerHTML = `
          <div class="chat-music-card-top">
            ${st.thumbnail_url ? `<img class="thumb-squircle" style="width:42px;height:42px;" src="${esc(st.thumbnail_url)}" alt="yt" />` : ""}
            <div style="min-width:0; flex:1;">
              <div style="font-weight:800; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(st.track_title)}</div>
              <div style="font-size:11px; opacity:0.85; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(st.track_artist)}</div>
            </div>
          </div>
          <div class="chat-music-card-actions">
            <button class="invite-play">🎧 Nghe chung</button>
            <button class="invite-queue">➕ Hàng đợi</button>
          </div>
        `;
        const trackObj = {
          source_type: st.source_type || "youtube",
          youtube_id: st.youtube_id || null,
          thumbnail_url: st.thumbnail_url || "",
          title: st.track_title,
          artist: st.track_artist,
          url: st.stream_url
        };
        card.querySelector(".invite-play").onclick = (ev) => {
          ev.stopPropagation();
          audioUnlockedByGesture = true;
          songPickerTarget = roomType;
          applyTrackToActiveRoom(trackObj);
        };
        card.querySelector(".invite-queue").onclick = (ev) => {
          ev.stopPropagation();
          addTrackToRoomQueue(roomType, trackObj);
        };
        div.appendChild(card);
      }

      if (roomType === "chat") {
        div.onclick = () => {
          replyQuote = `${m.sender_name}: ${(m.content || "").slice(0, 36)}`;
          document.getElementById("replyText").textContent = `Trả lời ${replyQuote}`;
          document.getElementById("replyBanner").style.display = "flex";
        };
      }
    }
    container.appendChild(div);
  });
  container.scrollTop = container.scrollHeight;
}

document.getElementById("cancelReplyBtn").onclick = () => {
  replyQuote = null;
  document.getElementById("replyBanner").style.display = "none";
};

document.getElementById("chatSendBtn").onclick = async () => {
  if (!activeChat) return;
  const inp = document.getElementById("chatMsgInput");
  const text = inp.value.trim();
  if (!text) return;
  inp.value = "";
  document.getElementById("chatSmartLinkHint").classList.remove("visible");

  const rep = replyQuote;
  replyQuote = null;
  document.getElementById("replyBanner").style.display = "none";

  // Nếu trong tin nhắn có chứa link YouTube / YT Music -> Tự động đính kèm thẻ nhạc tương tác!
  let sharedTrack = null;
  const foundUrl = quickDetectYoutubeUrl(text);
  if (foundUrl) {
    try {
      const info = await invoke("resolve_youtube_link", { input: foundUrl });
      sharedTrack = {
        id: `share_${Date.now()}`,
        source_type: "youtube",
        youtube_id: info.video_id,
        thumbnail_url: info.thumbnail_url,
        track_title: info.title,
        track_artist: info.artist,
        stream_url: info.canonical_url,
        added_by: currentUser.display_name,
        added_at_ms: Date.now()
      };
    } catch (_) {}
  }
  detectedChatTrack = null;

  await invoke("send_chat_message", {
    threadId: activeChat.thread_id,
    partnerUid: activeChat.partner_uid,
    partnerName: activeChat.partner_name,
    kind: sharedTrack ? "music_invite" : "text",
    content: text,
    stickerId: null,
    replyPreview: rep,
    sharedTrack
  });
};

// ==================== ĐỒNG BỘ PHÁT NHẠC & HÀNG ĐỢI 2 CHIỀU ====================

function syncMediaWithPayload(owner, payload) {
  roomQueues[owner] = payload.queue || [];
  if (owner === "chat") {
    document.getElementById("chatQueueBtn").textContent = `📋 Hàng đợi (${roomQueues.chat.length})`;
  } else {
    document.getElementById("stQueueBtn").textContent = `📋 Hàng đợi (${roomQueues.stranger.length})`;
  }
  if (document.getElementById("queueSheet").classList.contains("open") && songPickerTarget === owner) {
    renderQueueSheetList(owner);
  }

  if (activeAudioOwner !== owner || !payload.music) return;
  const m = payload.music;
  const isYt = m.source_type === "youtube" || !!m.youtube_id;

  currentTrackMeta = {
    source_type: isYt ? "youtube" : "audio",
    youtube_id: m.youtube_id || null,
    thumbnail_url: m.thumbnail_url || (m.youtube_id ? `https://i.ytimg.com/vi/${m.youtube_id}/hqdefault.jpg` : ""),
    title: m.track_title,
    artist: m.track_artist,
    url: m.stream_url
  };

  applyingRemoteUntil = Date.now() + 1100;

  if (isYt && m.youtube_id) {
    audio.pause();
    const expectedSec = (payload.expected_position_ms || 0) / 1000;
    if (YTEngine.currentVideoId !== m.youtube_id) {
      YTEngine.load(m.youtube_id, expectedSec, m.is_playing);
    } else {
      if (!isDraggingSeek && YTEngine.duration > 0) {
        const drift = Math.abs(YTEngine.currentTime - expectedSec);
        if (drift > 2.4) {
          YTEngine.seek(expectedSec);
        }
      }
      if (m.is_playing && !YTEngine.isPlaying()) {
        if (audioUnlockedByGesture) {
          YTEngine.play();
        } else {
          document.getElementById(owner === "chat" ? "chatUnlockAudioBtn" : "stUnlockAudioBtn").classList.add("show");
        }
      } else if (!m.is_playing && YTEngine.isPlaying()) {
        YTEngine.pause();
      }
    }
  } else {
    YTEngine.pause();
    if (m.stream_url && audio.src !== m.stream_url) {
      audio.src = m.stream_url;
    }
    if (!isDraggingSeek && m.stream_url) {
      const driftMs = Math.abs(audio.currentTime * 1000 - payload.expected_position_ms);
      if (driftMs > 1800) {
        audio.currentTime = payload.expected_position_ms / 1000;
      }
    }
    if (m.is_playing && audio.paused && m.stream_url) {
      audio.play().catch(() => {
        document.getElementById(owner === "chat" ? "chatUnlockAudioBtn" : "stUnlockAudioBtn").classList.add("show");
      });
    } else if (!m.is_playing && !audio.paused) {
      audio.pause();
    }
  }

  refreshYoutubeStagePlacement();
  updateMiniPlayerUI();
}

listen("chat-sync", ({ payload }) => {
  if (!activeChat || payload.room_id !== activeChat.thread_id) return;
  renderMessageList(document.getElementById("chatMessages"), payload.messages, "chat");

  if (payload.music) {
    const m = payload.music;
    const isYt = m.source_type === "youtube" || !!m.youtube_id;
    const thumb = m.thumbnail_url || (m.youtube_id ? `https://i.ytimg.com/vi/${m.youtube_id}/hqdefault.jpg` : "");
    if (thumb) document.getElementById("chatTrackThumb").src = thumb;
    document.getElementById("chatSourceBadge").textContent =
      isYt ? (m.stream_url?.includes("music.youtube") ? "▶ YT Music" : "▶ YouTube") : "🎵 Audio";
    document.getElementById("chatTrackTitle").textContent = m.track_title;
    document.getElementById("chatTrackSub").textContent =
      `${m.track_artist || "Latte"} • Đồng bộ bởi ${m.updated_by}`;
    const playBtn = document.getElementById("chatPlayBtn");
    playBtn.textContent = m.is_playing ? "⏸" : "▶";
    playBtn.classList.toggle("playing", m.is_playing);
  }
  syncMediaWithPayload("chat", payload);
});

listen("stranger-sync", ({ payload }) => {
  if (payload.room_id !== activeStranger.room_id) return;
  if (payload.partner_uid) activeStranger.partner_uid = payload.partner_uid;
  if (payload.partner_name) {
    activeStranger.partner_name = payload.partner_name;
    document.getElementById("strangerPartnerName").textContent = payload.partner_name;
  }
  if (payload.partner_note) {
    document.getElementById("strangerPartnerNote").textContent = payload.partner_note;
  }

  renderMessageList(document.getElementById("strangerMessages"), payload.messages, "stranger");

  if (payload.music) {
    const m = payload.music;
    const isYt = m.source_type === "youtube" || !!m.youtube_id;
    const thumb = m.thumbnail_url || (m.youtube_id ? `https://i.ytimg.com/vi/${m.youtube_id}/hqdefault.jpg` : "");
    const coverEl = document.getElementById("strangerVinylCover");
    const emojiEl = document.getElementById("strangerVinylEmoji");
    if (thumb) {
      coverEl.src = thumb;
      coverEl.classList.add("loaded");
      emojiEl.style.display = "none";
    } else {
      coverEl.classList.remove("loaded");
      emojiEl.style.display = "block";
    }
    document.getElementById("stSourceBadge").textContent =
      isYt ? (m.stream_url?.includes("music.youtube") ? "▶ YouTube Music" : "▶ YouTube") : "🎵 Audio";
    document.getElementById("stTrackTitle").textContent = m.track_title;
    document.getElementById("stTrackMeta").textContent =
      `${m.track_artist || "Latte"} • Đồng bộ bởi ${m.updated_by}`;
    const playBtn = document.getElementById("stPlayBtn");
    playBtn.textContent = m.is_playing ? "⏸" : "▶";
    playBtn.classList.toggle("playing", m.is_playing);
    document.getElementById("strangerVinyl").classList.toggle("spinning", m.is_playing);
  }
  syncMediaWithPayload("stranger", payload);
});

function onUnifiedTimeUpdate() {
  if (isDraggingSeek) return;
  const isYt = currentTrackMeta.source_type === "youtube";
  const cur = isYt ? YTEngine.currentTime : (audio.currentTime || 0);
  const dur = isYt ? YTEngine.duration : (audio.duration || 0);
  const pct = dur > 0 ? (cur / dur) * 100 : 0;
  const durLabel = dur > 0 ? fmtTime(dur) : "LIVE";

  if (activeAudioOwner === "chat") {
    document.getElementById("chatCurTime").textContent = fmtTime(cur);
    document.getElementById("chatDurTime").textContent = durLabel;
    document.getElementById("chatSeekSlider").value = pct;
  } else if (activeAudioOwner === "stranger") {
    document.getElementById("stCurTime").textContent = fmtTime(cur);
    document.getElementById("stDurTime").textContent = durLabel;
    document.getElementById("stSeekSlider").value = pct;
  }
}

audio.ontimeupdate = onUnifiedTimeUpdate;
audio.onended = () => {
  const rid = activeAudioOwner === "chat" ? activeChat?.thread_id : activeStranger.room_id;
  if (activeAudioOwner && rid) {
    invoke("play_next_in_queue", { targetType: activeAudioOwner, roomId: rid }).catch(() => {});
  }
};

async function broadcastMusicState(targetType, roomId, isPlaying, posMs) {
  await invoke("sync_room_music", {
    targetType,
    roomId,
    sourceType: currentTrackMeta.source_type || "youtube",
    youtubeId: currentTrackMeta.youtube_id || null,
    thumbnailUrl: currentTrackMeta.thumbnail_url || null,
    trackTitle: currentTrackMeta.title,
    trackArtist: currentTrackMeta.artist,
    streamUrl: currentTrackMeta.url,
    positionMs: Math.floor(Math.max(0, posMs)),
    isPlaying
  });
}

async function applyTrackToActiveRoom(song) {
  currentTrackMeta = {
    source_type: song.source_type || (song.youtube_id ? "youtube" : "audio"),
    youtube_id: song.youtube_id || null,
    thumbnail_url: song.thumbnail_url || (song.youtube_id ? `https://i.ytimg.com/vi/${song.youtube_id}/hqdefault.jpg` : ""),
    title: song.title,
    artist: song.artist,
    url: song.url
  };

  if (currentTrackMeta.source_type === "youtube" && currentTrackMeta.youtube_id) {
    YTEngine.load(currentTrackMeta.youtube_id, 0, true);
  } else {
    YTEngine.pause();
    audio.src = currentTrackMeta.url;
    await audio.play().catch(() => {});
  }

  if (songPickerTarget === "chat" && activeChat) {
    activeAudioOwner = "chat";
    await broadcastMusicState("chat", activeChat.thread_id, true, 0);
  } else if (songPickerTarget === "stranger" && activeStranger.room_id) {
    activeAudioOwner = "stranger";
    await broadcastMusicState("stranger", activeStranger.room_id, true, 0);
  }
  refreshYoutubeStagePlacement();
  updateMiniPlayerUI();
}

async function toggleRoomPlayPause(owner, roomId) {
  audioUnlockedByGesture = true;
  hideUnlockBanners();
  activeAudioOwner = owner;

  if (currentTrackMeta.source_type === "youtube" && currentTrackMeta.youtube_id) {
    const nextPlay = !YTEngine.isPlaying();
    if (YTEngine.currentVideoId !== currentTrackMeta.youtube_id) {
      YTEngine.load(currentTrackMeta.youtube_id, 0, true);
      await broadcastMusicState(owner, roomId, true, 0);
      return;
    }
    if (nextPlay) YTEngine.play();
    else YTEngine.pause();
    await broadcastMusicState(owner, roomId, nextPlay, YTEngine.currentTime * 1000);
  } else {
    if (!audio.src) audio.src = currentTrackMeta.url;
    if (audio.paused) await audio.play().catch(() => {});
    else audio.pause();
    await broadcastMusicState(owner, roomId, !audio.paused, audio.currentTime * 1000);
  }
}

document.getElementById("chatPlayBtn").onclick = () => {
  if (activeChat) toggleRoomPlayPause("chat", activeChat.thread_id);
};

document.getElementById("stPlayBtn").onclick = () => {
  if (activeStranger.room_id) toggleRoomPlayPause("stranger", activeStranger.room_id);
};

document.getElementById("chatNextBtn").onclick = async () => {
  if (!activeChat) return;
  const next = await invoke("play_next_in_queue", { targetType: "chat", roomId: activeChat.thread_id });
  if (!next) {
    songPickerTarget = "chat";
    document.getElementById("songPickerSheet").classList.add("open");
  }
};

document.getElementById("stNextBtn").onclick = async () => {
  if (!activeStranger.room_id) return;
  const next = await invoke("play_next_in_queue", { targetType: "stranger", roomId: activeStranger.room_id });
  if (!next) {
    songPickerTarget = "stranger";
    document.getElementById("songPickerSheet").classList.add("open");
  }
};

[
  { id: "chatSeekSlider", type: "chat" },
  { id: "stSeekSlider", type: "stranger" }
].forEach(({ id, type }) => {
  const slider = document.getElementById(id);
  slider.onpointerdown = () => { isDraggingSeek = true; };
  slider.onchange = async () => {
    const isYt = currentTrackMeta.source_type === "youtube";
    const dur = isYt ? YTEngine.duration : (audio.duration || 0);
    if (dur <= 0) {
      isDraggingSeek = false;
      return;
    }
    const newSec = (Number(slider.value) / 100) * dur;
    if (isYt) YTEngine.seek(newSec);
    else audio.currentTime = newSec;
    isDraggingSeek = false;

    const rid = type === "chat" ? activeChat?.thread_id : activeStranger.room_id;
    if (rid) {
      const playing = isYt ? YTEngine.isPlaying() : !audio.paused;
      await broadcastMusicState(type, rid, playing, newSec * 1000);
    }
  };
});

// ==================== QUẢN LÝ HÀNG ĐỢI NGHE CHUNG (SHARED QUEUE) ====================

async function addTrackToRoomQueue(targetType, song) {
  const rid = targetType === "chat" ? activeChat?.thread_id : activeStranger.room_id;
  if (!rid) return;
  await invoke("enqueue_room_track", {
    targetType,
    roomId: rid,
    sourceType: song.source_type || "youtube",
    youtubeId: song.youtube_id || null,
    thumbnailUrl: song.thumbnail_url || null,
    trackTitle: song.title,
    trackArtist: song.artist,
    streamUrl: song.url
  });
}

function renderQueueSheetList(owner) {
  const list = document.getElementById("queueListContainer");
  list.innerHTML = "";
  const items = roomQueues[owner] || [];
  if (items.length === 0) {
    list.innerHTML = `<p class="body-muted" style="text-align:center; padding:18px;">Hàng đợi đang trống. Hãy dán thêm link YouTube / YouTube Music để phát nối tiếp tự động!</p>`;
    return;
  }
  const rid = owner === "chat" ? activeChat?.thread_id : activeStranger.room_id;
  items.forEach((q, idx) => {
    const row = document.createElement("div");
    row.className = "thread-row";
    row.style.padding = "10px 12px";
    row.innerHTML = `
      <span style="font-weight:800; font-size:13px; opacity:0.7;">#${idx + 1}</span>
      ${q.thumbnail_url ? `<img class="thumb-squircle" style="width:42px;height:42px;" src="${esc(q.thumbnail_url)}" alt="yt" />` : ""}
      <div style="flex:1; min-width:0;">
        <div style="font-weight:700; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(q.track_title)}</div>
        <div class="body-muted" style="font-size:11px;">Thêm bởi ${esc(q.added_by)}</div>
      </div>
      <button class="icon-pill del-q" style="height:30px;">✕</button>
    `;
    row.querySelector(".del-q").onclick = async (e) => {
      e.stopPropagation();
      if (rid) {
        await invoke("remove_queue_track", { targetType: owner, roomId: rid, trackId: q.id });
      }
    };
    list.appendChild(row);
  });
}

document.getElementById("chatQueueBtn").onclick = () => {
  songPickerTarget = "chat";
  renderQueueSheetList("chat");
  document.getElementById("queueSheet").classList.add("open");
};

document.getElementById("stQueueBtn").onclick = () => {
  songPickerTarget = "stranger";
  renderQueueSheetList("stranger");
  document.getElementById("queueSheet").classList.add("open");
};

document.getElementById("closeQueueSheetBtn").onclick = () => {
  document.getElementById("queueSheet").classList.remove("open");
};

document.getElementById("queueAddMoreBtn").onclick = () => {
  document.getElementById("queueSheet").classList.remove("open");
  document.getElementById("songPickerSheet").classList.add("open");
};

document.getElementById("chatPickSongBtn").onclick = () => {
  songPickerTarget = "chat";
  document.getElementById("songPickerSheet").classList.add("open");
};
document.getElementById("stPickSongBtn").onclick = () => {
  songPickerTarget = "stranger";
  document.getElementById("songPickerSheet").classList.add("open");
};
document.getElementById("closeSongSheetBtn").onclick = () => {
  document.getElementById("songPickerSheet").classList.remove("open");
};

document.querySelectorAll(".sticker-pill").forEach(btn => {
  btn.onclick = async () => {
    const sid = btn.dataset.sid;
    const label = btn.textContent;
    if (btn.dataset.target === "chat" && activeChat) {
      await invoke("send_chat_message", {
        threadId: activeChat.thread_id,
        partnerUid: activeChat.partner_uid,
        partnerName: activeChat.partner_name,
        kind: "sticker",
        content: label,
        stickerId: sid,
        replyPreview: null,
        sharedTrack: null
      });
    } else if (btn.dataset.target === "stranger" && activeStranger.room_id) {
      await invoke("send_stranger_message", {
        roomId: activeStranger.room_id,
        kind: "sticker",
        content: label,
        stickerId: sid,
        sharedTrack: null
      });
    }
  };
});

// ==================== TAB 3: LÀM QUEN VỚI NGƯỜI LẠ (MOCHA) ====================

document.querySelectorAll(".genre-pill").forEach(pill => {
  pill.onclick = () => {
    document.querySelectorAll(".genre-pill").forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    selectedGenre = pill.dataset.genre;
  };
});

function showStrangerRoom(roomId) {
  activeStranger.room_id = roomId;
  songPickerTarget = "stranger";
  activeAudioOwner = "stranger";
  document.getElementById("strangerLobby").style.display = "none";
  document.getElementById("strangerRoom").style.display = "flex";
  refreshYoutubeStagePlacement();
  updateMiniPlayerUI();
}

document.getElementById("findStrangerBtn").onclick = async () => {
  audioUnlockedByGesture = true;
  const btn = document.getElementById("findStrangerBtn");
  const statusEl = document.getElementById("strangerMatchStatus");
  try {
    btn.disabled = true;
    statusEl.textContent = "Đang dò tần số người có cùng gu nhạc...";
    const moodNote = document.getElementById("strangerMoodInput").value;
    const res = await invoke("find_stranger", { genre: selectedGenre, moodNote });
    if (res !== "WAITING") {
      btn.disabled = false;
      statusEl.textContent = "";
      showStrangerRoom(res);
    }
  } catch (err) {
    btn.disabled = false;
    statusEl.textContent = String(err);
  }
};

listen("stranger-matched", ({ payload }) => {
  document.getElementById("findStrangerBtn").disabled = false;
  document.getElementById("strangerMatchStatus").textContent = "";
  showStrangerRoom(payload);
});

listen("stranger-timeout", () => {
  document.getElementById("findStrangerBtn").disabled = false;
  document.getElementById("strangerMatchStatus").textContent =
    "Chưa bắt gặp ai cùng tần số lúc này. Hãy thử quét lại nhé!";
});

document.getElementById("strangerSendBtn").onclick = async () => {
  if (!activeStranger.room_id) return;
  const inp = document.getElementById("strangerMsgInput");
  const text = inp.value.trim();
  if (!text) return;
  inp.value = "";

  let sharedTrack = null;
  const foundUrl = quickDetectYoutubeUrl(text);
  if (foundUrl) {
    try {
      const info = await invoke("resolve_youtube_link", { input: foundUrl });
      sharedTrack = {
        id: `share_${Date.now()}`,
        source_type: "youtube",
        youtube_id: info.video_id,
        thumbnail_url: info.thumbnail_url,
        track_title: info.title,
        track_artist: info.artist,
        stream_url: info.canonical_url,
        added_by: currentUser.display_name,
        added_at_ms: Date.now()
      };
    } catch (_) {}
  }

  await invoke("send_stranger_message", {
    roomId: activeStranger.room_id,
    kind: sharedTrack ? "music_invite" : "text",
    content: text,
    stickerId: null,
    sharedTrack
  });
};

document.getElementById("promoteFriendBtn").onclick = async () => {
  if (!activeStranger.room_id || !activeStranger.partner_uid) return;
  const summary = await invoke("promote_stranger_to_friend", {
    roomId: activeStranger.room_id,
    partnerUid: activeStranger.partner_uid,
    partnerName: activeStranger.partner_name
  });
  activeStranger.room_id = null;
  document.getElementById("strangerRoom").style.display = "none";
  document.getElementById("strangerLobby").style.display = "flex";

  switchTab("tabChat");
  activeChat = summary;
  songPickerTarget = "chat";
  activeAudioOwner = "chat";
  document.getElementById("chatPartnerName").textContent = summary.partner_name;
  document.getElementById("chatOverlay").classList.add("open");
  refreshYoutubeStagePlacement();
  updateMiniPlayerUI();
};

document.getElementById("leaveStrangerBtn").onclick = async () => {
  audio.pause();
  YTEngine.pause();
  await invoke("leave_stranger_room");
  activeStranger.room_id = null;
  if (activeAudioOwner === "stranger") activeAudioOwner = null;
  document.getElementById("strangerRoom").style.display = "none";
  document.getElementById("strangerLobby").style.display = "flex";
  refreshYoutubeStagePlacement();
  updateMiniPlayerUI();
};
