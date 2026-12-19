import { router } from 'expo-router';
import {
  Image,
  type ImageSourcePropType,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, spacing } from '@/theme';

import { useOnboardingFlow } from '../hooks/useOnboardingFlow';

const ILLUSTRATION =
  require('../../../../assets/onboarding/illustration.png') as ImageSourcePropType;
const LOGO = require('../../../../assets/onboarding/gift.png') as ImageSourcePropType;

const BENEFITS: readonly { icon: ImageSourcePropType; title: string; description: string }[] = [
  {
    icon: require('../../../../assets/onboarding/bell.png') as ImageSourcePropType,
    title: 'Nhắc trước 14, 7, 3, 1 ngày',
    description: 'Chỉ nhắc việc chưa xong, không làm phiền.',
  },
  {
    icon: require('../../../../assets/onboarding/history.png') as ImageSourcePropType,
    title: 'Lưu sở thích và lịch sử quà',
    description: 'Cảnh báo khi món quà đã từng được tặng.',
  },
  {
    icon: require('../../../../assets/onboarding/sparkles.png') as ImageSourcePropType,
    title: 'Gợi ý quà bằng AI',
    description: 'Theo sở thích và ngân sách. Bạn luôn là người quyết định.',
  },
];

/** SCR-01: giới thiệu GiftMate ở lần mở app đầu tiên. */
export function WelcomeScreen() {
  const flow = useOnboardingFlow();
  const isSignedIn = useAuthStore((state) => state.status === 'authenticated');

  return (
    <Screen isFlush>
      <ScrollView contentContainerStyle={styles.content} bounces={false}>
        <View style={styles.topBar}>
          <View style={styles.brand}>
            <View style={styles.logo}>
              <Image source={LOGO} style={styles.logoIcon} accessibilityIgnoresInvertColors />
            </View>
            <Text style={styles.brandName}>GiftMate</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => void flow.skip()}
            style={styles.skip}
          >
            <Text style={styles.skipText}>Bỏ qua</Text>
          </Pressable>
        </View>

        <View style={styles.hero}>
          <Image
            source={ILLUSTRATION}
            style={styles.illustration}
            accessibilityLabel="Lịch và hộp quà"
          />
        </View>

        <Text accessibilityRole="header" style={styles.title}>
          Không còn quên một dịp quan trọng nào
        </Text>
        <Text style={styles.subtitle}>
          GiftMate nhắc bạn đúng lúc, nhớ giúp bạn ai thích gì và đã tặng gì.
        </Text>

        <View style={styles.benefits}>
          {BENEFITS.map((benefit) => (
            <View key={benefit.title} style={styles.benefit}>
              <View style={styles.benefitIcon}>
                <Image source={benefit.icon} style={styles.benefitImage} />
              </View>
              <View style={styles.benefitText}>
                <Text style={styles.benefitTitle}>{benefit.title}</Text>
                <Text style={styles.benefitDescription}>{benefit.description}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.spacer} />

        <View style={styles.footer}>
          <Button
            title="Bắt đầu – thêm người đầu tiên"
            onPress={() => router.push('/onboarding/recipient')}
          />
          {isSignedIn ? null : (
            <Pressable
              accessibilityRole="button"
              onPress={() => void flow.openLogin()}
              style={styles.link}
            >
              <Text style={styles.linkText}>Tôi đã có tài khoản</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
    marginTop: spacing.sm,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logo: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoIcon: { width: 18, height: 18 },
  brandName: { fontFamily: fonts.bold, fontSize: 18, color: colors.text },
  skip: { height: 44, justifyContent: 'center' },
  skipText: { fontFamily: fonts.medium, fontSize: fontSize.md, color: colors.textMuted },
  hero: {
    marginTop: 27,
    height: 202,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  illustration: { width: 260, height: 200 },
  title: {
    marginTop: 28,
    fontFamily: fonts.bold,
    fontSize: fontSize.title,
    lineHeight: 35,
    letterSpacing: -0.28,
    color: colors.text,
  },
  subtitle: {
    marginTop: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    lineHeight: 22.5,
    color: colors.textMuted,
  },
  benefits: { marginTop: spacing.lg, gap: 14 },
  benefit: { flexDirection: 'row', gap: 12 },
  benefitIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitImage: { width: 20, height: 20 },
  benefitText: { flex: 1 },
  benefitTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    lineHeight: 21,
    color: colors.text,
  },
  benefitDescription: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    lineHeight: 21,
    color: colors.textMuted,
  },
  spacer: { flex: 1, minHeight: spacing.lg },
  footer: { gap: spacing.xs },
  link: { height: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontFamily: fonts.medium, fontSize: fontSize.md, color: colors.primary },
});
