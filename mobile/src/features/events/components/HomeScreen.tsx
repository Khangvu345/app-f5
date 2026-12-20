import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Header } from '@/components/ui/Header';
import { Icon } from '@/components/ui/Icon';
import { Loading } from '@/components/ui/Loading';
import { Screen } from '@/components/ui/Screen';
import { getTrialUsage } from '@/services/storage/local-storage';
import { useAuthStore } from '@/store/auth.store';
import { colors, fonts, fontSize, radius, spacing } from '@/theme';

import { setTaskDone } from '../api/event-detail.api';
import { useHome, type HomeData } from '../hooks/useHome';
import { EVENT_TYPE_ICONS, type EventTask } from '../types/events.types';
import { daysUntil, formatDate, formatDayLabel, formatDaysUntil, parseYmd } from '../utils/dates';
import { formatMoney, progressPercent } from '../utils/format';

import { OccurrenceRow, openOccurrence } from './OccurrenceRow';
import { ProgressBar } from './ProgressBar';
import { QuickAddSheet } from './QuickAddSheet';
import { TrialUsageCard } from './TrialUsageCard';

function NextEventCard({ data }: { data: HomeData }) {
  const router = useRouter();
  const next = data.next;
  if (!next) return null;

  const days = daysUntil(next.date, data.today);
  const total = next.openTaskCount + next.doneTaskCount;
  const percent = progressPercent(next.doneTaskCount, total);
  const names = next.recipientNames.join(', ');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Sự kiện gần nhất: ${next.title}, ${formatDaysUntil(days)}`}
      onPress={() => openOccurrence(next)}
    >
      <Card style={styles.nextCard}>
        <View style={styles.nextTop}>
          <View style={styles.nextIcon}>
            <Icon name={EVENT_TYPE_ICONS[next.eventType]} size={24} color={colors.primary} />
          </View>
          <View style={styles.nextText}>
            <Text numberOfLines={2} style={styles.nextTitle}>
              {next.title}
            </Text>
            <Text numberOfLines={1} style={styles.muted}>
              {[names ? `Cho ${names}` : null, formatDate(next.date)].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Badge label={formatDaysUntil(days)} tone={days <= 3 ? 'danger' : 'primary'} />
        </View>
        {total > 0 ? (
          <View style={styles.progress}>
            <View style={styles.progressLabels}>
              <Text style={styles.muted}>Tiến độ chuẩn bị</Text>
              <Text style={styles.progressValue}>{`${next.doneTaskCount}/${total} việc`}</Text>
            </View>
            <ProgressBar percent={percent} label="Tiến độ chuẩn bị" />
          </View>
        ) : (
          <Text style={styles.muted}>Chưa có việc chuẩn bị nào cho dịp này.</Text>
        )}
        <View style={styles.nextActions}>
          <View style={styles.nextActionMain}>
            <Button
              title="Gợi ý quà"
              icon="sparkles-outline"
              onPress={() => router.push('/(app)/(tabs)/discover')}
            />
          </View>
          <View style={styles.nextActionSide}>
            <Button title="Chi tiết" variant="secondary" onPress={() => openOccurrence(next)} />
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

/** Thời gian giữ việc vừa tick để có thể Hoàn tác trước khi ghi nhận xong. */
const UNDO_WINDOW_MS = 5000;

function clearUndoTimer(ref: { current: ReturnType<typeof setTimeout> | null }) {
  if (ref.current) {
    clearTimeout(ref.current);
    ref.current = null;
  }
}

function TodayTasks({
  data,
  undoTaskId,
  onToggle,
  onUndo,
}: {
  data: HomeData;
  undoTaskId: string | null;
  onToggle: (task: EventTask) => void;
  onUndo: () => void;
}) {
  if (data.tasks.length === 0) {
    return (
      <Card style={styles.sectionCard}>
        <Text style={styles.muted}>Hôm nay bạn không có việc nào cần làm.</Text>
      </Card>
    );
  }

  return (
    <Card style={styles.sectionCard}>
      {data.tasks.map((task) => {
        const isDone = task.isDone || task.id === undoTaskId;
        return (
          <View key={task.id} style={styles.task}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isDone }}
              accessibilityLabel={`${task.title}, ${task.eventTitle}`}
              disabled={isDone}
              onPress={() => onToggle(task)}
              style={styles.taskMain}
            >
              <Icon
                name={isDone ? 'checkbox' : 'square-outline'}
                size={22}
                color={isDone ? colors.primary : colors.textMuted}
              />
              <View style={styles.taskText}>
                <Text style={[styles.taskTitle, isDone && styles.taskTitleDone]}>{task.title}</Text>
                <Text style={styles.muted}>{task.eventTitle}</Text>
              </View>
            </Pressable>
            {task.id === undoTaskId ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Hoàn tác ${task.title}`}
                hitSlop={8}
                onPress={onUndo}
              >
                <Text style={styles.undo}>Hoàn tác</Text>
              </Pressable>
            ) : task.dueOn && task.dueOn < data.today && !isDone ? (
              <Badge label="Quá hạn" tone="danger" />
            ) : null}
          </View>
        );
      })}
    </Card>
  );
}

/** Thẻ Bắt đầu nhanh (SCR-02b): tiến độ lấy từ dữ liệu thật của hồ sơ, không tự đánh dấu. */
function QuickStartCard({ data, isGuest }: { data: HomeData; isGuest: boolean }) {
  const router = useRouter();
  const steps = [
    {
      id: 'recipient',
      title: 'Thêm người nhận đầu tiên',
      done: data.recipientCount > 0,
      onPress: () => router.push('/recipients/new'),
    },
    {
      id: 'event',
      title: 'Thêm một sự kiện',
      done: data.hasEvents,
      onPress: () => router.push('/events/new'),
    },
    {
      id: 'budget',
      title: 'Đặt ngân sách quà năm nay',
      done: typeof data.budget?.amount === 'number',
      // Khách chưa có tài khoản nên ngân sách phải đăng nhập trước.
      onPress: () => router.push(isGuest ? '/(auth)/login' : '/(app)/budget'),
    },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  const percent = Math.round((doneCount / steps.length) * 100);

  return (
    <>
      <Text style={styles.sectionTitle}>{`Bắt đầu nhanh · ${doneCount}/${steps.length}`}</Text>
      <Card style={styles.sectionCard}>
        <ProgressBar percent={percent} label="Tiến độ bắt đầu nhanh" />
        {steps.map((step) => (
          <Pressable
            key={step.id}
            accessibilityRole="button"
            accessibilityLabel={step.done ? `${step.title}, đã xong` : step.title}
            onPress={step.onPress}
            style={styles.task}
          >
            <Icon
              name={step.done ? 'checkmark-circle' : 'ellipse-outline'}
              size={24}
              color={step.done ? colors.primary : colors.textMuted}
            />
            <Text
              style={[styles.taskTitle, styles.taskTextFlex, step.done && styles.taskTitleDone]}
            >
              {step.title}
            </Text>
            {step.done ? (
              <Text style={styles.muted}>Xong</Text>
            ) : (
              <Icon name="chevron-forward" size={18} color={colors.textMuted} />
            )}
          </Pressable>
        ))}
      </Card>
    </>
  );
}

function BudgetCard({ data }: { data: HomeData }) {
  const router = useRouter();
  const budget = data.budget;
  const year = parseYmd(data.today).year;

  function handlePress() {
    if (budget === null) {
      router.push('/(auth)/login');
      return;
    }

    router.push('/(app)/statistics');
  }

  if (budget === null) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Đăng nhập để sử dụng tính năng ngân sách"
        onPress={handlePress}
      >
        <Card style={styles.sectionCard}>
          <View style={styles.progressLabels}>
            <Text style={styles.cardTitle}>Ngân sách năm {year}</Text>
            <Icon name="chevron-forward" size={20} color={colors.primary} />
          </View>
          <Text style={styles.muted}>
            Đăng nhập để thiết lập ngân sách và theo dõi chi tiêu của bạn.
          </Text>
          <Text style={styles.progressValue}>Đăng nhập ngay</Text>
        </Card>
      </Pressable>
    );
  }

  const percent = budget.percent ?? 0;
  const spentLabel = formatMoney(budget.spent, budget.actualSpendX100);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Mở thống kê ngân sách"
      onPress={handlePress}
    >
      <Card style={styles.sectionCard}>
        <View style={styles.progressLabels}>
          <Text style={styles.cardTitle}>{`Ngân sách năm ${year}`}</Text>
          {budget.amount ? <Text style={styles.progressValue}>{`${percent}%`}</Text> : null}
        </View>

        {budget.amount ? (
          <>
            <ProgressBar
              percent={percent}
              label={`Đã chi ${percent}% ngân sách năm`}
              tone={budget.alert ? 'danger' : 'primary'}
            />
            <Text style={styles.muted}>
              {`Đã chi ${spentLabel} / ${formatMoney(budget.amount, budget.budgetAmountX100)}`}
            </Text>
          </>
        ) : (
          <Text style={styles.muted}>
            {budget.spent > 0
              ? `Đã chi ${spentLabel}. Bạn chưa đặt ngân sách cho năm nay.`
              : 'Bạn chưa đặt ngân sách cho năm nay.'}
          </Text>
        )}
      </Card>
    </Pressable>
  );
}

export function HomeScreen() {
  const router = useRouter();
  const profile = useAuthStore((s) => s.profile);
  const isGuest = useAuthStore((s) => s.status === 'guest');

  const { state, reload, refresh } = useHome();
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [trialUsage, setTrialUsage] = useState<Awaited<ReturnType<typeof getTrialUsage>> | null>(
    null,
  );

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      if (!isGuest) {
        setTrialUsage(null);
        return () => {
          isActive = false;
        };
      }

      void getTrialUsage()
        .then((usage) => {
          if (isActive) setTrialUsage(usage);
        })
        .catch(() => {
          if (isActive) setTrialUsage(null);
        });

      return () => {
        isActive = false;
      };
    }, [isGuest]),
  );
  // Việc vừa tick: giữ trên màn hình, gạch ngang trong vài giây để có thể Hoàn tác.
  const [undoTaskId, setUndoTaskId] = useState<string | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bản sao đồng bộ của undoTaskId để dùng trong cleanup khi rời màn (state có thể đã cũ).
  const pendingUndoRef = useRef<string | null>(null);

  const commitUndoWindow = useCallback(() => {
    clearUndoTimer(undoTimer);
    pendingUndoRef.current = null;
    setUndoTaskId(null);
    refresh();
  }, [refresh]);

  // Rời màn (blur) khi còn đang chờ Hoàn tác: chốt việc đã xong, không để nút Hoàn tác treo.
  useFocusEffect(
    useCallback(() => {
      return () => {
        if (pendingUndoRef.current !== null) commitUndoWindow();
      };
    }, [commitUndoWindow]),
  );

  useEffect(() => () => clearUndoTimer(undoTimer), []);

  async function handleToggleTask(task: EventTask) {
    if (!profile || task.isDone) return;
    if (pendingUndoRef.current !== null) commitUndoWindow();
    await setTaskDone(profile, task.id, true);
    pendingUndoRef.current = task.id;
    setUndoTaskId(task.id);
    undoTimer.current = setTimeout(commitUndoWindow, UNDO_WINDOW_MS);
  }

  async function handleUndo() {
    const taskId = pendingUndoRef.current;
    if (!profile || taskId === null) return;
    clearUndoTimer(undoTimer);
    pendingUndoRef.current = null;
    setUndoTaskId(null);
    await setTaskDone(profile, taskId, false);
    refresh();
  }

  function renderBody() {
    if (!profile || state.status === 'loading') return <Loading />;
    if (state.status === 'error') return <ErrorState message={state.message} onRetry={reload} />;

    const data = state.data;
    const hasNextEvent = data.hasEvents && data.next !== null;

    return (
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {isGuest ? <TrialUsageCard usage={trialUsage} /> : null}

        {hasNextEvent ? (
          <>
            <Text style={styles.sectionTitle}>Sự kiện gần nhất</Text>
            <NextEventCard data={data} />

            <Text style={styles.sectionTitle}>Việc hôm nay</Text>
            <TodayTasks
              data={data}
              undoTaskId={undoTaskId}
              onToggle={(task) => void handleToggleTask(task)}
              onUndo={() => void handleUndo()}
            />
          </>
        ) : (
          <>
            <EmptyState
              icon="calendar-outline"
              title="Chưa có dịp nào sắp tới"
              description={
                profile.serverUserId === null
                  ? 'Thêm sinh nhật hoặc ngày kỷ niệm đầu tiên. GiftMate sẽ nhắc bạn đúng ngày.'
                  : 'Thêm sinh nhật hoặc ngày kỷ niệm đầu tiên. GiftMate sẽ nhắc bạn từ 2 tuần trước.'
              }
              actionTitle="Thêm sự kiện đầu tiên"
              onAction={() => router.push('/events/new')}
            />
            <QuickStartCard data={data} isGuest={profile.serverUserId === null} />
          </>
        )}

        {!isGuest ? <BudgetCard data={data} /> : null}

        {hasNextEvent ? (
          <>
            <Text style={styles.sectionTitle}>Trong 30 ngày tới</Text>
            {data.upcoming.length === 0 ? (
              <Card style={styles.sectionCard}>
                <Text style={styles.muted}>Không có sự kiện nào khác trong 30 ngày tới.</Text>
              </Card>
            ) : (
              <View style={styles.list}>
                {data.upcoming.map((item) => (
                  <OccurrenceRow key={item.id} item={item} today={data.today} />
                ))}
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
    );
  }

  const today = state.status === 'ready' ? state.data.today : null;

  return (
    <Screen isFlush edges={['left', 'right']}>
      <Header
        title="Hôm nay"
        subtitle={today ? formatDayLabel(today) : undefined}
        actionIcon="person-outline"
        actionLabel="Cá nhân"
        onActionPress={() => router.push('/(app)/profile')}
      />
      {renderBody()}
      <View style={styles.fabWrap} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Thêm nhanh"
          onPress={() => setIsQuickAddOpen(true)}
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        >
          <Icon name="add" size={22} color={colors.primaryText} />
          <Text style={styles.fabLabel}>Thêm nhanh</Text>
        </Pressable>
      </View>
      <QuickAddSheet isVisible={isQuickAddOpen} onClose={() => setIsQuickAddOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.sm,
    paddingBottom: 96,
    gap: spacing.sm + 4,
  },
  sectionTitle: {
    marginTop: spacing.sm,
    fontFamily: fonts.semiBold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  cardTitle: { fontFamily: fonts.semiBold, fontSize: fontSize.md, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.sm, color: colors.textMuted },
  nextCard: { padding: spacing.md, gap: spacing.md },
  nextTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nextIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  nextText: { flex: 1, gap: 2 },
  nextTitle: {
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  progress: { gap: spacing.sm },
  nextActions: { flexDirection: 'row', gap: spacing.sm },
  nextActionMain: { flex: 2 },
  nextActionSide: { flex: 1 },
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressValue: { fontFamily: fonts.semiBold, fontSize: fontSize.sm, color: colors.text },
  sectionCard: { padding: spacing.md, gap: spacing.sm + 4 },
  task: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  taskText: { flex: 1, gap: 2 },
  taskTitle: { fontFamily: fonts.medium, fontSize: fontSize.md, color: colors.text },
  taskTitleDone: { textDecorationLine: 'line-through', color: colors.textMuted },
  taskTextFlex: { flex: 1 },
  taskMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  undo: { fontFamily: fonts.semiBold, fontSize: fontSize.sm, color: colors.primary },
  list: { gap: spacing.sm },
  fabWrap: { position: 'absolute', right: spacing.screen, bottom: spacing.md },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 52,
    paddingHorizontal: spacing.md + 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  fabPressed: { opacity: 0.85 },
  fabLabel: { fontFamily: fonts.semiBold, fontSize: fontSize.md, color: colors.primaryText },
});
