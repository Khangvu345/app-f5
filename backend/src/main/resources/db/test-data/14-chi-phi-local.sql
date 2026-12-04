-- SQLite v2/v3, chỉ chạy trên hồ sơ thử trống.
-- #16: số tiền là số nguyên x100. Năm 2026: 12500 USD, 25000000 VND.
-- Năm 2027: 3000000 VND. Dịp 9007199254740993: 12500 USD, 28000000 VND.
BEGIN;
INSERT INTO recipients(local_id,name,relationship,birth_day,birth_month,birth_year) VALUES
  (9007199254740993,'Mai','FRIEND',1,1,2000), (2,'An','FAMILY',2,2,2001);
INSERT INTO events(local_id,anchor_recipient_id,title,event_type,original_day,original_month)
  VALUES (1,9007199254740993,'Sinh nhật Mai','BIRTHDAY',1,1);
INSERT INTO event_recipients VALUES (1,9007199254740993,1);
INSERT INTO event_occurrences(local_id,event_id,anchor_recipient_id,local_date)
  VALUES (9007199254740993,1,9007199254740993,'2027-01-01');
INSERT INTO occurrence_recipients VALUES (9007199254740993,9007199254740993);
INSERT INTO gifts(local_id,recipient_id,occurrence_id,name,category,status,purchased_on,given_on,deleted_at)
  VALUES (1,9007199254740993,9007199254740993,'Hoa','Trang trí','GIVEN','2026-12-30','2027-01-01',NULL),
         (2,9007199254740993,9007199254740993,'Quà hoàn',NULL,'RETURNED',NULL,NULL,NULL),
         (3,9007199254740993,9007199254740993,'Quà hủy',NULL,'CANCELLED',NULL,NULL,NULL),
         (4,9007199254740993,9007199254740993,'Quà xóa',NULL,'IDEA',NULL,NULL,'2027-01-02');
INSERT INTO expenses(gift_id,occurrence_id,expense_type,amount_x100,currency,occurred_at,is_counted_in_actual_spend,deleted_at)
  VALUES (1,9007199254740993,'GIFT',25000000,'VND','2026-12-30',1,NULL),
         (1,9007199254740993,'SHIPPING',12500,'USD','2026-12-31',1,NULL),
         (1,9007199254740993,'WRAPPING',3000000,'VND','2027-01-01',1,NULL),
         (1,9007199254740993,'OTHER',999,'USD','2027-01-01',0,NULL),
         (1,9007199254740993,'OTHER',999,'USD','2027-01-01',1,'2027-01-02'),
         (2,9007199254740993,'GIFT',999,'USD','2027-01-01',1,NULL),
         (3,9007199254740993,'GIFT',999,'USD','2027-01-01',1,NULL),
         (4,9007199254740993,'GIFT',999,'USD','2027-01-01',1,NULL);
COMMIT;
