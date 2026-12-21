import { fireEvent, render, screen } from '@testing-library/react-native';

import { useOnboardingFlow } from '../hooks/useOnboardingFlow';

import { OccasionStepScreen } from './OccasionStepScreen';

const dismissLimit = jest.fn();
let mockLimit: 'recipient' | 'event' | null = null;

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canDismiss: jest.fn() },
}));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
jest.mock('@/components/ui/Icon', () => {
  const icon = (): null => null;
  return { Icon: icon };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual<{ View: unknown }>('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('../hooks/useOnboardingFlow', () => ({
  useOnboardingFlow: jest.fn(),
}));

beforeEach(() => {
  dismissLimit.mockClear();
  jest.mocked(useOnboardingFlow).mockImplementation(
    () =>
      ({
        finish: jest.fn(),
        skip: jest.fn(),
        openLogin: jest.fn(),
        isSaving: false,
        error: null,
        limit: mockLimit,
        dismissLimit,
      }) as unknown as ReturnType<typeof useOnboardingFlow>,
  );
});

test.each(['recipient', 'event'] as const)(
  'dragging down dismisses the %s limit only once',
  async (limit) => {
    mockLimit = limit;
    await render(<OccasionStepScreen />);
    const grip = screen.getByTestId('sheet-drag-handle');
    const touch = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } });
    for (const end of [touch(50, 120), touch(50, 20), touch(180, 170)]) {
      await fireEvent(grip, 'responderGrant', touch(50, 100));
      await fireEvent(grip, 'responderMove', end);
      await fireEvent(grip, 'responderRelease', end);
    }
    expect(dismissLimit).not.toHaveBeenCalled();
    await fireEvent(grip, 'responderGrant', touch(50, 100));
    await fireEvent(grip, 'responderMove', touch(52, 164));
    await fireEvent(grip, 'responderRelease', touch(52, 164));
    expect(dismissLimit).toHaveBeenCalledTimes(1);
  },
);

afterEach(() => {
  mockLimit = null;
});

test('shows the event limit sheet when the event trial is used up', async () => {
  mockLimit = 'event';

  await render(<OccasionStepScreen />);

  expect(screen.getByText('Bạn đã hết lượt dùng thử')).toBeTruthy();
  expect(screen.getByText(/tối đa 3 sự kiện/)).toBeTruthy();
});

test('shows the recipient limit sheet when the recipient trial is used up', async () => {
  mockLimit = 'recipient';

  await render(<OccasionStepScreen />);

  expect(screen.getByText(/tối đa 2 người nhận/)).toBeTruthy();
});

test('says the occasion is saved only after the recipient birth date is complete', async () => {
  await render(<OccasionStepScreen />);

  expect(
    screen.getByText(
      'Lặp lại hằng năm. Dịp sẽ được lưu sau khi bạn bổ sung đủ ngày sinh của người nhận.',
    ),
  ).toBeTruthy();
});
