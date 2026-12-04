# Bàn giao lưu trữ cục bộ cho các module

Các API trong trang này thuộc mobile GĐ1. Phiên bản hồ sơ hiện tại là SQLite v3. File v1 đi qua bước v2 đã phát hành trước khi nâng lên v3. [Bàn giao theo issue](../../backend/ai-docs/PROJECT.md#bàn-giao-nghiệm-thu-backend-gđ1)

Các module #11, #12, #14 và #15 dùng `@/services/storage/local-storage`; kiểu nằm ở `@/types/local-storage`. SQLite cấp ID số nguyên 64 bit riêng theo bảng và file. Tại biên TypeScript, đọc `CAST(local_id AS TEXT)` và bind ID bằng chuỗi thập phân. ID tài khoản từ API cũng đi qua dạng chuỗi.

- `openGuestProfile()` mở hồ sơ khách. `openAccountProfile(serverUserId)` mở hồ sơ của đúng tài khoản. `linkGuestProfile(serverUserId, sourceProfile?)` liên kết hoặc nhập hồ sơ khách sau khi xác thực. Lưu hồ sơ khách gốc và luôn truyền `sourceProfile` đó khi thử lại, kể cả sau khởi động lại, để không liên kết nhầm hồ sơ khách mới. Lịch sử liên kết bền vững giúp thử lại cùng nguồn và tài khoản an toàn, đồng thời từ chối liên kết nguồn đó với tài khoản khác; nếu lỗi, giữ dữ liệu để thử lại. Việc này là cục bộ, không gọi `/auth/sync`.
- `guardedCreate({ profile, kind, operationId, statements })` dành cho `recipient`, `event`, `idea`. Câu đầu phải thêm bản ghi vào bảng chính tương ứng (`recipients`, `events`, `gifts`); mọi câu lệnh phải là `INSERT INTO profile.<bảng>`; các câu cùng một thao tác chạy trong giao dịch với việc ghi lượt. Dùng cùng `operationId` ổn định khi thử lại. Kết quả là `created`, `already-created` hoặc `limit-reached`; lỗi SQL được ném ra và giao dịch rollback. Không dùng giao diện tạo này cho sửa hoặc xóa.
- `guardedCreateEvent({ profile, operationId, statements })` dùng cùng giao dịch với `guardedCreate` và trả thêm `localId` dạng chuỗi. Thử lại cùng mã thao tác nhận đúng ID của lần lưu đầu tiên.
- `getTrialUsage()` trả số lượt đã xác nhận theo loại cho toàn bản cài. Chỉ khách bị trừ lượt; Free không bị chặn bởi các hạn mức khách. Lượt không giảm khi xóa dữ liệu nghiệp vụ hoặc đăng xuất.

- `scheduleReminder({ profile, operationId, request, statements }, scheduler)` dành cho mốc nhắc. Câu đầu tạo `profile.reminder_rules` hoặc cập nhật mốc đã lưu cấu hình nhưng chưa có lịch, kèm `existingRuleId`. `request` là dữ liệu JSON đủ để adapter đặt lại lịch sau gián đoạn. Kết quả gồm `created`, `already-created`, `limit-reached`, `rejected`. Dùng lại chính operation ID và payload khi thử lại.
- `ReminderScheduler.ensureScheduled(operationId, request)` phải tìm lịch hiện có bằng operation ID ổn định trước khi tạo; trả `true` khi hệ điều hành đã nhận, `false` khi từ chối chắc chắn, và ném lỗi nếu kết quả chưa rõ. `cancelScheduled(operationId)` chỉ trả `true` khi biết chắc lịch đã vắng mặt. Nếu lưu SQLite lỗi sau khi nhận lịch, service thử hủy; kết quả chưa rõ giữ lượt ở trạng thái chờ.
- Gọi `reconcileReminders(scheduler)` sau khởi động để thử lại thao tác chờ với payload đã lưu. Lượt chờ giữ chỗ để tránh vượt hạn mức, nhưng `getTrialUsage()` chỉ đếm lượt đã xác nhận. Cần xử lý thao tác chờ trước khi liên kết hồ sơ khách. Adapter #15 dùng `expo-notifications`. Khi sửa ngày hoặc xóa sự kiện, lớp nhắc đối soát lịch của từng lần diễn ra và thử lại các lần hủy chưa xác nhận khi app hoạt động trở lại.

Mỗi module chịu trách nhiệm bảo đảm dữ liệu hợp lệ trước khi gọi, bao gồm sự kiện có người nhận. Không dùng `guardedCreate` cho mốc nhắc. Khi kết quả là `limit-reached`, màn hình tạo của loại đó mời đăng nhập; các thao tác xem/sửa và các loại còn lượt tiếp tục dùng được.

Khi hai file cùng có `recipients.local_id = 1`, mỗi hàng vẫn là một người riêng. Bộ nhập lưu ánh xạ theo hồ sơ nguồn, hồ sơ đích, bảng và khóa nguồn trong SQLite. Nó dùng ánh xạ để nối lại người nhận, dịp, lần diễn ra, quà và lịch nhắc. Mã lịch do hệ điều hành cấp được giữ nguyên. Khi việc nhập hoàn tất, thử lại với đúng `sourceProfile` trả về hồ sơ đích đã ghi nhận. Nếu không đối chiếu được dữ liệu hoặc khóa ngoại, giao dịch rollback và giữ nguồn để xử lý.

## Người nhận cho #12, #14 và #18

Lấy `profile` từ phiên hiện tại. `createRecipient(profile, values, operationId)` trả `created` hoặc `limit-reached`. `listRecipientSummaries(profile)` trả ID do SQLite cấp để truyền vào form dịp/quà. Trong DB thử, TV3 có thể tạo một người và nhận ID chính xác bằng:

```sql
INSERT INTO recipients(name, birth_day, birth_month, birth_year)
VALUES ('An', 20, 12, 2000) RETURNING CAST(local_id AS TEXT) AS id;
```

`getRecipientDetail(profile, id)` trả `age` theo ngày của thiết bị, `gender`, toàn bộ `likes`, `avoids` và `occupations`. Các danh sách không biểu thị ưu tiên. ID là chuỗi thập phân, `server_id` của bản ghi local là NULL. Quan hệ và giới tính có thể để trống. Với ngày sinh từng phần, tuổi là `null`.

Form dùng `updateRecipient(profile, id, values, confirmedBirth?)`. Gửi danh sách giá trị mong muốn trong cùng giao dịch với người nhận. Khi thay đổi một thành phần ngày sinh đã biết, sau khi người dùng đồng ý, truyền ngày sinh **trước khi sửa** dưới dạng `{day, month, year}`. Nếu giá trị đó đã đổi trong DB, tải lại trước khi xác nhận tiếp. Với hồ sơ cũ chỉ biết ngày/tháng, bổ sung năm giữ ID và các liên kết. Khi ghép hồ sơ phải sao chép cờ nguồn `legacy_birth` và ánh xạ `recipient_occupations.recipient_id` cùng các bảng nối. Thao tác tạo thông thường dùng giá trị mặc định của cờ này.

## Dữ liệu sự kiện mẫu cho #12, #14, #15 và #16

Dùng `event12Fixture` ở `mobile/src/services/storage/__fixtures__/event-12.ts`. ID người nhận, sự kiện, lần diễn ra và ngày lấy từ `04-kiem-tra-local.sql`; múi giờ là `Asia/Ho_Chi_Minh`. Mọi ID trong fixture là chuỗi thập phân. Khi dời ngày của một lần diễn ra, giữ ID đó để các khóa ngoại của quà và ngân sách tiếp tục trỏ đúng.
