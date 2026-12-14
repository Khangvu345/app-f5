// Expo Go không có module Google Sign-In. Chỉ nạp SDK khi người dùng bấm đăng nhập.
export function loadGoogleSignIn() {
  return import('@react-native-google-signin/google-signin');
}
