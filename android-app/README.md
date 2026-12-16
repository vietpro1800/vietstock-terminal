# App Android ThảoChi Stock (APK cài ngoài)

Vỏ app Capacitor mở thẳng web `https://vietpro1800.github.io/vietstock-terminal/`. Sửa web là app có ngay; chỉ khi đổi
thư mục này mới cần cài APK mới.

## Tải và cài

1. Trên điện thoại Android mở https://github.com/vietpro1800/vietstock-terminal/releases/latest/download/ThaoChiStock.apk
2. Mở file vừa tải. Máy hỏi "cho phép cài ứng dụng từ nguồn này" thì bật cho trình duyệt đó.
3. Play Protect có thể cảnh báo vì app không qua cửa hàng: chọn "Vẫn cài".

## Khóa ký (bắt buộc để đăng Releases)

GitHub Actions ký APK bằng khóa trong mục bí mật của repo (Settings → Secrets and variables → Actions):

- `ANDROID_KEYSTORE_BASE64`: file keystore `.jks` mã hóa base64 (bí danh khóa `thaochi`).
- `ANDROID_KEYSTORE_PASSWORD`: mật khẩu keystore (cũng là mật khẩu khóa).

Giữ bản sao khóa ở nơi an toàn. Mất khóa thì bản cập nhật sau không cài đè được bản cũ (phải gỡ app rồi cài lại).
Không commit keystore hay mật khẩu vào repo.

Tạo khóa mới (máy có Java):

```
keytool -genkeypair -v -storetype PKCS12 -keystore thaochi.jks -alias thaochi -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=ThaoChi Stock"
base64 -w0 thaochi.jks > keystore.b64
```

## Build

- Tự động: `.github/workflows/android-apk.yml` chạy khi push lên `main` có đổi `android-app/`, khi đẩy tag `app-v*`,
  hoặc bấm "Run workflow" ở tab Actions. Có khóa → APK đã ký đăng lên Releases; chưa có khóa → chỉ build bản debug (tải ở trang lượt chạy).
- Máy riêng (cần Node 24, JDK 21, Android SDK): `npm ci && npx cap sync android && cd android && ./gradlew assembleDebug`.
