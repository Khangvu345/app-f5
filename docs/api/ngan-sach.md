# Bàn giao ngân sách và cảnh báo thực chi cho FE (Issue #16)

Tài liệu này đủ để FE nối màn hình ngân sách mà không cần đọc SQL. Mọi kiểu đầu vào,
đầu ra và mã lỗi lấy từ hợp đồng chung duy nhất trong
[`mobile/src/types/budget.ts`](../../mobile/src/types/budget.ts). Yêu cầu gốc và phần
tiếp việc đầy đủ nằm ở
[`backend/ai-docs/issues/16.md`](../../backend/ai-docs/issues/16.md)
([Issue #16](https://github.com/Khangvu345/app-f5/issues/16), UC-09–10, GĐ1 · TV1).
Hai hàm dưới đây là giao diện lưu và đọc ngân sách. Các điểm xem hiện có trên
điện thoại được mô tả trong mục [Tích hợp GĐ1](#tích-hợp-gđ1).

Free và Premium dùng cùng chức năng ngân sách. Khách được mời đăng nhập khi truy cập
tính năng này. Dữ liệu ngân sách và thực chi lưu trong SQLite của đúng hồ sơ đang mở,
không gọi API cloud.

Khi nghiệm thu #16, kiểm tra đúng ngưỡng cảnh báo, tổng năm khi chưa có sự kiện sắp tới và lời mời đăng nhập cho Khách. Các API ngân sách trong OpenAPI dành cho tham chiếu cloud. [Tiếp việc #16](../../backend/ai-docs/issues/16.md#phạm-vi-hiện-tại-và-phần-fe-tiếp-nhận)

> **Đường dẫn import của hai hàm:** `saveBudget` từ
> `@/services/storage/budget-write`, `getBudgetSummary` từ
> `@/services/storage/budget-read`. Kiểu dữ liệu import từ `@/types/budget`.
> Chi tiết hợp đồng xem file `backend/ai-docs/issues/16.md`.

## Quy ước chung cần nhớ

- **Đơn vị tiền `_x100`:** `saveBudget` và `getBudgetSummary` dùng số tiền hiển
  thị nhân 100, biểu diễn dưới dạng **chuỗi thập phân** của số nguyên.
  Ví dụ: 500.000 VND là `"50000000"`, 399.999 VND là `"39999900"`, 400.000 VND là
  `"40000000"`, 300.000 VND là `"30000000"`, 450.000 VND là `"45000000"`.
- **ID 64 bit là chuỗi thập phân:** `occurrenceId` (ID lần diễn ra) và `budgetId` đều là
  chuỗi thập phân, kể cả khi ID lớn hơn `2^53 - 1` (ví dụ `"9007199254740993"`).
  Không chuyển qua `number`, không dùng `parseInt` rồi tính toán. Riêng `scopeYear`
  là `number` vì chỉ nằm trong khoảng 1–9999.
- **Một phạm vi chỉ có một ngân sách:** cùng một năm hoặc cùng một lần diễn ra chỉ có
  đúng một bản ghi ngân sách, bất kể đồng tiền. Lưu ngân sách VND cho năm 2026 rồi
  lưu tiếp ngân sách USD cho cùng năm 2026 sẽ **cập nhật cùng bản ghi** (đổi đồng tiền),
  không tạo thêm bản ghi mới.
- **Ngưỡng cảnh báo:** `alertThresholdPercent` từ 1 đến 100, mặc định 80 khi tạo mới
  mà người dùng chưa chọn. Sửa số tiền mà không đổi ngưỡng thì giữ ngưỡng đã đặt.
- **Cảnh báo quyết định trước khi hiển thị:** cảnh báo bật khi
  `thực chi × 100 >= ngân sách × ngưỡng`, tính bằng số nguyên đủ độ chính xác (BigInt).
  FE không tự tính lại cảnh báo từ phần trăm hiển thị.
- **Phần trăm chỉ để hiển thị:** `percent` được cắt bỏ phần lẻ sau chữ số thập phân
  thứ nhất, không làm tròn lên. Nhờ đó số hiển thị không bao giờ chạm ngưỡng trước
  khi cảnh báo bật (xem ví dụ 399.999 VND dưới đây).

## Lấy hồ sơ hiện tại

Truyền `profile` của phiên hiện tại từ auth store của #10 vào cả hai hàm.
Khi khởi động, chờ hydrate xong trước khi gọi. Với khách, hiển thị lời mời đăng nhập.
Nếu một callback còn giữ hồ sơ A sau khi chuyển sang B, service trả `PROFILE_MISMATCH`.
Sau đăng xuất, cùng callback đó nhận `LOGIN_REQUIRED`. Bỏ kết quả của màn hình cũ
và xóa dữ liệu đang hiển thị khi đổi phiên. Chỉ tải lại cho hồ sơ hiện tại và chỉ
lưu ngân sách theo một thao tác mới của người dùng.

`actualSpendX100` luôn là chuỗi tiền nguyên, kể cả khi tổng nhiều khoản vượt
giới hạn INTEGER 64 bit của SQLite. Giữ nguyên chuỗi khi định dạng tiền và dùng
trường `alert` mà service trả về để hiển thị cảnh báo.

## Tích hợp GĐ1

- **Hôm nay** đọc ngân sách và thực chi VND của năm hiện tại, kể cả khi chưa có sự kiện sắp tới.
- **Chi tiết sự kiện** và **Xem thống kê** của lần diễn ra đọc ngân sách hiệu lực và thực chi VND theo `occurrenceId`. Khi thiếu cả ngân sách riêng VND và mặc định của sự kiện, màn hình hiện trạng thái chưa đặt cùng thực chi.
- Hai màn hình đọc tổng từ `getBudgetSummary` và lấy màu cảnh báo từ `alert`. Số tiền `_x100` giữ dạng chuỗi thập phân đến bước định dạng và làm tròn đến đồng VND bằng `BigInt`. Với hồ sơ Khách, phần ngân sách hiện nút **Đăng nhập để xem ngân sách** và phần lịch, công việc vẫn dùng được. Khi đổi hồ sơ, màn hình bỏ kết quả đọc của hồ sơ cũ.
- Các hàm đọc cho màn hình giữ `amount`/`planned` và `spent` dưới dạng số VND cho nơi gọi cũ. `getOccurrenceBudget(profile, occurrenceId)` lấy ngân sách hiệu lực từ `getBudgetSummary`. Dùng `budgetAmountX100`, `actualSpendX100`, `alertThresholdPercent`, `percent` và `alert` để lấy số tiền chính xác và trạng thái ngân sách.
- FE nối màn hình đặt và sửa với `saveBudget` cho hai phạm vi, rồi đọc lại qua `getBudgetSummary` sau khi lưu ngân sách hoặc thay đổi khoản chi.

## Lưu ngân sách — `saveBudget`

```ts
import type { SaveBudgetInput, SaveBudgetResult } from '@/types/budget';

const ketQua: SaveBudgetResult = await saveBudget({
  profile, // LocalProfile của hồ sơ đang mở
  scope: { type: 'ANNUAL', scopeYear: 2026 },
  amountX100: '50000000', // 500.000 VND
  currency: 'VND',
  alertThresholdPercent: 80, // không truyền thì mặc định 80 khi tạo mới
});
```

- `scope` là `{ type: 'ANNUAL', scopeYear: number }` cho ngân sách năm, hoặc
  `{ type: 'EVENT', occurrenceId: string }` cho ngân sách một lần diễn ra
  (`occurrenceId` là chuỗi thập phân, lấy từ #12 — xem mục "Cho #12" dưới đây).
- `amountX100` là chuỗi thập phân, số tiền dương. `currency` là mã tiền tệ 3 chữ
  cái in hoa (`VND`, `USD`, ...). `alertThresholdPercent` từ 1 đến 100.
- Kết quả trả về bản ghi ngân sách sau khi lưu: `{ budgetId, scope, amountX100,
  currency, alertThresholdPercent }`, với `budgetId` là chuỗi thập phân.
- Gọi hai lần cho cùng một năm hoặc cùng một dịp sẽ cập nhật đúng một bản ghi,
  kể cả khi đổi đồng tiền. Sửa số tiền mà không truyền ngưỡng thì giữ ngưỡng cũ.
- Ghi lỗi (số tiền, mã tiền tệ, ngưỡng không hợp lệ, dịp không tồn tại) thì ngân
  sách trước đó giữ nguyên, không bị ghi đè. Hàm ném `BudgetError` — xem bảng mã
  lỗi dưới đây.

Ví dụ sửa ngân sách năm 2026 từ 500.000 lên 600.000 VND, giữ ngưỡng 80%:

```ts
await saveBudget({
  profile,
  scope: { type: 'ANNUAL', scopeYear: 2026 },
  amountX100: '60000000',
  currency: 'VND',
  // không truyền alertThresholdPercent: giữ ngưỡng 80 đã đặt trước đó
});
```

## Đọc tổng chi và cảnh báo — `getBudgetSummary`

```ts
import type { BudgetSummary, GetBudgetSummaryInput } from '@/types/budget';

const tomTat: BudgetSummary = await getBudgetSummary({
  profile, // LocalProfile của hồ sơ đang mở
  scope: { type: 'ANNUAL', scopeYear: 2026 },
  currency: 'VND',
});
```

Kết quả `BudgetSummary`:

| Trường | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `scope` | `BudgetScope` | Phạm vi vừa hỏi (năm hoặc lần diễn ra) |
| `currency` | `string` | Đồng tiền vừa hỏi |
| `budgetAmountX100` | `string \| null` | Ngân sách hiệu lực (`_x100`, chuỗi thập phân), `null` khi chưa có ngân sách cho phạm vi và đồng tiền này |
| `actualSpendX100` | `string` | Tổng thực chi (`_x100`, chuỗi thập phân), `'0'` khi chưa có khoản chi |
| `alertThresholdPercent` | `number \| null` | Ngưỡng của ngân sách hiệu lực, `null` khi chưa có ngân sách |
| `percent` | `number \| null` | Phần trăm thực chi so với ngân sách, chỉ để hiển thị, `null` khi chưa đặt ngân sách |
| `alert` | `boolean \| null` | `true` khi đã chạm ngưỡng, `false` khi chưa chạm, `null` khi chưa đặt ngân sách |

- Tổng chi và ngân sách được đọc trong cùng một lần đọc nhất quán, nên tổng luôn
  khớp với khoản chi mới nhất đã lưu (kể cả sau khi tạo, sửa hoặc bỏ khoản chi —
  đọc lại là thấy tổng mới, không cần tự cộng/trừ ở FE).
- Phạm vi `EVENT` ưu tiên bản ghi riêng của lần diễn ra cho đồng tiền đang đọc.
  Nếu thiếu bản ghi riêng VND, dùng mặc định VND của sự kiện với ngưỡng 80%.
  Thay đổi mặc định chỉ ảnh hưởng các lần diễn ra đang kế thừa. Thực chi vẫn
  được cộng theo từng lần diễn ra và tổng năm tính mỗi khoản hợp lệ một lần.
- Khoản chi không gắn dịp vẫn được tính vào tổng năm của năm ghi khoản chi.
  Các đồng tiền có tổng riêng, không cộng lẫn: hỏi `currency: 'USD'` thì chỉ nhận
  tổng USD, và nếu chưa đặt ngân sách USD thì 4 trường ngân sách trả `null` dù đã
  có ngân sách VND cho cùng phạm vi.

Khi triển khai thông báo #81, dùng `getBudgetSummary` theo `occurrenceId` và
đọc trực tiếp `alert` cùng số tiền, thực chi và ngưỡng từ kết quả.
[Bàn giao #81](../../backend/ai-docs/issues/79.md#bàn-giao-cho-81)

### Ví dụ ngưỡng: ngân sách 500.000 VND, ngưỡng 80%

| Thực chi | `actualSpendX100` | `percent` | `alert` | Màn hình hiển thị |
| --- | --- | --- | --- | --- |
| 300.000 VND | `'30000000'` | `60` | `false` | 60%, chưa cảnh báo |
| 399.999 VND | `'39999900'` | `79.9` | `false` | 79.9%, chưa cảnh báo |
| 400.000 VND | `'40000000'` | `80` | `true` | 80%, bắt đầu cảnh báo |
| 450.000 VND | `'45000000'` | `90` | `true` | 90%, có cảnh báo |

Ca 399.999 VND là ca biên quan trọng nhất: 399.999/500.000 = 79.9998%, nhỏ hơn
ngưỡng 80% nên **chưa cảnh báo**, và vì phần trăm hiển thị cắt bỏ phần lẻ nên màn
hình hiện **79.9%**, không hiện 80%. Chỉ khi đúng 400.000 VND (đủ 80%) thì cảnh
báo mới bật và màn hình hiện 80%. FE phải lấy trạng thái cảnh báo từ trường
`alert`, không suy ra từ `percent`.

## Cách hiển thị theo trạng thái

Khi nối màn hình đặt và sửa, FE dùng các trạng thái dưới đây.

- **Cần đăng nhập (`LOGIN_REQUIRED`):** hồ sơ hiện tại là khách (`serverUserId`
  là `null`). Màn hình ngân sách mời đăng nhập, không cho lưu hay xem ngân sách.
  Sau khi đăng nhập thành công, gọi lại hai hàm với hồ sơ tài khoản vừa mở.
- **Chưa có ngân sách:** `budgetAmountX100`, `alertThresholdPercent`, `percent`
  và `alert` đều là `null`. Màn hình hiện tổng thực chi (`actualSpendX100`, quy
  đổi `_x100` về số tiền hiển thị) và nút đặt ngân sách; không hiện phần trăm,
  không hiện cảnh báo. Trường hợp này khác với "chưa có chi": chưa có chi thì
  `actualSpendX100` là `'0'`, còn chưa đặt ngân sách thì 4 trường trên là `null`.
- **Đã chạm ngưỡng (`alert` là `true`):** hiện cảnh báo rõ ràng (ví dụ banner
  hoặc chữ cảnh báo) kèm phần trăm và tổng thực chi. Cảnh báo tắt khi thực chi
  giảm xuống dưới ngưỡng (sau khi sửa/bỏ khoản chi, đọc lại sẽ thấy `alert`
  là `false`).
- **Chưa chạm ngưỡng (`alert` là `false`):** hiện phần trăm và tổng thực chi
  bình thường, không hiện cảnh báo.

## Mã lỗi (`BudgetError.code`)

| Mã | Khi nào | FE làm gì |
| --- | --- | --- |
| `LOGIN_REQUIRED` | Phiên chưa xác thực hoặc đã đăng xuất | Mời đăng nhập (xem trên đây) |
| `INVALID_AMOUNT` | `amountX100` không phải số nguyên dương dạng chuỗi thập phân, hoặc vượt giới hạn schema | Báo lỗi nhập liệu, giữ nguyên ngân sách cũ |
| `INVALID_CURRENCY` | `currency` không phải mã 3 chữ cái in hoa | Báo lỗi nhập liệu |
| `INVALID_THRESHOLD` | `alertThresholdPercent` ngoài khoảng 1–100 | Báo lỗi nhập liệu |
| `OCCURRENCE_NOT_FOUND` | `occurrenceId` không tồn tại trong đúng hồ sơ đang mở | Báo dịp không còn tồn tại, yêu cầu chọn lại dịp |
| `PROFILE_MISMATCH` | `profile` truyền vào khác phiên đang hoạt động hoặc khác chủ sở hữu file | Bỏ thao tác cũ và tải lại dữ liệu cho hồ sơ hiện tại |

Mọi lỗi đều ném `BudgetError` (xem `mobile/src/types/budget.ts`). Lỗi ghi không làm
thay đổi ngân sách đã lưu trước đó.

## Cho #12 — đầu vào cần bàn giao

- #12 bàn giao `occurrenceId` của **lần diễn ra mà người dùng chọn** (không phải
  `event_id` của sự kiện gốc). `saveBudget` và `getBudgetSummary` với
  `scope: { type: 'EVENT', occurrenceId }` đều dùng đúng ID này.
- `occurrenceId` là chuỗi thập phân. Khi #12 trả ID qua fixture hoặc qua hàm của
  mình, FE và #16 đều nhận chuỗi, không chuyển qua `number`.
- **Ca kiểm tra hai lần diễn ra thuộc cùng một sự kiện:** tạo một sự kiện có hai
  lần diễn ra (ví dụ sinh nhật năm nay và năm sau, hoặc hai ngày khác nhau của
  cùng một sự kiện lặp). Đặt ngân sách riêng cho từng lần diễn ra và ghi khoản
  chi gắn từng lần diễn ra. Kiểm tra: từng dịp chỉ nhận phần chi của mình
  (không lẫn sang dịp kia), và tổng năm nhận đủ các khoản hợp lệ, mỗi khoản đúng
  một lần. Ca tự động dùng fixture SQLite (xem mục "Kết quả kiểm thử" dưới đây).

## Cho #14 — view được đọc và cách đối chiếu

- `getBudgetSummary` đọc các view trong SQLite của hồ sơ:
  - Phạm vi năm: `v_annual_spend`, đối chiếu theo `scope_year` (năm lấy từ
    `occurred_at` của khoản chi) **và** `currency`.
  - Phạm vi dịp: `v_occurrence_spend`, đối chiếu theo `occurrence_id` **và**
    `currency`.
- Cả hai view đều dựa trên `v_actual_expenses`, tức chỉ tính khoản chi hợp lệ
  theo quy tắc của #14: loại khoản đã xóa mềm, khoản có
  `is_counted_in_actual_spend = 0`, và khoản gắn với quà đã `RETURNED` /
  `CANCELLED` hoặc đã xóa mềm. Giá dự kiến trong bảng `gifts` không phải thực chi
  và không được tính vào tổng.
- Khi tổng của view vượt giới hạn `INTEGER` của SQLite, `getBudgetSummary` đọc các
  khoản đủ điều kiện từ `v_actual_expenses` trong cùng giao dịch và cộng bằng `BigInt`.
- **Ca kiểm tra tạo, sửa, bỏ khoản chi qua luồng thật rồi đọc lại tổng:** tạo
  khoản chi qua luồng của #14, gọi `getBudgetSummary` và ghi tổng; sửa số tiền
  khoản chi, gọi lại và ghi tổng mới; bỏ (xóa mềm) khoản chi, gọi lại và ghi
  tổng mới. Tổng phải khớp với view sau mỗi bước, không cần khởi động lại app.
  Ca tự động ghi khoản chi thử vào SQLite và đọc lại tổng qua `getBudgetSummary`.
- Khoản chi ngoài dịp (không có `occurrence_id`) không xuất hiện trong
  `v_occurrence_spend` nhưng vẫn được tính vào `v_annual_spend` của năm ghi
  khoản chi.

## Kết quả kiểm thử

Xem bản kiểm tra mới nhất trong [tiếp việc #16](../../backend/ai-docs/issues/16.md#sửa-luồng-ngân-sách-gđ1-ngày-03122026).

### Đã chạy với fixture — Đạt (npm run check 2026-11-27, 63/63 test đạt)

Kết quả thực tế dưới đây là kết quả chạy thật trên SQLite (`npm run check`
trong `mobile`: typecheck, lint, format:check và test đều đạt, 12 suite,
63 test). Ca kiểm thử nằm trong
`mobile/src/services/storage/budget.integration.test.ts`, fixture trong
`mobile/src/services/storage/__fixtures__/budget-16.ts`.

| Ca (theo phân công Agent 3) | Kết quả mong đợi | Kết quả thực tế |
| --- | --- | --- |
| Ngân sách 500.000 VND, ngưỡng 80%; chi 300.000 / 399.999 / 400.000 / 450.000 | 60% chưa cảnh báo / 79.9% chưa cảnh báo / 80% bắt đầu cảnh báo / 90% có cảnh báo | Đạt |
| Đổi ngưỡng riêng rồi sửa số tiền ngân sách | Dùng ngưỡng mới; sửa số tiền vẫn giữ ngưỡng đó | Đạt |
| Hai lần diễn ra cùng sự kiện + một khoản ngoài dịp | Từng dịp chỉ nhận phần chi của mình; tổng năm nhận đủ các khoản hợp lệ, mỗi khoản một lần | Đạt |
| Cùng kỳ có VND và USD | Không cộng lẫn tiền; có ngân sách VND vẫn xem được tổng USD ở trạng thái chưa đặt ngân sách USD | Đạt |
| Chưa có chi, chưa đặt ngân sách, sửa hoặc bỏ khoản đã tính | Phân biệt được tổng 0 với chưa có ngân sách; chi giảm xuống dưới ngưỡng thì cảnh báo tắt | Đạt |
| Hai hồ sơ có cùng ID dịp `9007199254740993` | Giữ đúng từng chữ số; A không đọc/ghi ngân sách của B | Đạt |
| Đóng và mở lại file lúc offline | Vẫn cho đúng kết quả của đúng hồ sơ | Đạt |
| `npm run check` trong `mobile` | Đạt | Đạt |

### Còn chờ tích hợp trên điện thoại

- Nối màn hình nhập và sửa với `saveBudget` cho ngân sách năm và từng lần diễn ra, rồi đọc lại bằng `getBudgetSummary`.
- Mở một lần diễn ra từ lịch, tạo/sửa/bỏ khoản chi từ Sổ quà rồi đọc lại tổng ở
  **Hôm nay** và **Chi tiết sự kiện**. Dùng ID của lần diễn ra người dùng đã chọn.
- Xác nhận trên điện thoại thật khi ngoại tuyến, khởi động lại app, đổi hồ sơ A/B,
  ở đúng ngưỡng 400.000 VND và khi Khách mở một trong hai phần ngân sách.

## Checklist nghiệm thu trên điện thoại

- [ ] Đặt ngân sách 500.000 VND, ngưỡng 80%. Chi 300.000 hiển thị 60%, chưa cảnh
  báo. Chi 399.999 hiển thị 79.9%, chưa cảnh báo. Đúng 400.000 bắt đầu cảnh báo.
  Chi 450.000 hiển thị 90% và cảnh báo.
- [ ] Hai lần diễn ra của cùng một sự kiện và một khoản chi không thuộc dịp:
  ngân sách từng lần diễn ra và ngân sách năm đúng các khoản đủ điều kiện, đúng
  đơn vị tiền tệ, không cộng hai lần.
- [ ] Chưa có chi, chưa lập ngân sách và bỏ khoản chi đã tính: phân biệt tổng 0
  với chưa có ngân sách; cảnh báo tắt khi chi giảm xuống dưới ngưỡng.
- [ ] Khi chưa có sự kiện sắp tới, Hôm nay vẫn hiện thông tin ngân sách năm.
- [ ] Ngoại tuyến hoặc khởi động lại vẫn đọc kết quả của đúng hồ sơ; đổi hồ sơ
  A/B không đọc/ghi lẫn ngân sách.
- [ ] Khách mở màn hình ngân sách được mời đăng nhập; sau khi đăng nhập thì dùng
  tiếp được trên cùng hồ sơ.
