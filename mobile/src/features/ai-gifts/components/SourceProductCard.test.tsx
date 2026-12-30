import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import type { ProductSuggestion } from '../services/suggestions';

import { SourceProductCard } from './SourceProductCard';

// React Native nạp Image lần đầu khá chậm trên Windows.
jest.setTimeout(30000);

const product: ProductSuggestion = {
  requestId: '1',
  suggestionId: '2',
  productId: '9007199254740993',
  productVersion: 3,
  position: 1,
  title: 'Ngòi bút Kakimori',
  priceVnd: 450000,
  reason: 'Phù hợp với tiêu chí “viết tay” và nằm trong ngân sách đã chọn.',
};

afterEach(() => {
  jest.restoreAllMocks();
});

it('D03, R03 mở nguyên URL đã duyệt và hiển thị đúng dữ kiện khi chỉ có địa chỉ', async () => {
  const purchaseUrl = 'https://shop.test/nib?ref=demo&item=42';
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const view = await render(<SourceProductCard product={{ ...product, purchaseUrl }} />);
  await fireEvent.press(screen.getByRole('link'));
  expect(open).toHaveBeenCalledWith(purchaseUrl);
  const storeAddress = '40 Nguyễn Huệ, TP.HCM';
  await view.rerender(<SourceProductCard product={{ ...product, storeAddress }} number={1} />);
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByText(storeAddress)).toBeOnTheScreen();
  expect(screen.getByText('1. Ngòi bút Kakimori')).toBeOnTheScreen();
  expect(screen.getByText('450.000 ₫')).toBeOnTheScreen();
  expect(screen.getByText(product.reason)).toBeOnTheScreen();
});

it('đánh số theo danh sách đang xem thay vì vị trí trên từng trang API', async () => {
  const item = { ...product, position: 3 };
  const view = await render(<SourceProductCard product={item} number={1} />);
  expect(screen.getByText('1. Ngòi bút Kakimori')).toBeOnTheScreen();
  await view.rerender(<SourceProductCard product={item} />);
  expect(screen.getByText(product.title)).toBeOnTheScreen();
});

it('D03 xóa cảnh báo khi mở lại liên kết thành công', async () => {
  const purchaseUrl = 'https://shop.test/nib?ref=demo&item=42';
  jest
    .spyOn(Linking, 'openURL')
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(undefined);
  await render(<SourceProductCard product={{ ...product, purchaseUrl }} />);
  await fireEvent.press(screen.getByRole('link'));
  expect(await screen.findByRole('alert')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('link'));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('D05 thay ảnh thiếu hoặc tải lỗi, thử lại khi thẻ nhận URL mới', async () => {
  const item = { ...product, storeAddress: '40 Nguyễn Huệ' };
  const view = await render(<SourceProductCard product={item} />);
  expect(screen.getByLabelText('Quà tặng')).toBeOnTheScreen();
  const broken = { ...item, imageUrl: 'https://shop.test/broken.jpg' };
  await view.rerender(<SourceProductCard product={broken} />);
  await fireEvent(screen.getByLabelText(item.title), 'error', { nativeEvent: { error: '404' } });
  expect(screen.getByLabelText('Quà tặng')).toBeOnTheScreen();
  expect(screen.getByText(item.storeAddress)).toBeOnTheScreen();
  const fixed = { ...item, imageUrl: 'https://shop.test/new.jpg' };
  await view.rerender(<SourceProductCard product={fixed} />);
  expect(screen.getByLabelText(item.title)).toHaveProp('source', { uri: fixed.imageUrl });
});
