# ☕ Latte v0.3 — Mạng xã hội Âm nhạc, Trò chuyện & Làm quen (Rust + Tauri v2 + YouTube Music)

Ứng dụng Android viết bằng **Rust (Tauri v2)** theo ngôn ngữ thiết kế **Material You Expressive**, tích hợp trình nghe nhạc đồng bộ qua **YouTube & YouTube Music** trên cả 3 Tab:

1. **Bảng tin (Phong cách Facebook):**
   - Tin ghi chú nhạc (Music Notes), đăng trạng thái tự động nhận diện link **YouTube / YouTube Music** (tự lấy ảnh bìa, tên bài hát, nghệ sĩ qua lõi Rust oEmbed mà không cần API Key).
   - Thả 5 cảm xúc chuyển động lò xo, bình luận và chạm **🎧 Nghe chung** trên bài viết để mở ngay phòng nghe đồng bộ.
2. **Trò chuyện (Phong cách Messenger + Spotify Jam / Discord Listen Along):**
   - Thanh bạn bè đang hoạt động kèm bong bóng ghi chú nhạc, trả lời trích dẫn tin nhắn, Voice Sticker.
   - **Trình phát YouTube / YouTube Music đồng bộ thời gian thực ngay trong khung chat**: chuyển mượt giữa chế độ **🎧 Chỉ nghe nhạc** (tiết kiệm diện tích chat) và **🎬 Xem MV**, hỗ trợ **Hàng đợi nghe chung (Shared Queue)** và tự biến link YouTube gửi trong tin nhắn thành **Thẻ mời nghe chung**.
3. **Làm quen (Phong cách Mocha):**
   - Quét tần số ghép đôi người lạ cùng gu nhạc, **đĩa than Vinyl xoay hiển thị ảnh bìa bài hát YouTube ở tâm đĩa**, chuyển đổi Nhạc/MV, tâm sự kèm Voice Sticker và nút **Kết bạn** chuyển thẳng sang Messenger giữ nguyên bài nhạc cùng hàng đợi đang phát.
4. **Mini-Player xuyên suốt các Tab:**
   - Khi thu nhỏ phòng chat để lướt Bảng tin, thanh Mini-Player Material You vẫn nổi phía trên thanh điều hướng để bạn điều khiển Nhạc/MV mà không bị ngắt quãng.

## Hướng dẫn kích hoạt xuất APK & Đăng nhập Google trên GitHub

1. **Bật GitHub Pages (Cầu nối đăng nhập Google & Trình nhúng YouTube dự phòng):**
   - Vào **Settings -> Pages** trên kho mã nguồn GitHub.
   - Phần **Build and deployment -> Branch**, chọn nhánh `main` và thư mục `/docs`, sau đó bấm **Save**.
   - Đường dẫn cầu nối của bạn sẽ có dạng: `https://<ten-github>.github.io/<ten-repo>/auth.html`.

2. **Thêm 4 khóa Firebase vào GitHub Secrets (Tùy chọn - Để đăng nhập Google thật):**
   - Vào **Settings -> Secrets and variables -> Actions -> New repository secret** và thêm:
     - `FIREBASE_PROJECT_ID`: Project ID trên Firebase (ví dụ `latte-app-12345`)
     - `FIREBASE_API_KEY`: Web API Key (`AIza...`)
     - `FIREBASE_DB_URL`: Đường dẫn Realtime Database (`https://...-default-rtdb.asia-southeast1.firebasedatabase.app`)
     - `LATTE_AUTH_BRIDGE_URL`: `https://<ten-github>.github.io/<ten-repo>/auth.html`
   - Thêm `<ten-github>.github.io` vào mục **Authentication -> Settings -> Authorized domains** trên Firebase và dán nội dung `firebase.rules.json` vào thẻ **Realtime Database -> Rules**.

3. **Tải file APK cài đặt:**
   - Mở tab **Actions** trên GitHub -> Chọn lượt chạy **Build Latte Android APK** mới nhất.
   - Cuộn xuống mục **Artifacts** ở cuối trang và tải **Latte-Android-APK** (chứa file `Latte-arm64.apk` đã ký số sẵn sàng cài đặt).
