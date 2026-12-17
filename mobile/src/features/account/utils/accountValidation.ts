import type { ChangePasswordPayload } from '../types/account.types';

export function validateDisplayName(displayName: string): string | null {
  if (!displayName.trim()) {
    return 'Vui lòng nhập tên hiển thị.';
  }

  if (displayName.trim().length > 100) {
    return 'Tên hiển thị không được vượt quá 100 ký tự.';
  }

  return null;
}

export function validatePassword(values: ChangePasswordPayload, confirmPassword: string) {
  const errors: {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  } = {};

  if (!values.currentPassword) {
    errors.currentPassword = 'Vui lòng nhập mật khẩu hiện tại.';
  }

  if (!values.newPassword) {
    errors.newPassword = 'Vui lòng nhập mật khẩu mới.';
  } else if (values.newPassword.length < 8) {
    errors.newPassword = 'Mật khẩu mới phải có ít nhất 8 ký tự.';
  } else if (values.newPassword.length > 72) {
    errors.newPassword = 'Mật khẩu mới không được vượt quá 72 ký tự.';
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Vui lòng xác nhận mật khẩu mới.';
  } else if (confirmPassword !== values.newPassword) {
    errors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
  }

  return errors;
}

export function hasPasswordErrors(errors: ReturnType<typeof validatePassword>): boolean {
  return Object.keys(errors).length > 0;
}
