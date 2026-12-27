# Bàn giao lưu trữ cục bộ cho các module

Các API trong trang này thuộc mobile GĐ1. SQLite v2 là mốc của nhánh `test/gd1-backend`. Migration sau v2 và các ca UI/thiết bị cần đội mobile tiếp tục nghiệm thu theo từng issue. [Bàn giao theo issue](../../backend/ai-docs/PROJECT.md#bàn-giao-nghiệm-thu-backend-gđ1)

Các module #11, #12, #14 và #15 dùng `@/services/storage/local-storage`; kiểu nằm ở `@/types/local-storage`. SQLite v2 cấp ID số nguyên 64 bit riêng theo bảng và file. Tại biên TypeScript, đọc `CAST(local_id AS TEXT)` và bind ID bằng chuỗi thập phân. ID tài khoản từ API cũng đi qua dạng chuỗi.

- `openGuestProfile()` mở hồ sơ Khách. Sau khi xác thực, truyền ID và email do máy chủ trả về vào `linkGuestProfile(serverUserId, sourceProfile, { email, isRegistration })`. Chỉ đặt `isRegistration: true` khi đăng ký email thành công. Khi thử lại sau lỗi hoặc khởi động lại, giữ nguyên cờ này và hồ sơ Khách gốc. Đăng ký mới chỉ nhận dữ liệu Khách hiện tại. Lịch sử liên kết ngăn nhập hai lần cùng một nguồn. Việc này diễn ra trên máy, không gọi `/auth/sync`.
- `openAccountProfile(serverUserId, email)` mở lại hồ sơ của phiên đã lưu. App giữ ID thập phân trong file SQLite và dùng thêm mã băm SHA-256 của email đã chuẩn hóa trong sổ đăng ký trên máy. Truyền nguyên `LocalProfile` cho các tác vụ đọc, ghi, nhắc lịch và xóa để giữ `ownerKey`. Khi OAuth trả email `null`, app chỉ có ID để phân biệt các tài khoản OAuth thiếu email.
- Hồ sơ của bản cũ chỉ có ID. Khi đăng nhập lại hoặc khôi phục phiên, app giữ file cũ nếu chưa có hồ sơ gắn email nào cho ID đó. Đăng ký mới bỏ qua file cũ. Nếu dữ liệu đã bị gộp trước khi cập nhật, app không tự tách hoặc xóa các bản ghi vì không có thông tin chủ sở hữu của từng bản ghi.
- `guardedCreate({ profile, kind, operationId, statements })` dành cho `recipient`, `event`, `idea`. Câu đầu phải thêm bản ghi vào bảng chính tương ứng (`recipients`, `events`, `gifts`); mọi câu lệnh phải là `INSERT INTO profile.<bảng>`; các câu cùng một thao tác chạy trong giao dịch với việc ghi lượt. Dùng cùng `operationId` ổn định khi thử lại. Kết quả là `created`, `already-created` hoặc `limit-reached`; lỗi SQL được ném ra và giao dịch rollback. Không dùng giao diện tạo này cho sửa hoặc xóa.
- `guardedCreateEvent({ profile, operationId, statements })` dùng cùng giao dịch với `guardedCreate` và trả thêm `localId` dạng chuỗi. Thử lại cùng mã thao tác nhận đúng ID của lần lưu đầu tiên.
- `getTrialUsage()` trả số lượt đã xác nhận theo loại cho toàn bản cài. Chỉ khách bị trừ lượt; Free không bị chặn bởi các hạn mức khách. Lượt không giảm khi xóa dữ liệu nghiệp vụ hoặc đăng xuất.

- `scheduleReminder({ profile, operationId, request, statements }, scheduler)` dành cho mốc nhắc. Câu đầu tạo `profile.reminder_rules` hoặc cập nhật mốc đã lưu cấu hình nhưng chưa có lịch, kèm `existingRuleId`. `request` là dữ liệu JSON đủ để adapter đặt lại lịch sau gián đoạn. Kết quả gồm `created`, `already-created`, `limit-reached`, `rejected`. Dùng lại chính operation ID và payload khi thử lại.
- `ReminderScheduler.ensureScheduled(operationId, request)` phải tìm lịch hiện có bằng operation ID ổn định trước khi tạo; trả `true` khi hệ điều hành đã nhận, `false` khi từ chối chắc chắn, và ném lỗi nếu kết quả chưa rõ. `cancelScheduled(operationId)` chỉ trả `true` khi biết chắc lịch đã vắng mặt. Nếu lưu SQLite lỗi sau khi nhận lịch, service thử hủy; kết quả chưa rõ giữ lượt ở trạng thái chờ.
- Gọi `reconcileReminders(scheduler)` sau khởi động để thử lại thao tác chờ với payload đã lưu. Lượt chờ giữ chỗ để tránh vượt hạn mức, nhưng `getTrialUsage()` chỉ đếm lượt đã xác nhận. Cần xử lý thao tác chờ trước khi liên kết hồ sơ khách. Adapter #15 dùng `expo-notifications`. Khi sửa ngày hoặc xóa sự kiện, lớp nhắc đối soát lịch của từng lần diễn ra và thử lại các lần hủy chưa xác nhận khi app hoạt động trở lại.

Mỗi module chịu trách nhiệm bảo đảm dữ liệu hợp lệ trước khi gọi, bao gồm sự kiện có người nhận. Không dùng `guardedCreate` cho mốc nhắc. Khi kết quả là `limit-reached`, màn hình tạo của loại đó mời đăng nhập; các thao tác xem/sửa và các loại còn lượt tiếp tục dùng được.

Khi hai file cùng có `recipients.local_id = 1`, mỗi hàng vẫn là một người riêng. Bộ nhập lưu ánh xạ theo hồ sơ nguồn, hồ sơ đích, bảng và khóa nguồn trong SQLite. Nó dùng ánh xạ để nối lại người nhận, dịp, lần diễn ra, quà và lịch nhắc. Mã lịch do hệ điều hành cấp được giữ nguyên. Khi việc nhập hoàn tất, thử lại với đúng `sourceProfile` trả về hồ sơ đích đã ghi nhận. Nếu không đối chiếu được dữ liệu hoặc khóa ngoại, giao dịch rollback và giữ nguồn để xử lý.

## Hồ sơ và lượt Khách khi khôi phục

- Bản cài có dữ liệu SQLite mới bắt đầu với 2 lượt người nhận, 3 lượt sự kiện, 3 lượt nhắc và 5 lượt ý tưởng. `getTrialUsage()` cộng lượt đã xác nhận trong `operations` và `deleted_profile_trial_usage` của `giftmate-installation.db`. SecureStore giữ phiên đăng nhập.
- Nếu sổ đăng ký còn mục hồ sơ nhưng file hồ sơ bị thiếu hoặc trống, lớp lưu trữ trả `MissingLocalProfileError`. Màn khởi động hướng dẫn khôi phục đầy đủ dữ liệu từ cùng một bản sao lưu. Lượt đã xác nhận và lượt đặt lịch đang chờ được giữ để đối soát sau khi khôi phục.
- Khi nghiệm thu, ghi rõ xóa hẳn ứng dụng, gỡ giữ dữ liệu iOS, dùng Expo Go hay khôi phục từ bản sao lưu. Xem phạm vi đã kiểm tra trong [issue #79](../../backend/ai-docs/issues/79.md).

## Dữ liệu sự kiện mẫu cho #12, #14, #15 và #16

Dùng `event12Fixture` ở `mobile/src/services/storage/__fixtures__/event-12.ts`. ID người nhận, sự kiện, lần diễn ra và ngày lấy từ `04-kiem-tra-local.sql`; múi giờ là `Asia/Ho_Chi_Minh`. Mọi ID trong fixture là chuỗi thập phân. Khi dời ngày của một lần diễn ra, giữ ID đó để các khóa ngoại của quà và ngân sách tiếp tục trỏ đúng.

## Người nhận với schema v4

V4 nối sau v3 lịch hoãn. Dùng createRecipient(profile,values,operationId) để tên, ngày sinh và lượt Khách cùng được kiểm. Màn hình quà mở /recipients/new để dùng chung form. getRecipientDetail(profile,id) trả age, gender, likes, avoids, occupations. Ngày thiếu trả tuổi null. Danh sách nghề nghiệp không biểu thị ưu tiên. updateRecipient(profile,id,values,confirmedBirth?) ghi cùng giao dịch. Khi đổi phần ngày đã biết, confirmedBirth là JSON của mảng [ngày,tháng,năm] trước khi sửa sau khi người dùng xác nhận. ID tại biên TypeScript là chuỗi thập phân.
