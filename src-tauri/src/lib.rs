use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, State};
use tokio::sync::RwLock;
use tokio::time::{sleep, Duration};
use uuid::Uuid;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FirebaseConfig {
    pub project_id: String,
    pub api_key: String,
    pub db_url: String,
    pub auth_bridge_url: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LatteUser {
    pub uid: String,
    pub display_name: String,
    pub avatar_url: String,
    pub note: String,
    pub id_token: String,
    pub is_demo: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BootStatus {
    pub has_compiled_firebase: bool,
    pub yt_bridge_url: String,
    pub user: Option<LatteUser>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct YoutubeTrackInfo {
    pub video_id: String,
    pub title: String,
    pub artist: String,
    pub thumbnail_url: String,
    pub canonical_url: String,
    pub source_label: String, // "YouTube Music" | "YouTube"
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct QueueTrack {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub source_type: String, // "youtube" | "audio"
    #[serde(default)]
    pub youtube_id: Option<String>,
    #[serde(default)]
    pub thumbnail_url: Option<String>,
    #[serde(default)]
    pub track_title: String,
    #[serde(default)]
    pub track_artist: String,
    #[serde(default)]
    pub stream_url: String,
    #[serde(default)]
    pub added_by: String,
    #[serde(default)]
    pub added_at_ms: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct UserSummary {
    #[serde(default)]
    pub uid: String,
    #[serde(default)]
    pub display_name: String,
    #[serde(default)]
    pub avatar_url: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub last_online_ms: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct FeedComment {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub author_uid: String,
    #[serde(default)]
    pub author_name: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub created_at_ms: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct FeedPost {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub author_uid: String,
    #[serde(default)]
    pub author_name: String,
    #[serde(default)]
    pub author_avatar: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub feeling: Option<String>,
    #[serde(default)]
    pub music_source: Option<String>, // "youtube" | "audio"
    #[serde(default)]
    pub music_youtube_id: Option<String>,
    #[serde(default)]
    pub music_thumbnail: Option<String>,
    #[serde(default)]
    pub music_title: Option<String>,
    #[serde(default)]
    pub music_artist: Option<String>,
    #[serde(default)]
    pub music_url: Option<String>,
    #[serde(default)]
    pub created_at_ms: u64,
    #[serde(default)]
    pub reactions: HashMap<String, String>,
    #[serde(default)]
    pub comments: HashMap<String, FeedComment>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct MusicState {
    #[serde(default)]
    pub source_type: String, // "youtube" | "audio"
    #[serde(default)]
    pub youtube_id: Option<String>,
    #[serde(default)]
    pub thumbnail_url: Option<String>,
    #[serde(default)]
    pub track_title: String,
    #[serde(default)]
    pub track_artist: String,
    #[serde(default)]
    pub stream_url: String,
    #[serde(default)]
    pub position_ms: u64,
    #[serde(default)]
    pub is_playing: bool,
    #[serde(default)]
    pub updated_at_ms: u64,
    #[serde(default)]
    pub updated_by: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct ChatMessage {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub sender_uid: String,
    #[serde(default)]
    pub sender_name: String,
    #[serde(default)]
    pub kind: String, // "text" | "sticker" | "system" | "music_invite"
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub sticker_id: Option<String>,
    #[serde(default)]
    pub reply_preview: Option<String>,
    #[serde(default)]
    pub shared_track: Option<QueueTrack>,
    #[serde(default)]
    pub sent_at_ms: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct ThreadSummary {
    #[serde(default)]
    pub thread_id: String,
    #[serde(default)]
    pub partner_uid: String,
    #[serde(default)]
    pub partner_name: String,
    #[serde(default)]
    pub partner_avatar: String,
    #[serde(default)]
    pub last_message: String,
    #[serde(default)]
    pub active_track: Option<String>,
    #[serde(default)]
    pub updated_at_ms: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct InboxPayload {
    pub online_users: Vec<UserSummary>,
    pub threads: Vec<ThreadSummary>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct StrangerRoomMeta {
    #[serde(default)]
    pub host_uid: String,
    #[serde(default)]
    pub host_name: String,
    #[serde(default)]
    pub host_note: String,
    #[serde(default)]
    pub guest_uid: String,
    #[serde(default)]
    pub guest_name: String,
    #[serde(default)]
    pub guest_note: String,
    #[serde(default)]
    pub genre: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct RoomSnapshot {
    #[serde(default)]
    meta: Option<StrangerRoomMeta>,
    #[serde(default)]
    music: Option<MusicState>,
    #[serde(default)]
    queue: Option<HashMap<String, QueueTrack>>,
    #[serde(default)]
    messages: Option<HashMap<String, ChatMessage>>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RoomSyncPayload {
    pub room_id: String,
    pub partner_uid: Option<String>,
    pub partner_name: Option<String>,
    pub partner_note: Option<String>,
    pub music: Option<MusicState>,
    pub queue: Vec<QueueTrack>,
    pub expected_position_ms: u64,
    pub messages: Vec<ChatMessage>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct QueueEntry {
    uid: String,
    display_name: String,
    mood_note: String,
    joined_at_ms: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AuthStartResponse {
    pub session_id: String,
    pub login_url: String,
}

pub struct DemoRoomData {
    pub music: Option<MusicState>,
    pub queue: Vec<QueueTrack>,
    pub messages: Vec<ChatMessage>,
}

pub struct DemoStore {
    pub posts: Vec<FeedPost>,
    pub users: Vec<UserSummary>,
    pub threads: HashMap<String, ThreadSummary>,
    pub chat_rooms: HashMap<String, DemoRoomData>,
    pub stranger_room: Option<(String, StrangerRoomMeta, DemoRoomData)>,
}

impl DemoStore {
    fn seeded() -> Self {
        let now = now_ms();
        let users = vec![
            UserSummary {
                uid: "demo_minh_anh".into(),
                display_name: "Minh Anh".into(),
                avatar_url: "".into(),
                note: "Đang nghe Lofi Girl trên YT Music 🎧".into(),
                last_online_ms: now,
            },
            UserSummary {
                uid: "demo_hoang_nam".into(),
                display_name: "Hoàng Nam".into(),
                avatar_url: "".into(),
                note: "Gửi link YouTube vào chat nghe chung nhé 🎸".into(),
                last_online_ms: now,
            },
            UserSummary {
                uid: "demo_thao_vy".into(),
                display_name: "Thảo Vy".into(),
                avatar_url: "".into(),
                note: "Cà phê tối & Synthwave Chill ☕".into(),
                last_online_ms: now,
            },
        ];

        let mut r1 = HashMap::new();
        r1.insert("demo_hoang_nam".into(), "love".into());
        r1.insert("demo_thao_vy".into(), "care".into());

        let mut c1 = HashMap::new();
        c1.insert(
            "cmt_1".into(),
            FeedComment {
                id: "cmt_1".into(),
                author_uid: "demo_hoang_nam".into(),
                author_name: "Hoàng Nam".into(),
                text: "Kênh Lofi trên YouTube Music này nghe học bài hay tâm sự đêm khuya đều hợp cực!".into(),
                created_at_ms: now.saturating_sub(600_000),
            },
        );

        let posts = vec![
            FeedPost {
                id: "post_seed_1".into(),
                author_uid: "demo_minh_anh".into(),
                author_name: "Minh Anh".into(),
                author_avatar: "".into(),
                content: "Mình vừa dán link YouTube Music này lên Bảng tin. Bấm nút Nghe chung bên dưới để vào thẳng phòng Messenger nghe đồng bộ hoặc bật xem MV luôn nhé!".into(),
                feeling: Some("Đang chill YT Music ☕".into()),
                music_source: Some("youtube".into()),
                music_youtube_id: Some("jfKfPfyJRdk".into()),
                music_thumbnail: Some("https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg".into()),
                music_title: Some("lofi hip hop radio 📚 beats to relax/study to".into()),
                music_artist: Some("Lofi Girl • YouTube Music".into()),
                music_url: Some("https://music.youtube.com/watch?v=jfKfPfyJRdk".into()),
                created_at_ms: now.saturating_sub(1_200_000),
                reactions: r1,
                comments: c1,
            },
            FeedPost {
                id: "post_seed_2".into(),
                author_uid: "demo_thao_vy".into(),
                author_name: "Thảo Vy".into(),
                author_avatar: "".into(),
                content: "Đêm se lạnh nghe Synthwave radio hay bản Acoustic này đều mê. Ai rảnh vào phòng nghe chung với mình nha!".into(),
                feeling: Some("Tìm bạn cùng tần số 🌙".into()),
                music_source: Some("youtube".into()),
                music_youtube_id: Some("4xDzrJKXOOY".into()),
                music_thumbnail: Some("https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg".into()),
                music_title: Some("synthwave radio 🌌 beats to chill/game to".into()),
                music_artist: Some("Lofi Girl • YouTube".into()),
                music_url: Some("https://www.youtube.com/watch?v=4xDzrJKXOOY".into()),
                created_at_ms: now.saturating_sub(3_600_000),
                reactions: HashMap::new(),
                comments: HashMap::new(),
            },
        ];

        Self {
            posts,
            users,
            threads: HashMap::new(),
            chat_rooms: HashMap::new(),
            stranger_room: None,
        }
    }
}

pub struct AppState {
    pub client: reqwest::Client,
    pub config: RwLock<FirebaseConfig>,
    pub has_compiled_firebase: bool,
    pub user: RwLock<Option<LatteUser>>,
    pub active_chat_id: RwLock<Option<String>>,
    pub active_stranger_id: RwLock<Option<String>>,
    pub chat_stop_flag: RwLock<Option<Arc<AtomicBool>>>,
    pub stranger_stop_flag: RwLock<Option<Arc<AtomicBool>>>,
    pub demo_store: RwLock<DemoStore>,
}

pub type SharedState = Arc<AppState>;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn dm_thread_id(uid_a: &str, uid_b: &str) -> String {
    if uid_a <= uid_b {
        format!("dm_{}_{}", uid_a, uid_b)
    } else {
        format!("dm_{}_{}", uid_b, uid_a)
    }
}

fn calc_expected_ms(music: &Option<MusicState>) -> u64 {
    if let Some(m) = music {
        if m.is_playing {
            m.position_ms + now_ms().saturating_sub(m.updated_at_ms)
        } else {
            m.position_ms
        }
    } else {
        0
    }
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn is_valid_yt_id(candidate: &str) -> bool {
    candidate.len() == 11
        && candidate
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Tách mã video 11 ký tự từ mọi biến thể link YouTube & YouTube Music (kể cả lẫn trong văn bản chat)
pub fn parse_youtube_link(raw: &str) -> Option<(String, bool)> {
    let trimmed = raw.trim();
    if is_valid_yt_id(trimmed) {
        return Some((trimmed.to_string(), false));
    }

    for token in trimmed.split_whitespace() {
        let clean = token.trim_matches(|c: char| {
            matches!(c, '(' | ')' | '[' | ']' | '<' | '>' | '"' | '\'' | ',' | ';')
        });
        let is_yt_music = clean.contains("music.youtube.com");

        if !clean.contains("youtube.com") && !clean.contains("youtu.be") {
            continue;
        }

        // Dạng ?v=VIDEO_ID hoặc &v=VIDEO_ID (youtube.com/watch?v=... & music.youtube.com/watch?v=...)
        if let Some(q_idx) = clean.find('?') {
            let query = &clean[q_idx + 1..];
            let query_no_hash = query.split('#').next().unwrap_or(query);
            for pair in query_no_hash.split('&') {
                if let Some(val) = pair.strip_prefix("v=") {
                    if val.len() >= 11 && is_valid_yt_id(&val[..11]) {
                        return Some((val[..11].to_string(), is_yt_music));
                    }
                }
            }
        }

        // Dạng rút gọn youtu.be/VIDEO_ID hoặc /shorts/VIDEO_ID, /embed/VIDEO_ID, /live/VIDEO_ID
        for marker in ["youtu.be/", "/shorts/", "/embed/", "/live/", "/v/"] {
            if let Some(idx) = clean.find(marker) {
                let rest = &clean[idx + marker.len()..];
                let seg = rest
                    .split(|c| c == '?' || c == '&' || c == '#' || c == '/')
                    .next()
                    .unwrap_or("");
                if seg.len() >= 11 && is_valid_yt_id(&seg[..11]) {
                    return Some((seg[..11].to_string(), is_yt_music));
                }
            }
        }
    }
    None
}

fn derive_yt_bridge_url(auth_bridge_url: &str) -> String {
    let trimmed = auth_bridge_url.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if let Some(base) = trimmed.strip_suffix("auth.html") {
        format!("{}yt-bridge.html", base)
    } else {
        String::new()
    }
}

#[tauri::command]
async fn resolve_youtube_link(
    input: String,
    state: State<'_, SharedState>,
) -> Result<YoutubeTrackInfo, String> {
    let (video_id, is_yt_music) = parse_youtube_link(&input).ok_or_else(|| {
        "Không nhận diện được đường dẫn YouTube hoặc YouTube Music hợp lệ.".to_string()
    })?;

    let source_label = if is_yt_music {
        "YouTube Music".to_string()
    } else {
        "YouTube".to_string()
    };

    let canonical_url = if is_yt_music {
        format!("https://music.youtube.com/watch?v={}", video_id)
    } else {
        format!("https://www.youtube.com/watch?v={}", video_id)
    };

    let fallback_thumb = format!("https://i.ytimg.com/vi/{}/hqdefault.jpg", video_id);
    let oembed_url = format!(
        "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={}&format=json",
        video_id
    );

    #[derive(Deserialize)]
    struct OEmbedResp {
        title: Option<String>,
        author_name: Option<String>,
        thumbnail_url: Option<String>,
    }

    if let Ok(resp) = state
        .client
        .get(&oembed_url)
        .timeout(Duration::from_secs(5))
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(meta) = resp.json::<OEmbedResp>().await {
                let raw_artist = meta
                    .author_name
                    .unwrap_or_else(|| source_label.clone())
                    .trim_end_matches(" - Topic")
                    .to_string();
                return Ok(YoutubeTrackInfo {
                    video_id,
                    title: meta
                        .title
                        .filter(|t| !t.trim().is_empty())
                        .unwrap_or_else(|| "Bản nhạc YouTube".to_string()),
                    artist: format!("{} • {}", raw_artist, source_label),
                    thumbnail_url: meta.thumbnail_url.unwrap_or(fallback_thumb),
                    canonical_url,
                    source_label,
                });
            }
        }
    }

    Ok(YoutubeTrackInfo {
        title: format!("Bản nhạc {} ({})", source_label, video_id),
        artist: source_label.clone(),
        thumbnail_url: fallback_thumb,
        video_id,
        canonical_url,
        source_label,
    })
}

#[tauri::command]
async fn get_boot_status(state: State<'_, SharedState>) -> Result<BootStatus, String> {
    let cfg = state.config.read().await;
    let ready = !cfg.api_key.is_empty() && !cfg.db_url.is_empty();
    let yt_bridge_url = derive_yt_bridge_url(&cfg.auth_bridge_url);
    let user = state.user.read().await.clone();
    Ok(BootStatus {
        has_compiled_firebase: state.has_compiled_firebase || ready,
        yt_bridge_url,
        user,
    })
}

#[tauri::command]
async fn save_firebase_config(
    project_id: String,
    api_key: String,
    db_url: String,
    auth_bridge_url: String,
    state: State<'_, SharedState>,
) -> Result<(), String> {
    let mut cfg = state.config.write().await;
    cfg.project_id = project_id.trim().to_string();
    cfg.api_key = api_key.trim().to_string();
    cfg.db_url = db_url.trim().trim_end_matches('/').to_string();
    cfg.auth_bridge_url = auth_bridge_url.trim().to_string();
    Ok(())
}

#[tauri::command]
async fn start_google_login(state: State<'_, SharedState>) -> Result<AuthStartResponse, String> {
    let cfg = state.config.read().await.clone();
    if cfg.api_key.is_empty() || cfg.db_url.is_empty() || cfg.auth_bridge_url.is_empty() {
        return Err("Ứng dụng chưa được nạp khóa Firebase trên GitHub Secrets. Bạn có thể bấm Dùng thử ngay bên dưới!".into());
    }
    let session_id = Uuid::new_v4().to_string();
    let login_url = format!(
        "{}#sid={}&projectId={}&apiKey={}&dbUrl={}",
        cfg.auth_bridge_url,
        percent_encode(&session_id),
        percent_encode(&cfg.project_id),
        percent_encode(&cfg.api_key),
        percent_encode(&cfg.db_url),
    );
    Ok(AuthStartResponse {
        session_id,
        login_url,
    })
}

#[tauri::command]
async fn poll_google_login(
    session_id: String,
    state: State<'_, SharedState>,
) -> Result<Option<LatteUser>, String> {
    let cfg = state.config.read().await.clone();
    let handoff_url = format!("{}/auth_sessions/{}.json", cfg.db_url, session_id);

    #[derive(Deserialize)]
    struct HandoffData {
        google_id_token: String,
    }

    let resp = state
        .client
        .get(&handoff_url)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let handoff: Option<HandoffData> = resp.json().await.unwrap_or(None);
    let Some(handoff) = handoff else {
        return Ok(None);
    };

    let _ = state.client.delete(&handoff_url).send().await;

    let idp_url = format!(
        "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key={}",
        cfg.api_key
    );
    let body = serde_json::json!({
        "postBody": format!("id_token={}&providerId=google.com", handoff.google_id_token),
        "requestUri": "http://localhost",
        "returnIdpCredential": true,
        "returnSecureToken": true
    });

    let auth_resp: serde_json::Value = state
        .client
        .post(&idp_url)
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    if let Some(err) = auth_resp.get("error") {
        return Err(format!("Lỗi xác thực Google: {}", err));
    }

    let uid = auth_resp["localId"].as_str().unwrap_or_default().to_string();
    let id_token = auth_resp["idToken"].as_str().unwrap_or_default().to_string();
    let display_name = auth_resp["displayName"]
        .as_str()
        .unwrap_or("Bạn Latte")
        .to_string();
    let avatar_url = auth_resp["photoUrl"].as_str().unwrap_or("").to_string();

    if uid.is_empty() || id_token.is_empty() {
        return Err("Không nhận được phiên đăng nhập hợp lệ.".into());
    }

    let note = "Đang nghe YouTube Music trên Latte 🎧".to_string();
    let user = LatteUser {
        uid: uid.clone(),
        display_name: display_name.clone(),
        avatar_url: avatar_url.clone(),
        note: note.clone(),
        id_token: id_token.clone(),
        is_demo: false,
    };

    let profile_url = format!("{}/users/{}.json?auth={}", cfg.db_url, uid, id_token);
    let _ = state
        .client
        .put(&profile_url)
        .json(&UserSummary {
            uid,
            display_name,
            avatar_url,
            note,
            last_online_ms: now_ms(),
        })
        .send()
        .await;

    *state.user.write().await = Some(user.clone());
    Ok(Some(user))
}

#[tauri::command]
async fn demo_login(nickname: String, state: State<'_, SharedState>) -> Result<LatteUser, String> {
    let clean = if nickname.trim().is_empty() {
        "Bạn Latte".to_string()
    } else {
        nickname.trim().to_string()
    };
    let uid = "demo_me".to_string();
    let user = LatteUser {
        uid: uid.clone(),
        display_name: clean.clone(),
        avatar_url: String::new(),
        note: "Đang nghe YouTube Music trên Latte ☕".into(),
        id_token: String::new(),
        is_demo: true,
    };

    {
        let mut store = state.demo_store.write().await;
        if store.threads.is_empty() {
            let tid = dm_thread_id(&uid, "demo_minh_anh");
            store.threads.insert(
                tid.clone(),
                ThreadSummary {
                    thread_id: tid.clone(),
                    partner_uid: "demo_minh_anh".into(),
                    partner_name: "Minh Anh".into(),
                    partner_avatar: "".into(),
                    last_message: "Mình vừa mở Lofi Girl từ YouTube Music, vào nghe chung hoặc bật MV xem nhé!".into(),
                    active_track: Some("lofi hip hop radio 📚".into()),
                    updated_at_ms: now_ms(),
                },
            );
            store.chat_rooms.insert(
                tid,
                DemoRoomData {
                    music: Some(MusicState {
                        source_type: "youtube".into(),
                        youtube_id: Some("jfKfPfyJRdk".into()),
                        thumbnail_url: Some("https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg".into()),
                        track_title: "lofi hip hop radio 📚 beats to relax/study to".into(),
                        track_artist: "Lofi Girl • YouTube Music".into(),
                        stream_url: "https://music.youtube.com/watch?v=jfKfPfyJRdk".into(),
                        position_ms: 0,
                        is_playing: false,
                        updated_at_ms: now_ms(),
                        updated_by: "Minh Anh".into(),
                    }),
                    queue: vec![QueueTrack {
                        id: "q_seed_1".into(),
                        source_type: "youtube".into(),
                        youtube_id: Some("4xDzrJKXOOY".into()),
                        thumbnail_url: Some("https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg".into()),
                        track_title: "synthwave radio 🌌 beats to chill/game to".into(),
                        track_artist: "Lofi Girl • YouTube".into(),
                        stream_url: "https://www.youtube.com/watch?v=4xDzrJKXOOY".into(),
                        added_by: "Minh Anh".into(),
                        added_at_ms: now_ms(),
                    }],
                    messages: vec![ChatMessage {
                        id: "msg_welcome_1".into(),
                        sender_uid: "demo_minh_anh".into(),
                        sender_name: "Minh Anh".into(),
                        kind: "text".into(),
                        content: "Bạn có thể dán thẳng bất kỳ link YouTube hoặc YouTube Music nào vào ô tin nhắn bên dưới, Latte sẽ tự tạo thẻ mời nghe chung!".into(),
                        sticker_id: None,
                        reply_preview: None,
                        shared_track: None,
                        sent_at_ms: now_ms().saturating_sub(60_000),
                    }],
                },
            );
        }
    }

    *state.user.write().await = Some(user.clone());
    Ok(user)
}

#[tauri::command]
async fn update_user_note(note: String, state: State<'_, SharedState>) -> Result<LatteUser, String> {
    let mut user = state
        .user
        .read()
        .await
        .clone()
        .ok_or("Chưa đăng nhập")?;
    user.note = note.trim().to_string();
    *state.user.write().await = Some(user.clone());

    if !user.is_demo {
        let cfg = state.config.read().await.clone();
        let url = format!("{}/users/{}/note.json?auth={}", cfg.db_url, user.uid, user.id_token);
        let _ = state.client.put(&url).json(&user.note).send().await;
    }
    Ok(user)
}

// ==================== TAB 1: BẢNG TIN (FACEBOOK FEED) ====================

#[tauri::command]
async fn fetch_feed(state: State<'_, SharedState>) -> Result<Vec<FeedPost>, String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    if user.is_demo {
        let mut posts = state.demo_store.read().await.posts.clone();
        posts.sort_by(|a, b| b.created_at_ms.cmp(&a.created_at_ms));
        return Ok(posts);
    }

    let cfg = state.config.read().await.clone();
    let url = format!("{}/posts.json?auth={}", cfg.db_url, user.id_token);
    let map: HashMap<String, FeedPost> = state
        .client
        .get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json::<Option<HashMap<String, FeedPost>>>()
        .await
        .unwrap_or(None)
        .unwrap_or_default();

    let mut posts: Vec<FeedPost> = map.into_values().collect();
    posts.sort_by(|a, b| b.created_at_ms.cmp(&a.created_at_ms));
    Ok(posts)
}

#[tauri::command]
async fn create_post(
    content: String,
    feeling: Option<String>,
    music_source: Option<String>,
    music_youtube_id: Option<String>,
    music_thumbnail: Option<String>,
    music_title: Option<String>,
    music_artist: Option<String>,
    music_url: Option<String>,
    state: State<'_, SharedState>,
) -> Result<FeedPost, String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    let post_id = format!("post_{}", Uuid::new_v4().simple());
    let post = FeedPost {
        id: post_id.clone(),
        author_uid: user.uid.clone(),
        author_name: user.display_name.clone(),
        author_avatar: user.avatar_url.clone(),
        content: content.trim().to_string(),
        feeling: feeling.filter(|s| !s.trim().is_empty()),
        music_source: music_source.filter(|s| !s.trim().is_empty()),
        music_youtube_id: music_youtube_id.filter(|s| !s.trim().is_empty()),
        music_thumbnail: music_thumbnail.filter(|s| !s.trim().is_empty()),
        music_title: music_title.filter(|s| !s.trim().is_empty()),
        music_artist: music_artist.filter(|s| !s.trim().is_empty()),
        music_url: music_url.filter(|s| !s.trim().is_empty()),
        created_at_ms: now_ms(),
        reactions: HashMap::new(),
        comments: HashMap::new(),
    };

    if user.is_demo {
        state.demo_store.write().await.posts.insert(0, post.clone());
        return Ok(post);
    }

    let cfg = state.config.read().await.clone();
    let url = format!("{}/posts/{}.json?auth={}", cfg.db_url, post_id, user.id_token);
    state
        .client
        .put(&url)
        .json(&post)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(post)
}

#[tauri::command]
async fn react_post(
    post_id: String,
    reaction: String,
    state: State<'_, SharedState>,
) -> Result<(), String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    if user.is_demo {
        let mut store = state.demo_store.write().await;
        if let Some(p) = store.posts.iter_mut().find(|p| p.id == post_id) {
            if reaction == "remove" || p.reactions.get(&user.uid) == Some(&reaction) {
                p.reactions.remove(&user.uid);
            } else {
                p.reactions.insert(user.uid, reaction);
            }
        }
        return Ok(());
    }

    let cfg = state.config.read().await.clone();
    let url = format!(
        "{}/posts/{}/reactions/{}.json?auth={}",
        cfg.db_url, post_id, user.uid, user.id_token
    );
    if reaction == "remove" {
        let _ = state.client.delete(&url).send().await;
    } else {
        state
            .client
            .put(&url)
            .json(&reaction)
            .send()
            .await
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn comment_post(
    post_id: String,
    text: String,
    state: State<'_, SharedState>,
) -> Result<FeedComment, String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    let cmt_id = format!("cmt_{}", Uuid::new_v4().simple());
    let cmt = FeedComment {
        id: cmt_id.clone(),
        author_uid: user.uid,
        author_name: user.display_name,
        text: text.trim().to_string(),
        created_at_ms: now_ms(),
    };

    if user.is_demo {
        let mut store = state.demo_store.write().await;
        if let Some(p) = store.posts.iter_mut().find(|p| p.id == post_id) {
            p.comments.insert(cmt_id, cmt.clone());
        }
        return Ok(cmt);
    }

    let cfg = state.config.read().await.clone();
    let url = format!(
        "{}/posts/{}/comments/{}.json?auth={}",
        cfg.db_url, post_id, cmt_id, user.id_token
    );
    state
        .client
        .put(&url)
        .json(&cmt)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(cmt)
}

// ==================== ENGINE ĐỒNG BỘ NHẠC, HÀNG ĐỢI & TIN NHẮN ====================

fn spawn_sync_loop(app: AppHandle, state: SharedState, target_type: String, room_id: String) {
    let stop_flag = Arc::new(AtomicBool::new(false));
    let flag_clone = stop_flag.clone();

    tauri::async_runtime::spawn(async move {
        let event_name = if target_type == "chat" {
            if let Some(old) = state.chat_stop_flag.write().await.replace(stop_flag) {
                old.store(true, Ordering::Relaxed);
            }
            "chat-sync"
        } else {
            if let Some(old) = state.stranger_stop_flag.write().await.replace(stop_flag) {
                old.store(true, Ordering::Relaxed);
            }
            "stranger-sync"
        };

        while !flag_clone.load(Ordering::Relaxed) {
            let user_opt = state.user.read().await.clone();
            let Some(user) = user_opt else { break };

            if user.is_demo {
                let store = state.demo_store.read().await;
                if target_type == "chat" {
                    if let Some(room) = store.chat_rooms.get(&room_id) {
                        let expected = calc_expected_ms(&room.music);
                        let _ = app.emit(
                            event_name,
                            RoomSyncPayload {
                                room_id: room_id.clone(),
                                partner_uid: None,
                                partner_name: None,
                                partner_note: None,
                                music: room.music.clone(),
                                queue: room.queue.clone(),
                                expected_position_ms: expected,
                                messages: room.messages.clone(),
                            },
                        );
                    }
                } else if let Some((rid, meta, room)) = &store.stranger_room {
                    if rid == &room_id {
                        let expected = calc_expected_ms(&room.music);
                        let _ = app.emit(
                            event_name,
                            RoomSyncPayload {
                                room_id: room_id.clone(),
                                partner_uid: Some(meta.guest_uid.clone()),
                                partner_name: Some(meta.guest_name.clone()),
                                partner_note: Some(meta.guest_note.clone()),
                                music: room.music.clone(),
                                queue: room.queue.clone(),
                                expected_position_ms: expected,
                                messages: room.messages.clone(),
                            },
                        );
                    }
                }
                drop(store);
                sleep(Duration::from_millis(950)).await;
                continue;
            }

            let cfg = state.config.read().await.clone();
            let node = if target_type == "chat" {
                "chats"
            } else {
                "stranger_rooms"
            };
            let url = format!("{}/{}/{}.json?auth={}", cfg.db_url, node, room_id, user.id_token);

            if let Ok(resp) = state.client.get(&url).send().await {
                if let Ok(Some(snapshot)) = resp.json::<Option<RoomSnapshot>>().await {
                    let mut messages: Vec<ChatMessage> = snapshot
                        .messages
                        .unwrap_or_default()
                        .into_values()
                        .collect();
                    messages.sort_by_key(|m| m.sent_at_ms);

                    let mut queue: Vec<QueueTrack> = snapshot
                        .queue
                        .unwrap_or_default()
                        .into_values()
                        .collect();
                    queue.sort_by_key(|q| q.added_at_ms);

                    let (p_uid, p_name, p_note) = if let Some(meta) = snapshot.meta {
                        if meta.host_uid == user.uid {
                            (Some(meta.guest_uid), Some(meta.guest_name), Some(meta.guest_note))
                        } else {
                            (Some(meta.host_uid), Some(meta.host_name), Some(meta.host_note))
                        }
                    } else {
                        (None, None, None)
                    };

                    let expected_position_ms = calc_expected_ms(&snapshot.music);
                    let _ = app.emit(
                        event_name,
                        RoomSyncPayload {
                            room_id: room_id.clone(),
                            partner_uid: p_uid,
                            partner_name: p_name,
                            partner_note: p_note,
                            music: snapshot.music,
                            queue,
                            expected_position_ms,
                            messages,
                        },
                    );
                }
            }
            sleep(Duration::from_millis(950)).await;
        }
    });
}

// ==================== TAB 2: TRÒ CHUYỆN (MESSENGER + IN-CHAT YOUTUBE) ====================

#[tauri::command]
async fn list_conversations(state: State<'_, SharedState>) -> Result<InboxPayload, String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    if user.is_demo {
        let store = state.demo_store.read().await;
        let mut threads: Vec<ThreadSummary> = store.threads.values().cloned().collect();
        threads.sort_by(|a, b| b.updated_at_ms.cmp(&a.updated_at_ms));
        return Ok(InboxPayload {
            online_users: store.users.clone(),
            threads,
        });
    }

    let cfg = state.config.read().await.clone();
    let users_url = format!("{}/users.json?auth={}", cfg.db_url, user.id_token);
    let users_map: HashMap<String, UserSummary> = state
        .client
        .get(&users_url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json::<Option<HashMap<String, UserSummary>>>()
        .await
        .unwrap_or(None)
        .unwrap_or_default();

    let mut online_users: Vec<UserSummary> = users_map
        .into_values()
        .filter(|u| u.uid != user.uid)
        .collect();
    online_users.sort_by(|a, b| b.last_online_ms.cmp(&a.last_online_ms));

    let threads_url = format!(
        "{}/user_threads/{}.json?auth={}",
        cfg.db_url, user.uid, user.id_token
    );
    let threads_map: HashMap<String, ThreadSummary> = state
        .client
        .get(&threads_url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json::<Option<HashMap<String, ThreadSummary>>>()
        .await
        .unwrap_or(None)
        .unwrap_or_default();

    let mut threads: Vec<ThreadSummary> = threads_map.into_values().collect();
    threads.sort_by(|a, b| b.updated_at_ms.cmp(&a.updated_at_ms));

    Ok(InboxPayload {
        online_users,
        threads,
    })
}

#[tauri::command]
async fn open_chat_thread(
    partner_uid: String,
    partner_name: String,
    partner_avatar: String,
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<ThreadSummary, String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    let thread_id = dm_thread_id(&user.uid, &partner_uid);
    *state.active_chat_id.write().await = Some(thread_id.clone());

    let summary = if user.is_demo {
        let mut store = state.demo_store.write().await;
        store
            .chat_rooms
            .entry(thread_id.clone())
            .or_insert_with(|| DemoRoomData {
                music: None,
                queue: Vec::new(),
                messages: Vec::new(),
            });
        store
            .threads
            .entry(thread_id.clone())
            .or_insert_with(|| ThreadSummary {
                thread_id: thread_id.clone(),
                partner_uid: partner_uid.clone(),
                partner_name: partner_name.clone(),
                partner_avatar: partner_avatar.clone(),
                last_message: "Bắt đầu trò chuyện & nghe YouTube Music chung".into(),
                active_track: None,
                updated_at_ms: now_ms(),
            })
            .clone()
    } else {
        let cfg = state.config.read().await.clone();
        let my_thread_url = format!(
            "{}/user_threads/{}/{}.json?auth={}",
            cfg.db_url, user.uid, thread_id, user.id_token
        );
        let existing: Option<ThreadSummary> = match state.client.get(&my_thread_url).send().await {
            Ok(resp) => resp.json::<Option<ThreadSummary>>().await.ok().flatten(),
            Err(_) => None,
        };

        if let Some(ex) = existing {
            ex
        } else {
            let s = ThreadSummary {
                thread_id: thread_id.clone(),
                partner_uid: partner_uid.clone(),
                partner_name: partner_name.clone(),
                partner_avatar: partner_avatar.clone(),
                last_message: "Đã kết nối trò chuyện".into(),
                active_track: None,
                updated_at_ms: now_ms(),
            };
            let _ = state.client.put(&my_thread_url).json(&s).send().await;

            let peer_summary = ThreadSummary {
                thread_id: thread_id.clone(),
                partner_uid: user.uid.clone(),
                partner_name: user.display_name.clone(),
                partner_avatar: user.avatar_url.clone(),
                last_message: "Đã kết nối trò chuyện".into(),
                active_track: None,
                updated_at_ms: now_ms(),
            };
            let peer_url = format!(
                "{}/user_threads/{}/{}.json?auth={}",
                cfg.db_url, partner_uid, thread_id, user.id_token
            );
            let _ = state.client.put(&peer_url).json(&peer_summary).send().await;
            s
        }
    };

    spawn_sync_loop(app, state.inner().clone(), "chat".into(), thread_id);
    Ok(summary)
}

#[tauri::command]
async fn close_chat_thread(state: State<'_, SharedState>) -> Result<(), String> {
    if let Some(flag) = state.chat_stop_flag.write().await.take() {
        flag.store(true, Ordering::Relaxed);
    }
    *state.active_chat_id.write().await = None;
    Ok(())
}

#[tauri::command]
async fn send_chat_message(
    thread_id: String,
    partner_uid: String,
    partner_name: String,
    kind: String,
    content: String,
    sticker_id: Option<String>,
    reply_preview: Option<String>,
    shared_track: Option<QueueTrack>,
    state: State<'_, SharedState>,
) -> Result<(), String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    let msg_id = format!("msg_{}", Uuid::new_v4().simple());
    let preview_text = if kind == "sticker" {
        format!("[Voice Sticker] {}", content)
    } else if let Some(ref st) = shared_track {
        format!("🎵 Đã chia sẻ: {}", st.track_title)
    } else {
        content.clone()
    };

    let msg = ChatMessage {
        id: msg_id.clone(),
        sender_uid: user.uid.clone(),
        sender_name: user.display_name.clone(),
        kind,
        content,
        sticker_id,
        reply_preview,
        shared_track,
        sent_at_ms: now_ms(),
    };

    if user.is_demo {
        let mut store = state.demo_store.write().await;
        if let Some(room) = store.chat_rooms.get_mut(&thread_id) {
            room.messages.push(msg);
        }
        if let Some(t) = store.threads.get_mut(&thread_id) {
            t.last_message = preview_text;
            t.updated_at_ms = now_ms();
        }
        let state_clone = state.inner().clone();
        let tid_clone = thread_id.clone();
        let p_uid = partner_uid.clone();
        let p_name = partner_name.clone();
        tauri::async_runtime::spawn(async move {
            sleep(Duration::from_millis(1300)).await;
            let mut st = state_clone.demo_store.write().await;
            if let Some(room) = st.chat_rooms.get_mut(&tid_clone) {
                room.messages.push(ChatMessage {
                    id: format!("msg_{}", Uuid::new_v4().simple()),
                    sender_uid: p_uid,
                    sender_name: p_name,
                    kind: "text".into(),
                    content: "Bài này trên YouTube Music hay quá, mình đang nghe đồng bộ cùng bạn rồi nè 🎧✨".into(),
                    sticker_id: None,
                    reply_preview: None,
                    shared_track: None,
                    sent_at_ms: now_ms(),
                });
            }
        });
        return Ok(());
    }

    let cfg = state.config.read().await.clone();
    let msg_url = format!(
        "{}/chats/{}/messages/{}.json?auth={}",
        cfg.db_url, thread_id, msg_id, user.id_token
    );
    state
        .client
        .put(&msg_url)
        .json(&msg)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let now = now_ms();
    for (owner_uid, p_id, p_nm) in [
        (&user.uid, &partner_uid, &partner_name),
        (&partner_uid, &user.uid, &user.display_name),
    ] {
        let patch_url = format!(
            "{}/user_threads/{}/{}.json?auth={}",
            cfg.db_url, owner_uid, thread_id, user.id_token
        );
        let _ = state
            .client
            .patch(&patch_url)
            .json(&serde_json::json!({
                "thread_id": thread_id,
                "partner_uid": p_id,
                "partner_name": p_nm,
                "last_message": preview_text,
                "updated_at_ms": now
            }))
            .send()
            .await;
    }
    Ok(())
}

// ==================== ĐỒNG BỘ PHÁT NHẠC & HÀNG ĐỢI CHUNG (SPOTIFY JAM STYLE) ====================

#[tauri::command]
async fn sync_room_music(
    target_type: String,
    room_id: String,
    source_type: String,
    youtube_id: Option<String>,
    thumbnail_url: Option<String>,
    track_title: String,
    track_artist: String,
    stream_url: String,
    position_ms: u64,
    is_playing: bool,
    state: State<'_, SharedState>,
) -> Result<(), String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    let music = MusicState {
        source_type,
        youtube_id,
        thumbnail_url,
        track_title: track_title.clone(),
        track_artist,
        stream_url,
        position_ms,
        is_playing,
        updated_at_ms: now_ms(),
        updated_by: user.display_name,
    };

    if user.is_demo {
        let mut store = state.demo_store.write().await;
        if target_type == "chat" {
            if let Some(room) = store.chat_rooms.get_mut(&room_id) {
                room.music = Some(music);
            }
            if let Some(t) = store.threads.get_mut(&room_id) {
                t.active_track = if is_playing { Some(track_title) } else { None };
            }
        } else if let Some((rid, _, room)) = &mut store.stranger_room {
            if rid == &room_id {
                room.music = Some(music);
            }
        }
        return Ok(());
    }

    let cfg = state.config.read().await.clone();
    let node = if target_type == "chat" {
        "chats"
    } else {
        "stranger_rooms"
    };
    let url = format!(
        "{}/{}/{}/music.json?auth={}",
        cfg.db_url, node, room_id, user.id_token
    );
    state
        .client
        .put(&url)
        .json(&music)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn enqueue_room_track(
    target_type: String,
    room_id: String,
    source_type: String,
    youtube_id: Option<String>,
    thumbnail_url: Option<String>,
    track_title: String,
    track_artist: String,
    stream_url: String,
    state: State<'_, SharedState>,
) -> Result<QueueTrack, String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    let q_id = format!("q_{}", Uuid::new_v4().simple());
    let item = QueueTrack {
        id: q_id.clone(),
        source_type,
        youtube_id,
        thumbnail_url,
        track_title,
        track_artist,
        stream_url,
        added_by: user.display_name,
        added_at_ms: now_ms(),
    };

    if user.is_demo {
        let mut store = state.demo_store.write().await;
        if target_type == "chat" {
            if let Some(room) = store.chat_rooms.get_mut(&room_id) {
                room.queue.push(item.clone());
            }
        } else if let Some((rid, _, room)) = &mut store.stranger_room {
            if rid == &room_id {
                room.queue.push(item.clone());
            }
        }
        return Ok(item);
    }

    let cfg = state.config.read().await.clone();
    let node = if target_type == "chat" {
        "chats"
    } else {
        "stranger_rooms"
    };
    let url = format!(
        "{}/{}/{}/queue/{}.json?auth={}",
        cfg.db_url, node, room_id, q_id, user.id_token
    );
    state
        .client
        .put(&url)
        .json(&item)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(item)
}

#[tauri::command]
async fn remove_queue_track(
    target_type: String,
    room_id: String,
    track_id: String,
    state: State<'_, SharedState>,
) -> Result<(), String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    if user.is_demo {
        let mut store = state.demo_store.write().await;
        if target_type == "chat" {
            if let Some(room) = store.chat_rooms.get_mut(&room_id) {
                room.queue.retain(|q| q.id != track_id);
            }
        } else if let Some((rid, _, room)) = &mut store.stranger_room {
            if rid == &room_id {
                room.queue.retain(|q| q.id != track_id);
            }
        }
        return Ok(());
    }

    let cfg = state.config.read().await.clone();
    let node = if target_type == "chat" {
        "chats"
    } else {
        "stranger_rooms"
    };
    let url = format!(
        "{}/{}/{}/queue/{}.json?auth={}",
        cfg.db_url, node, room_id, track_id, user.id_token
    );
    let _ = state.client.delete(&url).send().await;
    Ok(())
}

#[tauri::command]
async fn play_next_in_queue(
    target_type: String,
    room_id: String,
    state: State<'_, SharedState>,
) -> Result<Option<MusicState>, String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;

    if user.is_demo {
        let mut store = state.demo_store.write().await;
        let room_opt = if target_type == "chat" {
            store.chat_rooms.get_mut(&room_id)
        } else {
            store
                .stranger_room
                .as_mut()
                .and_then(|(rid, _, r)| if rid == &room_id { Some(r) } else { None })
        };
        if let Some(room) = room_opt {
            if room.queue.is_empty() {
                return Ok(None);
            }
            let next = room.queue.remove(0);
            let m = MusicState {
                source_type: next.source_type,
                youtube_id: next.youtube_id,
                thumbnail_url: next.thumbnail_url,
                track_title: next.track_title,
                track_artist: next.track_artist,
                stream_url: next.stream_url,
                position_ms: 0,
                is_playing: true,
                updated_at_ms: now_ms(),
                updated_by: user.display_name,
            };
            room.music = Some(m.clone());
            return Ok(Some(m));
        }
        return Ok(None);
    }

    let cfg = state.config.read().await.clone();
    let node = if target_type == "chat" {
        "chats"
    } else {
        "stranger_rooms"
    };
    let q_url = format!(
        "{}/{}/{}/queue.json?auth={}",
        cfg.db_url, node, room_id, user.id_token
    );
    let q_map: HashMap<String, QueueTrack> = state
        .client
        .get(&q_url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json::<Option<HashMap<String, QueueTrack>>>()
        .await
        .unwrap_or(None)
        .unwrap_or_default();

    let mut items: Vec<QueueTrack> = q_map.into_values().collect();
    if items.is_empty() {
        return Ok(None);
    }
    items.sort_by_key(|q| q.added_at_ms);
    let next = items.remove(0);

    let del_url = format!(
        "{}/{}/{}/queue/{}.json?auth={}",
        cfg.db_url, node, room_id, next.id, user.id_token
    );
    let _ = state.client.delete(&del_url).send().await;

    let music = MusicState {
        source_type: next.source_type,
        youtube_id: next.youtube_id,
        thumbnail_url: next.thumbnail_url,
        track_title: next.track_title,
        track_artist: next.track_artist,
        stream_url: next.stream_url,
        position_ms: 0,
        is_playing: true,
        updated_at_ms: now_ms(),
        updated_by: user.display_name,
    };

    let m_url = format!(
        "{}/{}/{}/music.json?auth={}",
        cfg.db_url, node, room_id, user.id_token
    );
    state
        .client
        .put(&m_url)
        .json(&music)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(Some(music))
}

// ==================== TAB 3: LÀM QUEN (MOCHA NGHE NHẠC VỚI NGƯỜI LẠ) ====================

#[tauri::command]
async fn find_stranger(
    genre: String,
    mood_note: String,
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<String, String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    let clean_note = if mood_note.trim().is_empty() {
        "Muốn tìm người nghe chung YouTube Music 🎧".to_string()
    } else {
        mood_note.trim().to_string()
    };

    let (seed_yt_id, seed_title, seed_artist) = match genre.as_str() {
        "indie" => (
            "4xDzrJKXOOY",
            "synthwave radio 🌌 beats to chill/game to",
            "Lofi Girl • YouTube Music",
        ),
        "acoustic" => (
            "DWcJFNfaw9c",
            "ambient, chill & lofi beats for late nights",
            "Lofi Chill • YouTube Music",
        ),
        _ => (
            "jfKfPfyJRdk",
            "lofi hip hop radio 📚 beats to relax/study to",
            "Lofi Girl • YouTube Music",
        ),
    };

    if user.is_demo {
        let room_id = format!("st_{}", Uuid::new_v4().simple());
        let meta = StrangerRoomMeta {
            host_uid: user.uid.clone(),
            host_name: user.display_name.clone(),
            host_note: clean_note,
            guest_uid: "demo_stranger_linh".into(),
            guest_name: "Người lạ Cùng Tần Số".into(),
            guest_note: "Đêm khuya nghe YouTube Music không lời cùng mình nhé 🌙".into(),
            genre,
        };
        let init_music = MusicState {
            source_type: "youtube".into(),
            youtube_id: Some(seed_yt_id.into()),
            thumbnail_url: Some(format!("https://i.ytimg.com/vi/{}/hqdefault.jpg", seed_yt_id)),
            track_title: seed_title.into(),
            track_artist: seed_artist.into(),
            stream_url: format!("https://music.youtube.com/watch?v={}", seed_yt_id),
            position_ms: 0,
            is_playing: true,
            updated_at_ms: now_ms(),
            updated_by: "Latte Match".into(),
        };
        let msgs = vec![ChatMessage {
            id: "st_welcome".into(),
            sender_uid: "system".into(),
            sender_name: "Latte".into(),
            kind: "system".into(),
            content: "Hai bạn đã bắt trúng tần số! Dán bất kỳ link YouTube / YouTube Music nào để đổi nhạc hoặc thêm vào hàng đợi chung.".into(),
            sticker_id: None,
            reply_preview: None,
            shared_track: None,
            sent_at_ms: now_ms(),
        }];
        state.demo_store.write().await.stranger_room = Some((
            room_id.clone(),
            meta,
            DemoRoomData {
                music: Some(init_music),
                queue: Vec::new(),
                messages: msgs,
            },
        ));
        *state.active_stranger_id.write().await = Some(room_id.clone());
        spawn_sync_loop(app, state.inner().clone(), "stranger".into(), room_id.clone());
        return Ok(room_id);
    }

    let cfg = state.config.read().await.clone();
    let queue_url = format!(
        "{}/matchmaking/{}.json?auth={}",
        cfg.db_url, genre, user.id_token
    );
    let queue_map: HashMap<String, QueueEntry> = state
        .client
        .get(&queue_url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json::<Option<HashMap<String, QueueEntry>>>()
        .await
        .unwrap_or(None)
        .unwrap_or_default();

    let cutoff = now_ms().saturating_sub(120_000);
    let candidate = queue_map
        .into_values()
        .find(|e| e.uid != user.uid && e.joined_at_ms >= cutoff);

    if let Some(partner) = candidate {
        let del_url = format!(
            "{}/matchmaking/{}/{}.json?auth={}",
            cfg.db_url, genre, partner.uid, user.id_token
        );
        let _ = state.client.delete(&del_url).send().await;

        let room_id = format!("st_{}", Uuid::new_v4().simple());
        let meta = StrangerRoomMeta {
            host_uid: partner.uid.clone(),
            host_name: partner.display_name.clone(),
            host_note: partner.mood_note.clone(),
            guest_uid: user.uid.clone(),
            guest_name: user.display_name.clone(),
            guest_note: clean_note,
            genre,
        };
        let init_music = MusicState {
            source_type: "youtube".into(),
            youtube_id: Some(seed_yt_id.into()),
            thumbnail_url: Some(format!("https://i.ytimg.com/vi/{}/hqdefault.jpg", seed_yt_id)),
            track_title: seed_title.into(),
            track_artist: seed_artist.into(),
            stream_url: format!("https://music.youtube.com/watch?v={}", seed_yt_id),
            position_ms: 0,
            is_playing: true,
            updated_at_ms: now_ms(),
            updated_by: user.display_name.clone(),
        };
        let mut init_msgs = HashMap::new();
        init_msgs.insert(
            "msg_welcome".to_string(),
            ChatMessage {
                id: "msg_welcome".into(),
                sender_uid: "system".into(),
                sender_name: "Latte".into(),
                kind: "system".into(),
                content: format!(
                    "{} và {} đã ghép đôi nghe YouTube Music!",
                    partner.display_name, user.display_name
                ),
                sticker_id: None,
                reply_preview: None,
                shared_track: None,
                sent_at_ms: now_ms(),
            },
        );

        let room_url = format!(
            "{}/stranger_rooms/{}.json?auth={}",
            cfg.db_url, room_id, user.id_token
        );
        state
            .client
            .put(&room_url)
            .json(&serde_json::json!({
                "meta": meta,
                "music": init_music,
                "messages": init_msgs
            }))
            .send()
            .await
            .map_err(|e| e.to_string())?;

        let notify_url = format!(
            "{}/matches/{}.json?auth={}",
            cfg.db_url, partner.uid, user.id_token
        );
        let _ = state
            .client
            .put(&notify_url)
            .json(&serde_json::json!({ "room_id": room_id }))
            .send()
            .await;

        *state.active_stranger_id.write().await = Some(room_id.clone());
        spawn_sync_loop(app, state.inner().clone(), "stranger".into(), room_id.clone());
        return Ok(room_id);
    }

    let my_queue_url = format!(
        "{}/matchmaking/{}/{}.json?auth={}",
        cfg.db_url, genre, user.uid, user.id_token
    );
    state
        .client
        .put(&my_queue_url)
        .json(&QueueEntry {
            uid: user.uid.clone(),
            display_name: user.display_name.clone(),
            mood_note: clean_note,
            joined_at_ms: now_ms(),
        })
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let state_clone = state.inner().clone();
    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        let match_url = format!(
            "{}/matches/{}.json?auth={}",
            cfg.db_url, user.uid, user.id_token
        );
        for _ in 0..60 {
            if let Ok(resp) = state_clone.client.get(&match_url).send().await {
                if let Ok(Some(val)) = resp.json::<Option<serde_json::Value>>().await {
                    if let Some(rid) = val.get("room_id").and_then(|v| v.as_str()) {
                        let room_id = rid.to_string();
                        let _ = state_clone.client.delete(&match_url).send().await;
                        *state_clone.active_stranger_id.write().await = Some(room_id.clone());
                        let _ = app_clone.emit("stranger-matched", room_id.clone());
                        spawn_sync_loop(app_clone, state_clone, "stranger".into(), room_id);
                        return;
                    }
                }
            }
            sleep(Duration::from_secs(2)).await;
        }
        let _ = app_clone.emit("stranger-timeout", ());
    });

    Ok("WAITING".into())
}

#[tauri::command]
async fn send_stranger_message(
    room_id: String,
    kind: String,
    content: String,
    sticker_id: Option<String>,
    shared_track: Option<QueueTrack>,
    state: State<'_, SharedState>,
) -> Result<(), String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    let msg_id = format!("msg_{}", Uuid::new_v4().simple());
    let msg = ChatMessage {
        id: msg_id.clone(),
        sender_uid: user.uid,
        sender_name: user.display_name,
        kind,
        content,
        sticker_id,
        reply_preview: None,
        shared_track,
        sent_at_ms: now_ms(),
    };

    if user.is_demo {
        let mut store = state.demo_store.write().await;
        if let Some((rid, _, room)) = &mut store.stranger_room {
            if rid == &room_id {
                room.messages.push(msg);
            }
        }
        return Ok(());
    }

    let cfg = state.config.read().await.clone();
    let url = format!(
        "{}/stranger_rooms/{}/messages/{}.json?auth={}",
        cfg.db_url, room_id, msg_id, user.id_token
    );
    state
        .client
        .put(&url)
        .json(&msg)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn promote_stranger_to_friend(
    room_id: String,
    partner_uid: String,
    partner_name: String,
    app: AppHandle,
    state: State<'_, SharedState>,
) -> Result<ThreadSummary, String> {
    let user = state.user.read().await.clone().ok_or("Chưa đăng nhập")?;
    let thread_id = dm_thread_id(&user.uid, &partner_uid);

    if user.is_demo {
        let (carried_music, carried_queue) = {
            let store = state.demo_store.read().await;
            match store.stranger_room.as_ref() {
                Some((_, _, room)) => (room.music.clone(), room.queue.clone()),
                None => (None, Vec::new()),
            }
        };
        let mut store = state.demo_store.write().await;
        store.chat_rooms.insert(
            thread_id.clone(),
            DemoRoomData {
                music: carried_music.clone(),
                queue: carried_queue,
                messages: vec![ChatMessage {
                    id: format!("msg_{}", Uuid::new_v4().simple()),
                    sender_uid: "system".into(),
                    sender_name: "Latte".into(),
                    kind: "system".into(),
                    content: "Đã kết nối từ phòng Làm Quen! Bài nhạc YouTube cùng hàng đợi chung vẫn đang phát liền mạch.".into(),
                    sticker_id: None,
                    reply_preview: None,
                    shared_track: None,
                    sent_at_ms: now_ms(),
                }],
            },
        );
        let summary = ThreadSummary {
            thread_id: thread_id.clone(),
            partner_uid,
            partner_name,
            partner_avatar: "".into(),
            last_message: "Đã kết bạn từ phòng Làm Quen 🎧".into(),
            active_track: carried_music.map(|m| m.track_title),
            updated_at_ms: now_ms(),
        };
        store.threads.insert(thread_id.clone(), summary.clone());
        drop(store);

        if let Some(flag) = state.stranger_stop_flag.write().await.take() {
            flag.store(true, Ordering::Relaxed);
        }
        *state.active_stranger_id.write().await = None;
        *state.active_chat_id.write().await = Some(thread_id.clone());
        spawn_sync_loop(app, state.inner().clone(), "chat".into(), thread_id);
        return Ok(summary);
    }

    let cfg = state.config.read().await.clone();
    let st_music_url = format!(
        "{}/stranger_rooms/{}/music.json?auth={}",
        cfg.db_url, room_id, user.id_token
    );
    if let Ok(resp) = state.client.get(&st_music_url).send().await {
        if let Ok(Some(music)) = resp.json::<Option<MusicState>>().await {
            let chat_music_url = format!(
                "{}/chats/{}/music.json?auth={}",
                cfg.db_url, thread_id, user.id_token
            );
            let _ = state.client.put(&chat_music_url).json(&music).send().await;
        }
    }

    if let Some(flag) = state.stranger_stop_flag.write().await.take() {
        flag.store(true, Ordering::Relaxed);
    }
    *state.active_stranger_id.write().await = None;

    open_chat_thread(partner_uid, partner_name, "".into(), app, state).await
}

#[tauri::command]
async fn leave_stranger_room(state: State<'_, SharedState>) -> Result<(), String> {
    if let Some(flag) = state.stranger_stop_flag.write().await.take() {
        flag.store(true, Ordering::Relaxed);
    }
    *state.active_stranger_id.write().await = None;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let project_id = option_env!("FIREBASE_PROJECT_ID").unwrap_or("").to_string();
    let api_key = option_env!("FIREBASE_API_KEY").unwrap_or("").to_string();
    let db_url = option_env!("FIREBASE_DB_URL")
        .unwrap_or("")
        .trim_end_matches('/')
        .to_string();
    let auth_bridge_url = option_env!("LATTE_AUTH_BRIDGE_URL")
        .unwrap_or("")
        .to_string();
    let has_compiled_firebase = !api_key.is_empty() && !db_url.is_empty();

    let shared_state = Arc::new(AppState {
        client: reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .user_agent("Mozilla/5.0 (Linux; Android 14) LatteApp/0.3")
            .build()
            .unwrap_or_default(),
        config: RwLock::new(FirebaseConfig {
            project_id,
            api_key,
            db_url,
            auth_bridge_url,
        }),
        has_compiled_firebase,
        user: RwLock::new(None),
        active_chat_id: RwLock::new(None),
        active_stranger_id: RwLock::new(None),
        chat_stop_flag: RwLock::new(None),
        stranger_stop_flag: RwLock::new(None),
        demo_store: RwLock::new(DemoStore::seeded()),
    });

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(shared_state)
        .invoke_handler(tauri::generate_handler![
            resolve_youtube_link,
            get_boot_status,
            save_firebase_config,
            start_google_login,
            poll_google_login,
            demo_login,
            update_user_note,
            fetch_feed,
            create_post,
            react_post,
            comment_post,
            list_conversations,
            open_chat_thread,
            close_chat_thread,
            send_chat_message,
            sync_room_music,
            enqueue_room_track,
            remove_queue_track,
            play_next_in_queue,
            find_stranger,
            send_stranger_message,
            promote_stranger_to_friend,
            leave_stranger_room
        ])
        .run(tauri::generate_context!())
        .expect("Lỗi khởi chạy ứng dụng Latte");
}
