"""Rebuild giftProfile from catalog facts without changing merchant data or ordering."""
import json
import re
from pathlib import Path

CATALOG = Path(__file__).resolve().parents[1] / 'src/main/resources/db/setup/gift-catalog-1000.json'


def terms(text):
    return list(dict.fromkeys(x.strip() for x in text.split(',') if x.strip()))


# Suggested contexts, never eligibility criteria. No age is a safety rating.
# occupations / occasions / relationships / personality / style / considerations
CONTEXT = {
    'sport': ('vận động viên,huấn luyện viên,sinh viên', 'sinh nhật,giải đấu', 'bạn bè,người yêu,anh chị em',
              'năng động,kiên trì', 'thể thao', 'không tập môn này'),
    'photo': ('nhiếp ảnh gia,nhà sáng tạo nội dung', 'sinh nhật,tốt nghiệp', 'bạn bè,đồng nghiệp',
              'sáng tạo,tỉ mỉ', 'kỹ thuật', 'chưa rõ thiết bị đang sử dụng'),
    'sound': ('nhạc sĩ,người biểu diễn,giáo viên âm nhạc', 'sinh nhật,buổi biểu diễn', 'bạn bè,thầy cô',
              'yêu âm nhạc,kiên trì', 'nghệ thuật', 'chưa biết nhạc cụ đang chơi'),
    'audio': ('biên tập viên âm thanh,nhạc sĩ', 'sinh nhật,kỷ niệm', 'bạn bè,người yêu',
              'yêu âm nhạc', 'công nghệ', 'không thích dùng tai nghe'),
    'art': ('họa sĩ,nhà thiết kế,sinh viên mỹ thuật', 'sinh nhật,tốt nghiệp,nhập học', 'bạn bè,thầy cô',
            'sáng tạo,tỉ mỉ', 'mỹ thuật', 'chưa rõ chất liệu vẽ yêu thích'),
    'design': ('nhà thiết kế,họa sĩ', 'sinh nhật,tốt nghiệp', 'bạn bè,đồng nghiệp,thầy cô',
               'sáng tạo,tò mò', 'nghệ thuật', 'chưa biết ngôn ngữ đọc phù hợp'),
    'read': ('sinh viên,giáo viên,biên tập viên', 'sinh nhật,ngày sách', 'bạn bè,người yêu,thầy cô',
             'ham đọc,tò mò', 'văn hóa đọc', 'đã có cùng ấn bản'),
    'child': ('học sinh', 'quốc tế thiếu nhi,sinh nhật,trung thu', 'con,em,cháu',
              'tò mò,ham học', 'vui nhộn', 'chưa kiểm tra độ tuổi khuyến nghị trên nhãn'),
    'hobby': ('', 'sinh nhật,giáng sinh', 'bạn bè,anh chị em',
              'kiên nhẫn,sáng tạo', 'sưu tầm', 'đã có cùng mẫu hoặc chưa rõ độ tuổi trên nhãn'),
    'school': ('học sinh,sinh viên', 'khai giảng,nhập học', 'con,em,bạn bè',
               'ngăn nắp', 'học đường', 'chưa rõ kích thước cần dùng'),
    'office': ('nhân viên văn phòng,giáo viên,sinh viên', 'tốt nghiệp,ngày nhà giáo,thăng chức',
               'đồng nghiệp,thầy cô,bạn bè', 'chỉn chu', 'công sở', 'không có nhu cầu viết tay'),
    'kitchen': ('đầu bếp,người làm nội trợ', 'tân gia,đám cưới,tết', 'gia đình,bạn bè',
                'thực tế,chu đáo', 'gia dụng', 'đã có thiết bị tương tự hoặc thiếu chỗ đặt'),
    'coffee': ('nhân viên văn phòng,nhân viên pha chế', 'sinh nhật,tết', 'đồng nghiệp,bạn bè',
               'thích trải nghiệm', 'thưởng thức tại nhà', 'kiêng cà phê hoặc caffeine'),
    'garden': ('người làm vườn', 'tân gia,tết', 'gia đình,bạn bè',
               'kiên nhẫn,yêu thiên nhiên', 'sân vườn', 'không có không gian trồng cây'),
    'fish': ('', 'sinh nhật,chuyến đi', 'gia đình,bạn bè',
             'kiên nhẫn,yêu thiên nhiên', 'ngoài trời', 'chưa rõ kiểu câu và bộ đồ câu hiện có'),
    'bag': ('sinh viên,nhân viên văn phòng', 'nhập học,tốt nghiệp,sinh nhật', 'bạn bè,anh chị em',
            'ngăn nắp,hay di chuyển', 'tiện dụng', 'chưa kiểm tra kích thước đồ cần mang'),
    'decor': ('nhà thiết kế nội thất', 'tân gia,kỷ niệm,chuyến đi', 'bạn bè,đồng nghiệp,gia đình',
              'yêu nghệ thuật', 'trang trí,lưu niệm', 'không thích đồ trưng bày'),
}


def classify(row):
    t = row['title'].casefold()
    match = lambda pattern: re.search(pattern, t)
    category = row['category']
    if category == 'Thể thao':
        sport = next((v for k, v in [
            ('bóng đá|football|liverpool', 'bóng đá'), ('running|chạy bộ', 'chạy bộ'),
            ('tennis', 'tennis'), ('golf', 'golf'), ('cầu lông', 'cầu lông'),
            ('bơi', 'bơi lội'), ('training|tập gym|tập luyện', 'tập gym')
        ] if match(k)), 'thể thao')
        kind, use = next(((a, b) for k, a, b in [
            ('dây nhảy', 'Dây nhảy', 'tập nhảy dây'),
            ('cước cầu lông|dây polylon|dây lynx', 'Dây vợt', 'thay dây vợt'),
            ('băng cổ tay|băng đô|băng chặn', 'Băng thể thao', 'đeo khi vận động'),
            ('găng', 'Găng tay thể thao', 'đeo khi tập luyện'),
            ('kính', 'Kính bơi', 'đeo khi bơi'), ('mũ|nón', 'Mũ thể thao', 'đội khi vận động'),
            ('tất|vớ ', 'Tất thể thao', 'đi cùng giày thể thao'),
            ('balo|túi', 'Túi thể thao', 'mang đồ đi tập'), ('vợt', 'Vợt', 'tập đánh cầu'),
            ('dây tennis', 'Dây vợt', 'thay dây vợt tennis'),
            ('^bóng đá', 'Quả bóng', 'tập sút và chuyền bóng'),
            ('quần', 'Quần thể thao', 'mặc khi vận động'), ('^áo |^ao ', 'Áo thể thao', 'mặc khi tập luyện'),
            ('đồ bơi', 'Đồ bơi', 'mặc khi bơi')
        ] if match(k)), ('Phụ kiện thể thao', 'dùng trong buổi tập'))
        use += ' ' + sport if sport not in ('thể thao', 'bơi lội') and sport not in use else ''
        return 'sport', kind, sport + ',thể thao,vận động' + (',Liverpool' if 'liverpool' in t else ''), use
    if category == 'Phụ kiện máy ảnh':
        kind, use = next(((a, b) for k, a, b in [
            ('túi|balo', 'Túi máy ảnh', 'mang thiết bị khi đi chụp'),
            ('dây đeo', 'Dây đeo', 'đeo máy ảnh khi di chuyển'),
            ('chân máy|tripod', 'Chân máy', 'đặt máy cố định khi chụp hoặc quay'),
            ('kính lọc', 'Kính lọc', 'dùng với ống kính khi chụp'),
            ('flash|đèn|softbox|chóa|tản sáng', 'Phụ kiện ánh sáng', 'bố trí ánh sáng khi chụp'),
            ('hộp đựng', 'Hộp phụ kiện', 'sắp xếp phụ kiện máy ảnh'),
            ('cáp|kết nối', 'Phụ kiện kết nối', 'kết nối thiết bị ghi hình'),
            ('pin|sạc|charging', 'Phụ kiện nguồn', 'chuẩn bị nguồn điện cho buổi chụp'),
            ('quạt tản nhiệt', 'Quạt tản nhiệt', 'hỗ trợ tản nhiệt khi quay')
        ] if match(k)), ('Phụ kiện ghi hình', 'bổ sung cho bộ thiết bị chụp ảnh'))
        return 'photo', kind, 'nhiếp ảnh,chụp ảnh,quay video', use
    if category == 'Nhạc cụ':
        if match('tai nghe'):
            return 'audio', 'Tai nghe kiểm âm', 'nghe nhạc,kiểm âm,âm thanh', 'nghe nhạc hoặc kiểm tra bản thu'
        if match('micro'):
            return 'sound', 'Giá đỡ micro', 'ca hát,thu âm', 'đặt micro khi thu âm'
        if match('piano|sustain'):
            return 'sound', 'Sách học piano' if 'book' in t else 'Bàn đạp đàn', 'piano,chơi đàn', 'luyện chơi đàn phím'
        if match('violin'):
            return 'sound', 'Đàn hoặc phụ kiện violin', 'violin,vĩ cầm', 'luyện tập vĩ cầm'
        if match('elixir|dây đàn'):
            return 'sound', 'Dây đàn', 'guitar,chơi đàn', 'thay dây cho đàn tương thích'
        if match('guitar|ukulele|capo'):
            return 'sound', 'Dụng cụ học và chơi đàn', 'ukulele' if 'ukulele' in t else 'guitar', 'luyện chơi đàn dây'
        if match('trống|chuông|bộ gõ'):
            return 'sound', 'Bộ gõ hoặc phụ kiện', 'nhịp điệu,bộ gõ', 'tập tiết tấu'
        return 'sound', 'Sản phẩm âm nhạc', 'âm nhạc,nhạc cụ', 'tìm hiểu hoặc thực hành âm nhạc'
    if category == 'Nhà bếp':
        return next((('kitchen', a, b, c) for k, a, b, c in [
            ('cà phê', 'Dụng cụ pha cà phê', 'pha cà phê,cà phê', 'pha cà phê tại nhà'),
            ('cơm', 'Nồi cơm', 'nấu ăn,bữa cơm gia đình', 'nấu cơm hằng ngày'),
            ('đánh trứng', 'Máy đánh trứng', 'làm bánh,nấu ăn', 'đánh trứng khi làm bánh'),
            ('lò nướng', 'Lò nướng', 'làm bánh,nấu ăn', 'nướng thực phẩm'),
            ('nướng', 'Thiết bị nướng', 'tiệc gia đình,nấu ăn', 'chuẩn bị món nướng'),
            ('vắt cam', 'Máy vắt cam', 'pha chế,nước ép', 'vắt cam làm đồ uống'),
            ('sinh tố', 'Máy xay sinh tố', 'pha chế,sinh tố', 'xay sinh tố'),
            ('xay thịt', 'Máy xay thịt', 'nấu ăn', 'xay thịt để sơ chế món ăn')
        ] if match(k)), ('kitchen', 'Thiết bị nhà bếp', 'nấu ăn', 'sơ chế thực phẩm'))
    if category == 'Cà phê':
        cold = match('ủ lạnh|coldbrew')
        return 'coffee', 'Cà phê ủ lạnh' if cold else 'Cà phê rang xay', 'cà phê,pha chế', 'ủ cà phê lạnh' if cold else 'pha cà phê tại nhà'
    if category == 'Làm vườn':
        if match('đôn|kệ|đế gỗ'):
            return 'garden', 'Đế kê chậu', 'cây cảnh,trang trí ban công', 'sắp xếp chậu cây'
        if 'chậu' in t:
            return 'garden', 'Chậu cây', 'cây cảnh,trồng cây,trồng hoa', 'trồng và chăm sóc cây trong chậu'
        if match('cắt|tỉa|cưa'):
            return 'garden', 'Dụng cụ cắt tỉa', 'chăm cây,cây cảnh', 'cắt tỉa cành cây'
        return 'garden', 'Dụng cụ làm vườn', 'trồng cây,làm vườn', 'chăm sóc vườn'
    if category == 'Đồ câu':
        if match('mồi|thính|giun|bột'):
            return 'fish', 'Mồi hoặc nguyên liệu câu', 'câu cá', 'chuẩn bị mồi câu'
        if match('cần '):
            return 'fish', 'Cần câu', 'câu cá,dã ngoại', 'đi câu ngoài trời'
        return 'fish', 'Phụ kiện đi câu', 'câu cá', 'bổ sung đồ cho chuyến câu'
    if category == 'Ba lô':
        if 'du lịch' in t:
            return 'bag', 'Túi du lịch', 'du lịch,đi phượt', 'đựng đồ cho chuyến đi'
        return 'bag', 'Ba lô', 'đi học,đi làm,máy tính', 'mang đồ đi học hoặc đi làm'
    if category == 'Bút viết':
        return 'office', next((k for k in ['Bút bi', 'Bút dạ', 'Bút chì', 'Bút máy'] if k.lower() in t), 'Quà tặng bút viết'), 'viết tay,ghi chép,viết nhật ký', 'viết tay và ghi chú'
    if category == 'Họa cụ':
        if match('cọ|bút lông'):
            return 'art', 'Cọ vẽ', 'hội họa,vẽ tranh', 'đi nét hoặc tô màu khi vẽ'
        if match('sổ|giấy|sketch'):
            return 'art', 'Giấy hoặc sổ vẽ', 'phác thảo,vẽ tranh', 'lưu bản phác thảo'
        return 'art', 'Vật liệu hội họa', 'màu nước,hội họa,vẽ tranh', 'thực hành phối màu'
    if category == 'Đồ chơi':
        if match('thú bông|thú nhồi'):
            return 'hobby', 'Thú nhồi bông', 'thú bông,đồ dễ thương', 'ôm hoặc trang trí góc riêng'
        if match('trống|lục lạc|piano'):
            return 'child', 'Đồ chơi âm thanh', 'âm nhạc,nhịp điệu', 'làm quen âm thanh'
        if match('hình khối|vui học|laptop|steam|học chữ'):
            return 'child', 'Đồ chơi học tập', 'học tập,khám phá', 'vừa học vừa chơi'
        if match('bột nặn|bảng vẽ'):
            return 'child', 'Đồ chơi mỹ thuật', 'mỹ thuật,sáng tạo', 'luyện tạo hình'
        if match('robot'):
            return 'hobby', 'Robot đồ chơi', 'robot,mô hình', 'sưu tầm và chơi với robot'
        if match('bình nước'):
            return 'school', 'Bình nước', 'đi học,dã ngoại', 'mang nước đi học hoặc đi chơi'
        if match('ba lô|balo|hộp bút|giá đỡ điều chỉnh'):
            return 'school', 'Đồ dùng học đường', 'đi học,đồ dùng cá nhân', 'chuẩn bị đồ dùng đi học'
        if match('bút|tô màu'):
            return 'school', 'Bộ bút màu', 'tô màu,vẽ tranh', 'vẽ và tô màu'
        if match('lắp ráp|lego'):
            theme = next((v for k, v in [
                ('xe đua|siêu xe|ferrari|mercedes|f1 ', 'xe đua'), ('hoa |bó hoa', 'hoa'),
                ('robot|chiến giáp', 'robot'), ('sân cỏ|bóng đá', 'bóng đá'),
                ('phi thuyền|vũ trụ', 'không gian'), ('nhà |ngôi đền', 'kiến trúc')
            ] if match(k)), 'mô hình')
            return 'hobby', 'Bộ lắp ráp', 'lắp ráp,xếp hình,' + theme, 'lắp ghép và trưng bày mô hình'
        if match('fifa|thẻ hình'):
            return 'hobby', 'Thẻ sưu tầm', 'sưu tầm thẻ,bóng đá', 'sưu tầm và trao đổi thẻ'
        if match('domino|cờ tỷ phú|bi lắc|uno |trí tuệ|board game'):
            return 'hobby', 'Trò chơi nhóm', 'trò chơi bàn,giải đố', 'chơi cùng bạn bè hoặc gia đình'
        if match('xe |hot wheels|matchbox|đường đua'):
            return 'hobby', 'Đồ chơi xe', 'mô hình xe,ô tô', 'chơi hoặc sưu tầm xe mô hình'
        if match('mô hình|roblox|hộp mù'):
            return 'hobby', 'Đồ chơi sưu tầm', 'mô hình,nhân vật', 'sưu tầm nhân vật'
        return 'child', 'Đồ chơi', 'vui chơi,khám phá', 'chơi cùng gia đình'
    if category == 'Sách nghệ thuật':
        if match('dumb luck|weaver bride|love hypothesis|wizard of oz|bull moon rising|immortal consequences'):
            return 'read', 'Tác phẩm văn học', 'đọc sách,đọc truyện,văn học', 'đọc giải trí'
        if match('nike football'):
            return 'design', 'Ấn phẩm về giày bóng đá', 'bóng đá,thiết kế thể thao', 'tìm hiểu thiết kế giày'
        if match('ceramic'):
            return 'decor', 'Gốm trang trí', 'gốm sứ,lưu niệm,du lịch', 'trưng bày hoặc làm quà lưu niệm'
        if match('drawing|anatomy|an artist|morpho|cách vẽ|sketch|watercolor|học vẽ'):
            return 'art', 'Sách tham khảo vẽ', 'học vẽ,phác thảo,đọc sách', 'tham khảo kỹ thuật và hình mẫu khi vẽ'
        if match('architect|kiến trúc|interior|houses|homes|neutra|nội thất'):
            return 'design', 'Sách kiến trúc và không gian', 'kiến trúc,nội thất,đọc sách', 'tham khảo ý tưởng thiết kế không gian'
        if match('fashion|issey miyake|pattern cutting|chanel|vuitton|thời trang|kenzo|dior|saint laurent|gucci|vogue|tom ford|shoes'):
            return 'design', 'Sách về thời trang', 'thời trang,thiết kế,đọc sách', 'tìm ý tưởng về phong cách và trang phục'
        if match('graphic|design|typography|thiết kế|visual comm'):
            return 'design', 'Sách thiết kế', 'thiết kế đồ họa,đọc sách', 'tham khảo ý tưởng thiết kế'
        if match('photograph|camera|salgado'):
            return 'design', 'Sách về hình ảnh', 'nhiếp ảnh,đọc sách', 'tìm cảm hứng chụp ảnh'
        if match('cookbook'):
            return 'read', 'Sách ẩm thực', 'nấu ăn,ẩm thực,đọc sách', 'tìm hiểu món ăn'
        return 'design', 'Ấn phẩm nghệ thuật', 'nghệ thuật,đọc sách', 'đọc và tìm cảm hứng thị giác'
    if category == 'Sách':
        if match('ẩm thực|hương vị phố cổ|đồ ăn|trà thư'):
            return 'read', 'Sách về ẩm thực', 'văn hóa,ẩm thực,đọc sách', 'tìm hiểu món ăn hoặc thức uống'
        if match('tam thể|sao hỏa|xứ cát|animorphs|thế giới mới huy hoàng'):
            return 'read', 'Văn học giả tưởng', 'đọc truyện,khoa học viễn tưởng', 'đọc truyện giả tưởng'
        if match('chúa tể những chiếc nh|nàng thợ may tinh linh|chuyến phiêu lưu'):
            return 'read', 'Truyện phiêu lưu', 'đọc truyện,phiêu lưu', 'đọc truyện phiêu lưu'
        if match('phát triển eq|phát triển trí tuệ cảm xúc|hũ cảm xúc|hũ tình bạn|hướng nội|tâm hồn|lạc quan|bước chậm lại'):
            return 'read', 'Sách về cảm xúc', 'tâm lý,phát triển bản thân', 'tìm hiểu cảm xúc'
        if match('phật giáo|phật đạo|thượng đế|tạng thư'):
            return 'read', 'Sách về đời sống tinh thần', 'văn hóa,tâm linh', 'đọc và chiêm nghiệm'
        if match('pippi|nicolas|heidi|khu vườn bí mật|chú chó vùng|cây cam ngọt'):
            return 'read', 'Văn học thiếu nhi', 'đọc truyện,thiếu nhi', 'đọc cùng gia đình'
        if match('lịch để bàn'):
            return 'decor', 'Lịch để bàn', 'trang trí,góc làm việc', 'đặt trên bàn làm việc'
        if match('tô màu|dán hình|tớ là họa sĩ'):
            return 'child', 'Sách hoạt động', 'mỹ thuật,sáng tạo', 'thực hành với hình và màu sắc'
        if match('siêu thỏ|cho bé|thiếu nhi|nhí|cho trẻ|trẻ em|tiểu học|cấp một|em bé|ehon|lật giở|tớ là|bé tập|cùng con') or 'picture-book' in row['sourcePage']:
            return 'child', 'Sách cho gia đình', 'đọc sách,sách tranh', 'đọc cùng trẻ'
        if match('từ vựng|tiếng anh|ngoại ngữ|song ngữ|học tập'):
            return 'read', 'Sách học tập', 'học tập,tự học,đọc sách', 'đọc để tự học'
        if match('nghịch lý|triết|nietz|suy tưởng|socrates|khuyến học'):
            return 'read', 'Sách tư tưởng', 'triết học,đọc sách', 'đọc và suy ngẫm'
        if match('kỹ năng|kinh doanh|quản lý|lãnh đạo|tiếp thị|bán hàng|thành công|đầu tư|khởi nghiệp'):
            return 'read', 'Sách kỹ năng', 'phát triển bản thân,đọc sách', 'đọc và trao đổi kinh nghiệm'
        if match('trinh thám|nghi can|án mạng|thám tử|higashino|thiên nga và dơi|rồng đỏ|cánh cổng sát nhân'):
            return 'read', 'Sách trinh thám', 'trinh thám,đọc truyện,đọc sách', 'đọc và suy luận tình tiết'
        if match('truyện|tiểu thuyết|gatsby|anh em nhà karam|những ngọn gió|tướng về hưu|giết con chim nhại|chúa ruồi|rừng nauy|cuộc săn cừu|giết chỉ huy|người ăn chay|tiệm giặt|đường hẹp|kim các tự|kết thúc của chúng ta|khởi đầu của chúng ta|tiệm bánh tang lễ|em sẽ đến|một thoáng ta|lincoln ở|thơ nguyễn|coraline|túp lều bác tôm|đồi gió hú|kafka bên bờ biển|lolita|lũ người quỷ ám|thành phố lưỡi liềm|bình minh chạng vạng|chuyện kể|hảo nữ|lắng nghe gió hát|người yêu tôi tựa như hoa'):
            return 'read', 'Tác phẩm văn học', 'đọc truyện,văn học,đọc sách', 'đọc giải trí và bàn luận về tác phẩm'
        if match('khoa học|tri thức|thiên nhiên|go green|danh nhân|lịch sử|vi mạch|thịnh vượng|nguồn gốc dân tộc|lược sử|đất nước là gì|harvard'):
            return 'read', 'Sách kiến thức', 'khám phá,tìm hiểu kiến thức,đọc sách', 'tìm hiểu chủ đề mới'
        return 'read', 'Sách đọc', 'đọc sách,văn hóa đọc', 'đọc trong thời gian rảnh'
    raise ValueError(category)


def profile(row):
    context, kind, interests, purpose = classify(row)
    jobs, occasions, relations, character, style, avoid = CONTEXT[context]
    title = row['title']
    gender = []
    age = []
    if context == 'sport':
        gender = re.findall(r'\b(?:nam|nữ|unisex)\b', title.lower())
        if re.search(r'\b(áo|ao|quần|tất|găng|giày|đồ bơi)\b', title.lower()):
            avoid += ',chưa biết kích cỡ'
    if context in ('child', 'school') or re.search(r'\b(?:trẻ em|cho bé|thiếu nhi)\b', title.lower()):
        age = ['trẻ em'] if context == 'child' else ['tuổi đi học']
    if context in ('office', 'bag', 'sport', 'photo'):
        age = ['người trưởng thành'] if not age else age
    if kind == 'Thú nhồi bông':
        relations, style, character = 'người yêu,bạn bè,con', 'dễ thương', 'thích đồ mềm mại'
        occasions += ',lễ tình nhân'
    if context == 'design':
        if 'kiến trúc' in interests:
            jobs = 'kiến trúc sư,nhà thiết kế nội thất'
        if 'nhiếp ảnh' in interests:
            jobs = 'nhiếp ảnh gia,nhà sáng tạo nội dung'
    if context == 'audio':
        interests += ',âm nhạc'
    if context == 'sport' and 'liverpool' in title.lower():
        purpose += ',cổ vũ Liverpool'
    if kind == 'Lịch để bàn':
        avoid = 'khác năm muốn sử dụng'
    if kind == 'Sách học tập':
        occasions += ',nhập học'
    if kind == 'Bộ lắp ráp' and 'hoa' in terms(interests):
        relations += ',người yêu'
        occasions += ',kỷ niệm'
    purposes = terms(purpose)
    return dict(kind=kind, description=f'{title} — {kind.lower()}. Gợi ý sử dụng: {" hoặc ".join(purposes)}.',
                interests=terms(interests), occupations=terms(jobs), ageGroups=age, gender=gender,
                relationships=terms(relations), occasions=terms(occasions), personality=terms(character),
                style=terms(style), purpose=purposes, avoid=terms(avoid))


if __name__ == '__main__':
    products = json.loads(CATALOG.read_text('utf8'))
    assert len(products) == len({p['purchaseUrl'] for p in products}) == 1000
    for row in products:
        facts = row.get('giftProfile', {}).get('storeFacts')
        row['giftProfile'] = profile(row)
        if facts:
            row['giftProfile']['storeFacts'] = facts
    CATALOG.write_text('[\n' + ',\n'.join('  ' + json.dumps(p, ensure_ascii=False) for p in products)
                       + '\n]\n', encoding='utf8', newline='\n')
