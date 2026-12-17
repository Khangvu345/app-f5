import type { Product, ProductInput, ProductPatch } from '@/types/admin';

const OPTIONAL_FIELDS = [
  'purchaseUrl',
  'storeAddress',
  'imageUrl',
  'category',
  'description',
] as const;

export type ProductDraft = Record<keyof ProductInput, string>;

export const PRODUCT_FIELDS: readonly {
  key: keyof ProductDraft;
  label: string;
}[] = [
  { key: 'title', label: 'Tên sản phẩm' },
  { key: 'priceVnd', label: 'Giá (VND)' },
  { key: 'purchaseUrl', label: 'Liên kết mua HTTPS' },
  { key: 'storeAddress', label: 'Địa chỉ cửa hàng' },
  { key: 'imageUrl', label: 'Liên kết ảnh HTTPS' },
  { key: 'category', label: 'Danh mục' },
  { key: 'description', label: 'Mô tả' },
  { key: 'tags', label: 'Thẻ (phân tách bằng dấu phẩy)' },
];

export function productDraft(product: Product | null): ProductDraft {
  return {
    title: product?.title ?? '',
    priceVnd: product ? String(product.priceVnd) : '',
    purchaseUrl: product?.purchaseUrl ?? '',
    storeAddress: product?.storeAddress ?? '',
    imageUrl: product?.imageUrl ?? '',
    category: product?.category ?? '',
    description: product?.description ?? '',
    tags: product?.tags?.join(', ') ?? '',
  };
}

export function productInput(
  draft: ProductDraft,
  product: Product | null,
): ProductInput | string {
  const title = draft.title.trim();
  const priceVnd = Number(draft.priceVnd.trim());
  if (!title || title.length > 200) {
    return 'Nhập tên sản phẩm từ 1 đến 200 ký tự.';
  }
  if (
    !/^\d+$/.test(draft.priceVnd.trim()) ||
    !Number.isSafeInteger(priceVnd) ||
    priceVnd < 1
  ) {
    return 'Giá sản phẩm phải là số nguyên dương.';
  }
  const input: ProductInput = { title, priceVnd };
  for (const field of OPTIONAL_FIELDS) {
    const value = draft[field].trim();
    if (!value && product?.[field]) {
      const label = PRODUCT_FIELDS.find(
        (entry) => entry.key === field,
      )?.label;
      return `Vui lòng giữ hoặc cập nhật trường ${label}.`;
    }
    if (value) input[field] = value;
  }
  if (!input.purchaseUrl && !input.storeAddress) {
    return 'Nhập liên kết mua hoặc địa chỉ cửa hàng.';
  }
  if (
    [input.purchaseUrl, input.imageUrl].some(
      (url) => url && !/^https:\/\/[^/\s?#]+(?:[/?#]\S*)?$/.test(url),
    )
  ) {
    return 'Liên kết mua và liên kết ảnh phải là địa chỉ HTTPS hợp lệ.';
  }
  const tags = draft.tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  if (tags.length || product?.tags?.length) input.tags = tags;
  return input;
}

export function productPatch(
  product: Product,
  input: ProductInput,
): ProductPatch | null {
  const patch: ProductPatch = { expectedVersion: product.version };
  if (input.title !== product.title) patch.title = input.title;
  if (input.priceVnd !== product.priceVnd) patch.priceVnd = input.priceVnd;
  for (const field of OPTIONAL_FIELDS) {
    const value = input[field];
    if (value !== undefined && value !== product[field]) patch[field] = value;
  }
  if (
    input.tags &&
    JSON.stringify(input.tags) !== JSON.stringify(product.tags ?? [])
  ) {
    patch.tags = input.tags;
  }
  return Object.keys(patch).length > 1 ? patch : null;
}
