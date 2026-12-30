# Mobile (Expo + TypeScript)

Stack: Expo (managed) · TypeScript · Expo Router · Zustand · Axios · expo-secure-store · ESLint + Prettier · Jest.

[Hướng dẫn dùng API GiftMate cho FE, BE và QA](../docs/api/README.md).

[Cài đặt và kiểm tra SQLite local cho GiftMate](../backend/src/main/resources/db/setup/README-local.md).

## Cài đặt

Dùng Node.js 24. Từ thư mục `mobile`, chạy `npm ci` khi cài lần đầu. Nếu chưa có `.env`, sao chép `.env.example` thành `.env`.

### Kết nối API chung

Trong `mobile/.env`, chỉ thay giá trị bên phải dấu `=` của dòng sau bằng URL gốc nhóm cung cấp.

```dotenv
EXPO_PUBLIC_API_BASE_URL=<URL_GỐC_API>
```

Giữ đúng một dòng cho biến này. URL đầy đủ kết thúc bằng `/api/v1`. Không thêm lại tiền tố hoặc nối đường dẫn riêng như `/auth/login`. Các biến `EXPO_PUBLIC_*` có thể đọc được từ ứng dụng, nên chỉ dùng cho thông tin công khai.

Sau khi đổi URL, dừng Metro bằng `Ctrl+C`, chọn lệnh bên dưới và quét mã QR mới bằng Camera trên iPhone. Dùng Expo Go tương thích SDK 58. Bản cài đã đóng gói cần được build lại để nhận URL mới.

### Expo Go và kết nối mạng

| Mạng của iPhone         | Backend                              | Lệnh trong thư mục `mobile`                                                                  |
| ----------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------- |
| Cùng Wi-Fi với máy tính | Local trên máy chạy Metro            | `npm run ios:go`                                                                             |
| Cùng Wi-Fi với máy tính | API chung trong `.env`               | `npm start -- --clear --go --lan`                                                            |
| 4G/5G hoặc Wi-Fi khác   | API chung truy cập được qua Internet | `npm start -- --clear --go --tunnel`                                                         |
| 4G/5G hoặc Wi-Fi khác   | Local có tunnel HTTPS riêng cho API  | Đặt URL tunnel API kèm `/api/v1` trong `.env`, rồi chạy `npm start -- --clear --go --tunnel` |

`--go` chọn Expo Go và `--clear` xóa cache Metro. Với `--lan`, iPhone tải mã ứng dụng trực tiếp từ máy tính qua mạng nội bộ. Với `--tunnel`, iPhone tải mã qua Internet. Giữ Metro chạy trong lúc thử.

- **Quét QR nhưng app chưa mở được** — Kiểm tra kết nối tới Metro (thường là cổng `8081`). Với LAN, cấp quyền Mạng cục bộ cho Expo Go. Nếu Wi-Fi chặn giao tiếp giữa các thiết bị, thử tunnel.
- **App mở được nhưng đăng nhập hết thời gian chờ** — Kiểm tra URL API từ Safari. Tunnel của Expo chỉ chuyển tiếp tới Metro. Khi dùng 4G/5G, địa chỉ LAN như `192.168.1.20:8080` thường nằm ngoài mạng mà iPhone truy cập được.

### Kết nối backend local

Các lệnh `npm run ios:go` và `npm run android:usb` tự đặt địa chỉ backend local cho phiên chạy, ghi đè giá trị trong `.env`. Chỉ dùng chúng khi backend chạy trên máy phát triển.

Phiên bản thư viện đã được ghim theo Expo SDK 58. Khi nâng cấp SDK, dùng `npx expo install --fix` để căn chỉnh lại.

## Build Android có ExpoSQLite

Sau khi kéo thay đổi cấu hình native, chạy `npx expo prebuild --platform android` trong `mobile` rồi build và cài lại APK. Lưu riêng các chỉnh sửa thủ công trong `android/` trước khi tạo lại thư mục này. Khởi động lại Metro không cập nhật thư viện native trong APK đã cài.

Với bản `expo-sqlite` của SDK 58 trong dự án, cấu hình Android đặt rõ `useSQLCipher: false` để Gradle biên dịch SQLite từ mã nguồn với chế độ SQLite mặc định. Kiểm tra `android/gradle.properties` có dòng `expo.sqlite.useSQLCipher=false`. Trên Windows, plugin `withShortCmakePaths` giới hạn độ dài đường dẫn tệp đối tượng của CMake để Ninja có thể build trong thư mục dự án dài.

Để kiểm tra bản release, chạy `./gradlew :app:assembleRelease` trong `mobile/android` (Windows dùng `.\gradlew.bat :app:assembleRelease`). Mở APK trên máy thử khi không có Metro, lưu một người nhận có tên và đủ ngày, tháng, năm sinh, đóng hẳn rồi mở lại ứng dụng. Kiểm tra hồ sơ vẫn còn và log không có lỗi `Cannot find native module 'ExpoSQLite'`.

## Lệnh thường dùng

| Lệnh                                        | Công dụng                                 |
| ------------------------------------------- | ----------------------------------------- |
| `npm run lint` / `lint:fix`                 | ESLint (không cho phép warning) / tự sửa  |
| `npm run format` / `format:check`           | Prettier: định dạng / chỉ kiểm tra        |
| `npm run typecheck`                         | TypeScript strict                         |
| `npm test` / `test:watch` / `test:coverage` | Jest + React Native Testing Library       |
| `npm run check`                             | Chạy cả bốn bước trên (dùng trước khi PR) |

Quy ước code đầy đủ: [CONVENTIONS.md](CONVENTIONS.md).

## Cấu trúc

```
src/
  app/                 # Expo Router (file-based)
    _layout.tsx        # root: hydrate session + route guard (Stack.Protected)
    (auth)/            # login, register (chỉ khi chưa đăng nhập)
    (app)/             # tabs: index, profile (khách và tài khoản)
  components/ui/       # Button, TextField, Screen
  config/env.ts        # đọc biến EXPO_PUBLIC_*
  services/api/        # axios client (+interceptor token/401), auth.api
  services/storage/    # token-storage (SecureStore)
  store/               # Zustand stores
  theme/               # design tokens (placeholder)
  types/ utils/
  *.test.ts(x)         # test đặt cạnh file được test (không đặt trong src/app)
```

## Ghi chú

- Alias import: `@/` → `src/`.
- Emulator Android gọi máy host qua `10.0.2.2`; thiết bị thật dùng IP LAN của máy chạy backend.
- Build release dùng HTTPS; HTTP thuần chỉ nên dùng khi phát triển.
- Chỉ biến có tiền tố `EXPO_PUBLIC_` được đưa vào bundle, tuyệt đối không để secret trong `.env` của app.
- Hợp đồng API và trạng thái triển khai nằm trong [hướng dẫn API](../docs/api/README.md); bộ đếm khách và hồ sơ SQLite được mô tả trong [bàn giao lưu trữ](../docs/api/local-storage.md).

## Expo Go trên iPhone cùng Wi-Fi

1. Dùng chung mạng Wi-Fi tin cậy với máy tính. Khởi động backend trên máy tính ở cổng 8080. Chạy `npm ci` khi mới lấy mã. Dừng Metro cũ và chạy `npm run ios:go` từ thư mục `mobile`. Lệnh dùng một IPv4 LAN cho cả QR Metro và API, giữ nguyên `.env`. Nếu máy có VPN hoặc nhiều card mạng, chọn đúng IPv4 của Wi-Fi, ví dụ `npm run ios:go -- 192.168.1.20`.
2. Trên iPhone, dùng Camera quét QR và mở bằng Expo Go tương thích SDK 58. Cho phép quyền Mạng cục bộ. Nếu đã từ chối, bật lại quyền cho Expo Go trong Cài đặt của iPhone.
3. Mở URL mà lệnh in ra bằng Safari trên điện thoại, dạng `http://<IPv4-máy-tính>:8080/api/v1/auth/oauth/google/config`. HTTP 200 hoặc 503 với `OAUTH_NOT_CONFIGURED` nghĩa là đã tới đúng API. Mã 503 báo thiếu cấu hình Google, vẫn thử được email. Nếu hết thời gian chờ, kiểm tra tường lửa cho mạng riêng và bảo đảm Wi-Fi cho phép hai thiết bị giao tiếp. Metro thường dùng cổng 8081, API dùng 8080. Không dùng `localhost` hoặc `10.0.2.2` trên iPhone.
4. Thử tạo dữ liệu Khách, đăng ký email, đăng xuất, đăng nhập lại, đóng và mở app, đổi tài khoản. Kiểm tra tách hồ sơ. Cả màn Đăng nhập và Đăng ký đều ẩn Apple. Google bị khóa kèm hướng dẫn vì Expo Go không chứa SDK Google Sign-In. Để xác thực Google thật, dùng bản cài native có cấu hình OAuth.

Nếu API và Metro ở hai máy khác nhau, đặt `EXPO_PUBLIC_API_BASE_URL` theo máy API và chạy `npx expo start --go --lan` trên máy Metro.

## Đăng nhập Google trên Android

Cả màn Đăng nhập và Tạo tài khoản đều có nút Google. Lần đầu đăng nhập Google tạo tài khoản Free. Những lần sau dùng lại tài khoản theo danh tính Google. Apple vẫn hiện ở cả hai màn với trạng thái “chưa hỗ trợ” và không mở đăng nhập.

### Chuẩn bị bản cài

1. Trong cùng dự án Google Cloud, tạo OAuth client loại **Web application** và **Android**. Nếu màn hình đồng ý còn ở chế độ thử nghiệm, thêm tài khoản thử theo cấu hình của dự án.
2. Đặt `GOOGLE_CLIENT_ID` bằng mã **Web** ở `.env` gốc nếu dùng Docker Compose, hoặc `backend/.env` nếu chạy Gradle. Chạy lại backend, ví dụ `docker compose up -d --build backend` ở gốc. Mở `http://127.0.0.1:8080/api/v1/auth/oauth/google/config` trên máy tính. HTTP 200 phải trả đúng `webClientId`. Mã 503 báo thiếu hoặc sai định dạng. Không nhập client secret.
3. Android cần Android SDK, JDK phù hợp với Gradle của Android và Platform Tools. Trong `mobile`, chạy `npm ci`. Nếu chưa có thư mục `android`, chạy `npx expo prebuild --platform android`. Nếu đã tạo từ cấu hình cũ, kiểm tra lại `applicationId` của APK. Từ `mobile/android` chạy `./gradlew :app:signingReport` hoặc `.\gradlew.bat :app:signingReport` trên Windows. Dùng SHA-1 của đúng biến thể đang cài cùng package `com.giftmate.dev` cho OAuth client **Android**. Nếu dùng bản phân phối có khóa ký khác, đăng ký đúng SHA-1 tương ứng. Bản QA19 dùng `com.giftmate.qa19` và có kho dữ liệu riêng trên thiết bị.
4. Có thể để trống `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. App lấy Web client ID công khai từ API khi bấm Google. Nếu đã đặt biến này, giá trị phải khớp backend. Kiểm tra và xóa giá trị cũ khi đổi dự án, rồi khởi động lại Metro.
5. Cài bản native mới sau khi thay đổi plugin. Máy cần Google Play Services và Internet để xác thực. Trên iOS bản native còn cần `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` khớp bundle identifier để tạo URL scheme.

### Điện thoại Android cắm USB

Bật USB debugging, xác nhận máy tính trên điện thoại và kiểm tra `adb devices` có đúng một điện thoại USB ở trạng thái `device`. Nếu thiếu `adb`, thêm Android SDK Platform Tools vào PATH hoặc đặt `ANDROID_HOME`. Backend chạy tại cổng 8080. Dừng Metro cũ trước khi chuyển chế độ. Chọn một lệnh trong thư mục `mobile`.

| Lệnh                          | Kiểm tra                                                                                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run android:usb`         | Build và mở bản Android trực tiếp trên điện thoại. Dùng bản này để thử Google.                                                                     |
| `npm run android:usb -- --go` | Chạy Metro cho Expo Go. Dùng Expo Go tương thích SDK 58, mở `exp://127.0.0.1:8081` trên máy đã nối USB. Thử email, dùng thử và trạng thái hai nút. |

Hai lệnh dùng `adb reverse` cho 8080 (API) và 8081 (Metro), đặt `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080/api/v1` riêng cho tiến trình đang chạy. Có thể xem bằng `adb -d reverse --list`. Nếu rút cáp, kết nối lại rồi chạy lại lệnh. Khi chạy từ Android Studio với Metro riêng, đặt URL trên trong `mobile/.env`, chạy `adb -d reverse tcp:8080 tcp:8080` và khởi động lại Metro. Kiểm tra URL cấu hình trên trình duyệt điện thoại để tách lỗi kết nối khỏi lỗi Google.

`10.0.2.2` dành cho Android Emulator. Nếu dùng Wi-Fi, đặt địa chỉ LAN của máy chạy API rồi dùng `npm run android:native` cho bản có Google. Chỉ nên dùng HTTP nội bộ cho bản debug. Dùng HTTPS khi phát hành.

### Phân biệt lỗi

| Dấu hiệu                               | Kiểm tra                                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Expo Go hiện hướng dẫn, Google bị khóa | Expo Go thiếu SDK Google native. Dùng đăng nhập email hoặc cài bản native.                                  |
| Không kết nối được API kể cả email     | Địa chỉ máy chủ, cổng 8080, chuyển tiếp USB và backend.                                                     |
| Không có đường dẫn cấu hình, HTTP 404  | Cập nhật backend và kiểm tra tiền tố `/api/v1`.                                                             |
| Google báo lỗi 10 hoặc DEVELOPER_ERROR | Đối chiếu package, SHA-1 của bản cài và dự án chứa Web client ID.                                           |
| HTTP 401 INVALID_ID_TOKEN              | Xác nhận Web client ID trùng với backend, thời gian máy chủ đúng và backend lấy được khóa công khai Google. |
| HTTP 409 EMAIL_ALREADY_USED            | Đăng nhập bằng phương thức ban đầu. Ứng dụng không tự liên kết tài khoản qua email.                         |

Xem [hợp đồng API và kiểm thử tài khoản](../docs/api/README.md#kiểm-tra-cấu-hình-oauth). Không đưa ID token, refresh token, mật khẩu, khóa ký hoặc client secret vào log và ảnh bàn giao.
