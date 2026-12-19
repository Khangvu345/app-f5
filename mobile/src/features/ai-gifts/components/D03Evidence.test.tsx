import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import local from '../../../../../docs/api/gd2/examples/11-suggestions-catalog-200.json';
import online from '../../../../../docs/api/gd2/examples/12-suggestions-1000-200.json';

import { SourceProductCard } from './SourceProductCard';

jest.setTimeout(30000);

afterEach(() => {
  jest.restoreAllMocks();
});

it('D03 · mã 234 trong danh mục 1000 mở nguyên link bán lẻ Artbook', async () => {
  const item = online.suggestions.find((s) => s.productId === '234')!;
  expect(online.catalogVersion).toBe('1000');
  expect(item).not.toHaveProperty('storeAddress');
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<SourceProductCard product={item} number={online.suggestions.indexOf(item) + 1} />);
  expect(screen.getByText('3. Kiến Trúc Nội Thất Tất Tần Tật Về Dự Án')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('link'));
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledWith(
    'https://artbook.com.vn/products/tat-tan-tat-ve-du-an-kien-truc-noi-that',
  );
});

it('D03 · mã 1 trong danh mục 32 hiện đúng địa chỉ và ẩn nút mở link', async () => {
  const item = local.suggestions.find((s) => s.productId === '1')!;
  expect(local.catalogVersion).toBe('32');
  expect(item).not.toHaveProperty('purchaseUrl');
  await render(<SourceProductCard product={item} number={local.suggestions.indexOf(item) + 1} />);
  expect(screen.getByText('1. Đèn kẹp sách')).toBeOnTheScreen();
  expect(screen.getByText('FAHASA, 40 Nguyễn Huệ, TP.HCM')).toBeOnTheScreen();
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.queryByText(/Xem nơi mua/)).toBeNull();
});
