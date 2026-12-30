export function validateReset(
  code: string,
  password: string,
  confirmation: string,
): string | null {
  if (!/^[0-9]{8}$/.test(code)) {
    return 'Nhập đủ 8 chữ số trong email.';
  }
  if (!password.trim() || password.length < 8 || password.length > 72) {
    return 'Mật khẩu phải từ 8 đến 72 ký tự.';
  }
  if (new TextEncoder().encode(password).length > 72) {
    return 'Mật khẩu vượt quá 72 byte UTF-8. Hãy chọn mật khẩu ngắn hơn.';
  }
  if (password !== confirmation) {
    return 'Mật khẩu xác nhận không khớp.';
  }
  return null;
}
