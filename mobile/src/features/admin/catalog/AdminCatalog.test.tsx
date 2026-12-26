import { fireEvent, render, screen } from '@testing-library/react-native';

import { adminApi } from '@/services/api/admin.api';

import { AdminCatalog } from './AdminCatalog';

jest.mock('@expo/vector-icons', () => ({
  Feather: jest.fn(),
  Ionicons: jest.fn(),
}));
jest.mock(
  'react-native-safe-area-context',
  () =>
    jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-router', () => ({
  usePathname: () => '/admin/products',
  useFocusEffect(effect: () => void) {
    jest.requireActual('react').useEffect(effect, [effect]);
  },
}));
jest.mock('@/services/api/admin.api', () => ({
  adminApi: { products: jest.fn() },
}));
jest.mock('@/store/auth.store', () => ({
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ user: { id: '1', role: 'ADMIN' }, getSessionIdentity: () => 1 }),
}));

test('tìm từ trang đầu, giữ từ khóa khi đổi trạng thái', async () => {
  const products = jest.mocked(adminApi.products);
  const item = {
    productId: '938',
    version: 1,
    catalogVersion: '1000',
    title: 'Lò nướng',
    category: 'Nhà bếp',
    priceVnd: 1490000,
    active: true,
  };
  products.mockResolvedValue({
    categories: [{ name: 'Nhà bếp', count: 51 }],
    items: [item],
    page: 0,
    size: 20,
    total: 51,
  });
  await render(<AdminCatalog />);
  await fireEvent.press(await screen.findByText('Trang sau'));
  expect(products).toHaveBeenLastCalledWith(
    expect.anything(),
    1,
    '',
    true,
    undefined,
  );

  await fireEvent.changeText(
    screen.getByPlaceholderText('Tìm tên, mã hoặc danh mục'),
    ' Nhà bếp ',
  );
  await fireEvent.press(screen.getByLabelText('Tìm sản phẩm'));
  expect(products).toHaveBeenLastCalledWith(
    expect.anything(),
    0,
    'Nhà bếp',
    true,
    undefined,
  );
  expect(await screen.findByText('#938 · Nhà bếp')).toBeTruthy();

  products.mockResolvedValue({
    categories: [],
    items: [],
    page: 0,
    size: 20,
    total: 0,
  });
  await fireEvent.press(screen.getByText('Đã ngừng bán'));
  expect(products).toHaveBeenLastCalledWith(
    expect.anything(),
    0,
    'Nhà bếp',
    false,
    undefined,
  );
  expect(await screen.findByText('Không có sản phẩm phù hợp.')).toBeTruthy();
  expect(screen.queryByText('Lò nướng')).toBeNull();
});

test('chọn danh mục dù trang hiện tại không có sản phẩm', async () => {
  const products = jest.mocked(adminApi.products);
  products.mockResolvedValue({
    categories: [
      { name: 'Sách', count: 218 },
      { name: 'Sách nghệ thuật', count: 127 },
    ],
    items: [],
    total: 0,
    page: 0,
    size: 20,
  });
  await render(<AdminCatalog />);
  await fireEvent.press(await screen.findByText('2 danh mục'));
  expect(screen.getByText('127 sản phẩm')).toBeTruthy();
  await fireEvent.press(screen.getByText('Sách'));
  expect(products).toHaveBeenLastCalledWith(
    expect.anything(),
    0,
    '',
    true,
    'Sách',
  );
  await fireEvent.press(screen.getByLabelText('Chọn danh mục'));
  await fireEvent.press(screen.getByText('Tất cả danh mục'));
  expect(products).toHaveBeenLastCalledWith(
    expect.anything(),
    0,
    '',
    true,
    undefined,
  );
});

test('gửi mã hiển thị dạng chuỗi và báo khi không có kết quả', async () => {
  const products = jest.mocked(adminApi.products);
  products.mockResolvedValue({
    categories: [],
    items: [],
    total: 0,
    page: 0,
    size: 20,
  });
  await render(<AdminCatalog />);
  await screen.findByText('Không có sản phẩm phù hợp.');

  await fireEvent.changeText(
    screen.getByPlaceholderText('Tìm tên, mã hoặc danh mục'),
    ' #9007199254740993 ',
  );
  await fireEvent.press(screen.getByLabelText('Tìm sản phẩm'));

  expect(products).toHaveBeenLastCalledWith(
    expect.anything(),
    0,
    '#9007199254740993',
    true,
    undefined,
  );
  expect(await screen.findByText('Không có sản phẩm phù hợp.')).toBeTruthy();
});
