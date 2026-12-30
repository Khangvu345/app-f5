-- Chỉ dùng cho DB demo/kiểm thử. Giá và tên là dữ liệu mẫu, không xác nhận tồn kho.
-- Một khối nguyên tử, chỉ khởi tạo khi chưa có sản phẩm. Không ghi đè chỉnh sửa của Admin.
DO $seed$
DECLARE
    item record;
    new_id bigint;
    revision bigint;
BEGIN
    PERFORM 1 FROM public.product_catalog_state FOR UPDATE;
    IF EXISTS (SELECT 1 FROM public.catalog_products) THEN
        RETURN;
    END IF;
    FOR item IN SELECT * FROM (VALUES
        ('Đèn kẹp sách', 300000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['đọc sách','đọc']),
        ('Giá đỡ sách gấp gọn', 500000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['đọc sách','đọc']),
        ('Bộ đôi tiểu thuyết', 410000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['đọc sách','đọc']),
        ('Hộp sách trinh thám', 465000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['đọc sách','đọc']),
        ('Bộ sách du ký', 350000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['đọc sách','đọc']),
        ('Bộ xẻng làm vườn', 200000, 'Ban Công Xanh, 20 khu biệt thự Ngân Long, đường Nguyễn Hữu Thọ, Nhà Bè, TP.HCM', ARRAY['chăm cây','làm vườn']),
        ('Bình tưới vòi dài', 275000, 'Ban Công Xanh, 20 khu biệt thự Ngân Long, đường Nguyễn Hữu Thọ, Nhà Bè, TP.HCM', ARRAY['chăm cây','làm vườn']),
        ('Kéo cắt cành', 390000, 'Ban Công Xanh, 20 khu biệt thự Ngân Long, đường Nguyễn Hữu Thọ, Nhà Bè, TP.HCM', ARRAY['chăm cây','làm vườn']),
        ('Hộp phụ kiện câu cá', 415000, 'Decathlon, B1-R4 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['câu cá']),
        ('Cần câu du lịch', 790000, 'Decathlon, B1-R4 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['câu cá']),
        ('Túi đựng cần câu', 560000, 'Decathlon, B1-R4 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['câu cá']),
        ('Cốc sứ cà phê', 150000, 'MUJI, B1 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['cà phê']),
        ('Bình pha cà phê', 300000, 'MUJI, B1 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['cà phê']),
        ('Cốc giữ nhiệt', 285000, 'MUJI, B1 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['cà phê']),
        ('Sổ phác thảo', 100000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['vẽ','hội họa']),
        ('Bộ màu nước', 215000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['vẽ','hội họa']),
        ('Bộ chì màu', 245000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['vẽ','hội họa']),
        ('Chân máy ảnh mini', 550000, 'zShop, 264 Thái Hà, Hà Nội', ARRAY['nhiếp ảnh','chụp ảnh']),
        ('Túi đeo máy ảnh', 890000, 'zShop, 264 Thái Hà, Hà Nội', ARRAY['nhiếp ảnh','chụp ảnh']),
        ('Bộ lọc ống kính', 795000, 'zShop, 264 Thái Hà, Hà Nội', ARRAY['nhiếp ảnh','chụp ảnh']),
        ('Bút máy', 330000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['viết tay','giáo viên']),
        ('Sổ tay bìa cứng', 250000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['viết tay','giáo viên']),
        ('Hộp bút gỗ', 280000, 'FAHASA, 40 Nguyễn Huệ, TP.HCM', ARRAY['viết tay','giáo viên']),
        ('Thớt gỗ', 315000, 'MUJI, B1 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['nấu ăn','nhà bếp']),
        ('Nồi inox', 680000, 'MUJI, B1 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['nấu ăn','nhà bếp']),
        ('Bộ dao bếp', 495000, 'MUJI, B1 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['nấu ăn','nhà bếp']),
        ('Đai đựng nước chạy bộ', 345000, 'Decathlon, B1-R4 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['chạy bộ','thể thao']),
        ('Áo chạy bộ', 550000, 'Decathlon, B1-R4 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['chạy bộ','thể thao']),
        ('Mũ chạy bộ', 330000, 'Decathlon, B1-R4 Royal City, 72A Nguyễn Trãi, Hà Nội', ARRAY['chạy bộ','thể thao']),
        ('Kèn harmonica', 350000, 'Việt Thương Music, 187 Trường Chinh, Hà Nội', ARRAY['âm nhạc']),
        ('Giá để bản nhạc', 410000, 'Việt Thương Music, 187 Trường Chinh, Hà Nội', ARRAY['âm nhạc']),
        ('Máy đếm nhịp', 465000, 'Việt Thương Music, 187 Trường Chinh, Hà Nội', ARRAY['âm nhạc'])
    ) AS demo(title, price_vnd, store_address, tags)
    LOOP
        UPDATE public.product_catalog_state SET version = version + 1 RETURNING version INTO revision;
        INSERT INTO public.catalog_products (current_version) VALUES (1) RETURNING id INTO new_id;
        INSERT INTO public.catalog_product_versions
            (product_id, version, catalog_version, active, title, price_vnd, store_address, tags, category)
        VALUES (new_id, 1, revision, true, item.title, item.price_vnd, item.store_address, item.tags, item.tags[1]);
    END LOOP;
END $seed$;
