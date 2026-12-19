import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Header } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { colors, fonts, fontSize, spacing } from '@/theme';

export default function AiDataScreen() {
  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header variant="bar" title="Dữ liệu & quyền riêng tư" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Dữ liệu được dùng cho gợi ý AI</Text>

        <Text style={styles.description}>
          Khi bạn gửi yêu cầu gợi ý quà, ứng dụng tạo nội dung tiêu chí từ thông tin bạn chọn và
          nhập. Chỉ cung cấp những thông tin cần thiết cho việc đề xuất quà.
        </Text>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Thông tin có thể được gửi</Text>
          <Text style={styles.item}>• Dịp tặng quà.</Text>
          <Text style={styles.item}>• Ngân sách tối thiểu và tối đa.</Text>
          <Text style={styles.item}>• Độ tuổi và mối quan hệ với người nhận, nếu có.</Text>
          <Text style={styles.item}>• Sở thích và nghề nghiệp.</Text>
          <Text style={styles.item}>• Những điều cần tránh khi chọn quà.</Text>
          <Text style={styles.item}>• Nội dung ghi chú thêm do bạn chủ động nhập, nếu có.</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Thông tin không nằm trong tiêu chí gửi từ ứng dụng
          </Text>
          <Text style={styles.item}>• Mã hồ sơ nội bộ của người nhận.</Text>
          <Text style={styles.item}>• Ngày sinh của người nhận.</Text>
          <Text style={styles.item}>• Ghi chú riêng tư trong hồ sơ người nhận.</Text>
          <Text style={styles.item}>
            • Toàn bộ lịch sử quà tặng và dữ liệu SQLite trên thiết bị.
          </Text>
        </View>

        <Text style={styles.description}>
          Thông tin xác thực phiên đăng nhập được sử dụng riêng cho việc gọi API, không nằm trong
          nội dung tiêu chí gợi ý. Việc máy chủ xử lý, lưu trữ hoặc chuyển tiếp dữ liệu sau khi nhận
          yêu cầu phụ thuộc vào cách triển khai backend và dịch vụ liên quan.
        </Text>

        <Text style={styles.description}>
          Không nhập mật khẩu, thông tin thanh toán hoặc dữ liệu nhạy cảm vào trường ghi chú thêm.
        </Text>

        <Button title="Đã hiểu" onPress={() => router.back()} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.screen,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.text,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    lineHeight: 22,
    color: colors.textMuted,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.text,
  },
  item: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    lineHeight: 22,
    color: colors.textMuted,
  },
});
