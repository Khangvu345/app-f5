# GiftMate — Bối cảnh sản phẩm

GiftMate là ứng dụng di động giúp người đi làm, các cặp đôi và gia đình chuẩn bị quà cho từng người và từng dịp. Người dùng dễ quên ngày quan trọng, để thất lạc ý tưởng hoặc mua sát ngày. Qua nhiều năm, họ cũng khó nhớ đã tặng ai món gì và đã chi bao nhiêu.

## Trải nghiệm cốt lõi

Người dùng tạo hồ sơ người nhận, thêm dịp đặc biệt, chọn mốc nhắc và lưu ý tưởng quà. Khi mua hoặc tặng, họ có thể ghi lại món quà và giá thực tế. Lịch sử theo người nhận giúp nhận ra món từng tặng và cung cấp dữ liệu tổng hợp chi tiêu.

## Quyền sử dụng và phạm vi đã chốt ngày 23/11/2026

Khách dùng thử được cả khi ngoại tuyến. Bốn bộ đếm hạn mức cộng dồn độc lập được lưu cục bộ theo bản cài và dùng chung giữa các hồ sơ.

| Thao tác | Lượt dùng thử | Khi tính lượt |
| --- | ---: | --- |
| Tạo người nhận | 2 | Lưu thành công hồ sơ mới. |
| Tạo sự kiện | 3 | Lưu thành công sự kiện có người nhận. Các lần lặp dùng chung lượt của sự kiện gốc. |
| Đặt mốc nhắc | 3 | Thiết bị hẹn thành công lần đầu cho mốc đó. |
| Lưu ý tưởng thủ công | 5 | Lưu thành công ý tưởng mới. |

Xem, sửa, xóa, hẹn lại mốc đã tính, mở lại app và đăng xuất đều giữ nguyên số lượt đã dùng. Thao tác hủy, lỗi lưu hoặc không được cấp quyền thông báo giữ nguyên lượt. Khi hết lượt một loại, app mời đăng nhập ở lần tạo tiếp theo của loại đó. Khách vẫn xem được dữ liệu cũ và dùng các tính năng còn lượt.

Theo thiết kế GĐ2 ngày 14/12/2026, **ADMIN chỉ có UC-16**, dù gói là FREE hay PREMIUM. Đăng nhập, làm mới phiên và đăng xuất chỉ phục vụ trang quản trị. ADMIN không có UC-01 đến UC-15, không vào luồng giới thiệu, đăng ký, dùng thử hoặc menu cá nhân, không gộp hồ sơ SQLite, xuất JSON, xóa tài khoản, quản lý quà hay xin gợi ý AI. Cần kiểm thử API nghiệp vụ người dùng trả `403` khi ADMIN gọi trực tiếp.

Với `role=USER`, cả Free và Premium mở đầy đủ UC-04–13. Trên cùng điện thoại, dữ liệu khách và lịch nhắc được giữ trong hồ sơ của tài khoản vừa đăng nhập. Nếu tài khoản đã có hồ sơ trên máy, app gộp dữ liệu khách một lần. Hai file SQLite v2 có thể cùng cấp một ID cho hai người khác nhau. Khi gộp, app ánh xạ ID theo bảng để giữ đúng người nhận của từng dịp, món quà và lịch nhắc. Mỗi tài khoản chỉ mở hồ sơ của mình. Khi phiên còn hạn, các tính năng cơ bản vẫn dùng được ngoại tuyến. Premium chỉ khác Free ở quyền và hạn mức AI.

## Lưu trữ dữ liệu trên thiết bị

Trong GĐ1, ứng dụng dùng SQLite theo từng hồ sơ để lưu người nhận, sở thích, quà, khoản chi, sự kiện và lần diễn ra, quy tắc và trạng thái lịch nhắc, cùng ngân sách năm và theo từng lần diễn ra. Hệ điều hành đặt và hủy thông báo, còn SQLite lưu mã lịch để đối soát. Trong luồng ứng dụng, cloud (API Spring Boot dùng PostgreSQL) phục vụ tài khoản, xác thực, phiên và quyền gói. Để bảo vệ quyền riêng tư, dữ liệu quà tặng vẫn ở trên máy khi đăng nhập.

Thiết kế SQL giai đoạn 1 và quy ước bàn giao ID 64 bit giữa các module nằm trong [ánh xạ ERD sang SQLite](../src/main/resources/db/setup/README-local.md).

Việc tích hợp CRUD cloud vào ứng dụng, sao lưu dữ liệu quà tặng và đồng bộ giữa các thiết bị được để lại cho giai đoạn sau. `POST /auth/sync` là hợp đồng dự kiến cho cloud, ngoài luồng đăng nhập GĐ1. Khi nhận issue CRUD, agent đối chiếu thực thể với ERD và xác định phần lưu trữ thuộc mobile trước khi đề xuất API hoặc bảng phía server.

### Các thao tác local trong mã nguồn tại `2ecfae4`

| Dữ liệu | Luồng đã có |
| --- | --- |
| Người nhận | Thêm, xem, sửa, xóa mềm, tìm tên và lọc quan hệ. Bản SQLite v2 vẫn yêu cầu quan hệ và chấp nhận ngày sinh thiếu năm. [API người nhận](../../mobile/src/features/recipients/api/recipients.api.ts) |
| Sở thích | Thêm và bỏ các thẻ sở thích hoặc điều cần tránh khi lưu form người nhận. Đổi một giá trị bằng cách bỏ thẻ cũ và thêm thẻ mới. [Form người nhận](../../mobile/src/features/recipients/components/RecipientFormScreen.tsx) |
| Quà | Thêm, xem, sửa, xóa mềm ý tưởng, ghi mua/tặng và xem lịch sử. Sổ quà có dò trùng theo người nhận. [Sổ quà](../../mobile/src/services/storage/gifts.ts) |
| Khoản chi | Trong Sổ quà, xem, thêm, sửa và xóa mềm khoản chi gắn với món quà. Khoản đủ điều kiện góp vào tổng thực chi. [Chi tiết quà](../../mobile/src/components/gifts/GiftDetail.tsx) |
| Sự kiện | Thêm, xem và sửa sự kiện. Có thể xóa cả sự kiện hoặc một lần diễn ra. Lịch tháng và danh sách sắp tới đọc các lần diễn ra trên máy. [API sự kiện](../../mobile/src/features/events/api/events.api.ts) |
| Nhắc nhở | Xem, đặt, đổi giờ, tắt mốc và hoãn lần nhắc kế tiếp. App gọi hệ điều hành để đặt và hủy lịch. [API nhắc nhở](../../mobile/src/features/notifications/api/reminders.api.ts) |
| Ngân sách | `saveBudget` và `getBudgetSummary` lưu và đọc ngân sách theo năm hoặc lần diễn ra. Hôm nay và Chi tiết sự kiện có phần xem VND. Form sự kiện có trường ngân sách mặc định. Giao diện #16 còn thiếu thao tác đặt/sửa ngân sách năm và từng lần diễn ra. [Hợp đồng ngân sách](../../docs/api/ngan-sach.md) |

## Phạm vi để giao việc

Giai đoạn 1 triển khai song song xác thực và các tính năng cơ bản UC-01–13. Nhóm ghép thử sớm luồng khách tạo người nhận, sự kiện và mốc nhắc rồi đăng nhập Free trên cùng máy. Giai đoạn 2 ghép toàn bộ ứng dụng, triển khai AI và Admin (UC-14–16), nghiệm thu trên thiết bị thật. Phân công và mốc bàn giao nằm ở [issue #9](https://github.com/Khangvu345/app-f5/issues/9). Mỗi issue xác định phần cần triển khai và tiêu chí nghiệm thu. Danh sách dưới đây mô tả phạm vi nghiệp vụ của sản phẩm. Đối chiếu code, test và README module để biết phần đã chạy được trên nhánh hiện tại.

| Use case | Nội dung                                                                            |
| -------- | ----------------------------------------------------------------------------------- |
| UC-01    | Dùng thử trên thiết bị, đăng ký hoặc đăng nhập bằng email hay Google trên bản native. Apple tạm dừng, cả hai màn xác thực đều ẩn nút Apple. Dữ liệu quà tặng tiếp tục lưu trên máy. |
| UC-02    | Chỉnh sửa hồ sơ tài khoản hoặc đăng xuất.                                           |
| UC-03    | Xuất JSON của hồ sơ hiện tại. Giai đoạn 1 chỉ nghiệm thu xóa tài khoản email bằng mật khẩu hiện tại.                           |
| UC-04    | Tạo và quản lý hồ sơ người nhận quà.                                                |
| UC-05    | Tìm người nhận theo tên và lọc theo mối quan hệ.                                    |
| UC-06    | Tạo sự kiện gắn với người nhận và thiết lập lặp lại khi cần.                        |
| UC-07    | Xem lịch tháng hoặc các sự kiện sắp tới.                                            |
| UC-08    | Chọn mốc nhắc và bật hoặc tắt thông báo cho sự kiện.                                |
| UC-09    | Lập ngân sách quà tặng và đặt hạn mức.                                              |
| UC-10    | Tổng hợp chi tiêu và cảnh báo khi chạm hoặc vượt ngưỡng.                                      |
| UC-11    | Lưu ý tưởng quà thủ công, đường dẫn và giá dự kiến.                                 |
| UC-12    | Ghi nhận mua hoặc tặng quà, giá thực tế và lịch sử.                                 |
| UC-13    | Đối chiếu lịch sử để cảnh báo món quà trùng.                                        |
| UC-14    | Điền biểu mẫu về người nhận, dịp, sở thích và ngân sách rồi bấm **Gợi ý sản phẩm** để nhận danh sách món quà.                                  |
| UC-15    | Phản hồi gợi ý hoặc lưu món phù hợp vào danh sách ý tưởng.                          |
| UC-16    | Chỉ ADMIN xem thống kê, nhật ký AI và quản lý danh mục, hạn mức, gói tài khoản.                                        |

Mỗi lần gửi biểu mẫu AI là một yêu cầu độc lập. Người dùng chọn từng sản phẩm để lưu vào SQLite hoặc gửi phản hồi. Chatbot nằm ngoài phạm vi UC-14–15. Free có 2 lượt AI mỗi ngày, tối đa 3 sản phẩm mỗi lượt. Premium mặc định có 10 lượt/ngày, tối đa 5 sản phẩm/lượt. [#17](https://github.com/Khangvu345/app-f5/issues/17) bao gồm biểu mẫu, RAG và gợi ý AI. [#18](https://github.com/Khangvu345/app-f5/issues/18) bao gồm lịch sử, lưu quà và phản hồi. [#19](issues/19.md) bao gồm xác thực, cấu hình và tính lượt AI cùng quản trị UC-16. Xem [quyền từng use case và hợp đồng v2](../../docs/api/gd2.md) để ghép và nghiệm thu theo [#20](https://github.com/Khangvu345/app-f5/issues/20).

GĐ2 dùng danh mục sản phẩm có phiên bản.

GĐ2 đã tích hợp Gemini trên backend. Backend cấu hình model và phiên bản, giữ kín khóa API và ghi tên model thực tế vào nhật ký khi gọi. FE không nhận khóa và không gửi khóa hay tên model. Phản hồi mô phỏng không xác nhận đã gọi Gemini.

Luồng RAG lọc sản phẩm theo ngân sách và nơi mua hợp lệ trước khi xếp hạng. Chưa bắt buộc tích hợp API của sàn thương mại điện tử. Cách xác nhận xóa tài khoản chỉ đăng nhập Google/Apple vẫn chờ quyết định.

## Quy tắc liên quan nhiều phần

- Khách có thể quản lý người nhận, sự kiện, nhắc nhở và ý tưởng thủ công trên thiết bị. Luồng đăng nhập cần tính đến dữ liệu khách đã có trước đó.
- Theo #11, hồ sơ người nhận mới cần tên và ngày sinh hợp lệ đủ ngày, tháng, năm. Quan hệ, giới tính, sở thích và nghề nghiệp là tùy chọn. Hồ sơ cũ được giữ phần ngày sinh đã biết và có thể bổ sung phần còn thiếu. Chỉ tính tuổi khi có đủ ngày sinh. [Yêu cầu #11](issues/11.md#công-việc)
- Ý tưởng quà có giá dự kiến. Việc ghi nhận mua hoặc tặng dùng giá thực tế cho lịch sử và tổng chi. Khi sửa luồng này, đối chiếu UC-09–13.
- Mức giá Premium, giới hạn thuê bao và liên kết cửa hàng trong bản ý tưởng là phương án tham khảo. Khi issue phụ thuộc một giá trị cụ thể, dùng giá trị nhóm đã chốt trong issue hoặc contract.

## Bàn giao nghiệm thu backend GĐ1

Nhánh `test/gd1-backend` bắt đầu từ `2ecfae431077bfa35402753fe7f66ec940269af9` của `nghiem-thu-gd1`. Cloud trong GĐ1 là API Spring Boot dùng PostgreSQL. Đội mobile tiếp nhận các luồng giao diện, SQLite và thông báo hệ điều hành. Commit `c6bcbfc` của PR #38 là tài liệu tham khảo cho đội mobile. [Hợp đồng HTTP và ranh giới GĐ1](../../docs/api/README.md#phạm-vi-http-và-sqlite-trong-gđ1) · [PR #38](https://github.com/Khangvu345/app-f5/pull/38)

- #10/#13 đã thực nghiệm xác thực và vòng đời tài khoản email qua HTTP/PostgreSQL. PostgreSQL lưu tài khoản, `planType` và refresh token dạng băm. Bốn hạn mức Khách được tính ngoại tuyến theo bản cài. Trong lần thử đăng ký trên PostgreSQL mới, API trả `201`, `GET /users/me/settings` trả `FREE` và bảng `public.plan_limits` vẫn có 0 dòng. Việc cấu hình hạn mức và tính lượt AI theo tài khoản thuộc GĐ2. [Issue #19](issues/19.md)
- #11/#14 đã có CRUD cloud cho người nhận, sở thích, quà và khoản chi. Đã chạy các ca HTTP riêng. Phần cloud chưa được thực nghiệm trong luồng ứng dụng GĐ1, vốn dùng SQLite. #12/#15/#16 có schema PostgreSQL và hợp đồng OpenAPI tham chiếu, chưa có HTTP controller. [Trạng thái theo nhóm API](../../docs/api/README.md#phạm-vi-http-và-sqlite-trong-gđ1)

- Backend với JDK 25 và PostgreSQL 18 đạt 37/37 test. Cả 4 ca `PostgresBackendTest` đều chạy, gồm ba lịch sử Flyway và một ca HTTP. Các tác vụ `openApiValidate`, `openApiGenerate` và `generateMobileApi` thành công.
- `PostgresBackendTest.servesAccountLifecycleOverHttpWithExactIdsAndIsolatedDeletion` kiểm trên HTTP thật với hai tài khoản trong database thử riêng. Ca này xác nhận ID lớn là chuỗi, các trường xuất tài khoản, refresh xoay token, logout thu hồi phiên refresh, giữ phiên khi xóa sai mật khẩu, biên nhận xác nhận xóa và tài khoản B còn hoạt động. [Mã test](../src/test/java/com/example/backend/PostgresBackendTest.java)
- Từ thư mục `backend`, đặt `GIFTMATE_TEST_POSTGRES_PORT` và `GIFTMATE_TEST_POSTGRES_PASSWORD`, rồi chạy `./gradlew test --tests '*PostgresBackendTest' --rerun-tasks` để chạy lại nhóm PostgreSQL. [Thiết lập kiểm thử](../README.md)

| Issue | Phần chuyển đội mobile |
| --- | --- |
| [#10](issues/10.md#bàn-giao-nghiệm-thu-backend-gđ1) | Phiên ngoại tuyến, nhập hồ sơ Khách → Free, tách A/B và hạn mức bản cài |
| [#11](issues/11.md#bàn-giao-nghiệm-thu-backend-gđ1) | Migration SQLite, ngày sinh và tuổi, sở thích và nghề nghiệp |
| [#12](issues/12.md#bàn-giao-nghiệm-thu-backend-gđ1) | Lịch lặp khi xem năm xa, giữ ID khi sửa ngày |
| [#13](issues/13.md#bàn-giao-nghiệm-thu-backend-gđ1) | Tích hợp SecureStore, refresh/logout, xuất JSON và dọn hồ sơ/lịch sau xóa |
| [#14](issues/14.md#bàn-giao-nghiệm-thu-backend-gđ1) | Chặn chuyển trạng thái sai và cảnh báo trùng trên các lối ghi quà |
| [#15](issues/15.md#bàn-giao-nghiệm-thu-backend-gđ1) | Phục hồi ca gián đoạn khi hoãn, quyền và thông báo thật trên thiết bị |
| [#16](issues/16.md#bàn-giao-nghiệm-thu-backend-gđ1) | Cảnh báo ở ngưỡng, tổng năm khi lịch trống và cổng đăng nhập Khách |

## Khi nhận issue

Dev cung cấp nguyên văn nhiệm vụ và các chi tiết nghiệp vụ cần cho issue. AI lưu chúng vào `issues/<id>.md` theo [mẫu issue](_templates/ISSUE.md). Dùng bảng trên để xác định use case liên quan. Nếu thiếu một điều kiện có thể làm thay đổi hành vi, hỏi dev về đúng điều kiện đó và ghi câu trả lời vào phần bổ sung của issue.

Hiện trạng backend nằm ở [folder module](/backend/ai-docs/modules/). Lệnh chạy và kiểm thử nằm trong [README backend](../README.md).
