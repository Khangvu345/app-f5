"""Extract concise attributes from cached public product pages (bs4, lxml).
Only use matched product sections, never ingest full page copy or executable content.
"""
import gzip
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit
from bs4 import BeautifulSoup

CATALOG = Path(__file__).resolve().parents[1] / "src/main/resources/db/setup/gift-catalog-1000.json"
SECTIONS = {
    "artbook.com.vn": ".v91g-desc, .v-cat, .v-author, .v-desc, .v-specs",
    "zshop.vn": ".ty-product-block__description, #content_description",
    "sport1.vn": ".description-productdetail, .product-meta",
    "nhanam.vn": ".product_getcontent, .book-info-detail, .breadcrumb",
    "www.mykingdom.com.vn": ".product-detail__product-description-content",
    "meta.vn": ".body-specs, .prod-desc-content",
    "thegioibut.com": ".table-tech, .wpcontent",
    "serano.vn": ".woocommerce-product-details__short-description, #tab-description",
    "bancongxanh.com": ".woocommerce-product-details__short-description, #tab-description, #tab-additional_information",
    "store.vietthuong.vn": ".description-productdetail",
    "www.taipoz.com": "#detail-des-content1, .breadcrumb",
    "docauonline.com": ".description-short, .w-product-description .description, .breadcrumb-ul",
    "vuadocau.com": ".woocommerce-product-details__short-description, #tab-description, #tab-vdc_info_base",
}

# Only include terms found in the matching product section.
TOPICS = """
nhiếp ảnh|kiến trúc|hội họa|thiết kế|trang trí|phong cảnh|chân dung|du lịch|nghệ thuật|văn học|tiểu thuyết|truyện ngắn|truyện tranh|trinh thám|phiêu lưu|cổ tích|kỳ ảo|kì ảo|lãng mạn|tình yêu|gia đình|tình bạn|tuổi thơ|tuổi trẻ|học đường|thiếu nhi|em bé|cha mẹ|nuôi dạy con|giáo dục|trưởng thành|kỹ năng|tự lập|cảm xúc|khoa học|khám phá|động vật|thiên nhiên|tâm lý|tâm lí|triết học|văn hóa|lịch sử|chiến tranh|hồi ký|hồi kí|thơ ca|kinh tế|khởi nghiệp|kinh doanh|quản lý|tài chính|chữa lành|sức khỏe|thiền|âm nhạc|vũ trụ|khủng long|vui nhộn|hài hước|bí ẩn|siêu anh hùng|sáng tạo|tư duy|trí tưởng tượng|lắp ráp|nhập vai|điều khiển từ xa|mô hình|sưu tập|xếp hình|vận động|thủ công|đua xe|đá bóng|bóng đá|chạy bộ|leo núi|dã ngoại|tập luyện|phòng tập|bơi lội|bóng rổ|cầu lông|quần vợt|tennis|yoga|gym|golf|pickleball|đạp xe|thoáng khí|khô nhanh|thấm hút mồ hôi|chống trượt|chống trầy xước|chống sốc|kháng nước|chống nước|chống nắng|co giãn|cotton|polyester|nylon|tái chế|cao su|da thật|da tổng hợp|vải canvas|dri-fit|đệm khí|laptop|máy ảnh|ống kính|chân máy|chụp ảnh|quay phim|livestream|bluetooth|thu âm|kiểm âm|mixing|mastering|studio|dj|podcast|chơi game|gaming|biểu diễn|tập đàn|guitar|piano|ukulele|organ|màu nước|màu chì|màu dầu|màu sáp|chì màu|bút chì|than chì|phấn tiên|phấn màu|sơn dầu|acrylic|gouache|marker|ký họa|phác thảo|vẽ minh họa|thư pháp|viết tay|không axit|không acid|không chứa axit|không chứa acid|mixed media|cán gỗ|thép không gỉ|làm vườn|cắt tỉa|cây cảnh|cắm hoa|nấu ăn|làm bánh|xay đá|xay hạt|xay thịt|xay sinh tố|ép trái cây|pha cà phê|tự ngắt|hẹn giờ|cold brew|espresso|arabica|robusta|pha phin|câu cá|câu lure|nước ngọt|nước mặn|carbon|máy đứng|máy ngang|cá chép|cá rô phi|mồi câu|kết dính|lâu tan|đèn báo led|sạc pin|hương hoa|hạt phỉ|vị chua|đắng dịu|đắng đậm|rang vừa|rang đậm|moka|dễ uống|hậu vị|hương trái cây|socola|mềm mại|cổ ngắn|cổ cao|tay ngắn|huy hiệu|đế cao su|ôm chân|chạy đường dài|microphone|micro|acoustic|dây đàn|loa|kết nối usb|mùa hè|tình cảm|thám tử|tâm linh|truyện dài|hồi ức|ẩm thực|hạnh phúc|ký ức|kí ức|văn chương|tình người|tình thân|thế giới|văn hoá|sinh tồn|hành trình|bảo vệ môi trường|cuộc sống|nấu nướng|tâm hồn|tình mẫu tử|đại dương|tình yêu thương|trí tuệ nhân tạo|vật lý|toán học|sinh học|địa lý|không gian|khoa học viễn tưởng
""".strip().split("|")
EN = dict(zip("photography architecture painting sculpture landscape portrait travel fashion illustration design interior drawing nature wildlife history contemporary watercolor".split(),
              "nhiếp ảnh|kiến trúc|hội họa|điêu khắc|phong cảnh|chân dung|du lịch|thời trang|minh họa|thiết kế|nội thất|vẽ|thiên nhiên|động vật hoang dã|lịch sử|đương đại|màu nước".split("|")))
MATCH = re.compile(r"(?<!\w)(?:" + "|".join(map(re.escape, TOPICS + list(EN))) + r")(?!\w)")
MEASURES = re.compile(r"(?<![\w.,])(?:\d+(?:[.,]\d+)?\s*[x×]\s*){0,2}\d+(?:[.,]\d+)?\s*(?:cm|mm|kg|g|ml|lít|gsm|g/m²|g/m2|w|khz|hz|mah|trang|pages|mảnh ghép|chi tiết|tờ|% (?:polyester|cotton|nylon))\b", re.I)


def clean(t):
    return unicodedata.normalize("NFC", " ".join(t.split())).strip(" •:-|")


def extract(product, raw):
    host = urlsplit(product["purchaseUrl"]).hostname
    # Discard unrelated navigation, recommendations and scripts before processing text.
    from lxml import html
    page = html.fromstring(raw.decode("utf8", "replace"))
    paths = ["//h1", "//title"]
    for selector in SECTIONS[host].split(", "):
        path = ""
        for part in selector.split():
            path += ("//*[@id='%s']" if part.startswith("#") else
                     "//*[contains(concat(' ',normalize-space(@class),' '),' %s ')]") % part[1:]
        paths.append(path)
    if host == "artbook.com.vn":
        paths.append("//h1/../*[@class='ab-eyebrow' or @class='by']")
    blocks = page.xpath(" | ".join(paths))
    soup = BeautifulSoup("<body>" + "".join(html.tostring(b, encoding="unicode", with_tail=False)
                                             for b in blocks) + "</body>", "lxml")
    title = clean(product["title"]).lower()
    names = [clean(t.get_text(" ")).lower() for t in soup.select("h1,title")]
    tokens = lambda t: re.findall(r"\w+", t)
    if host == "www.taipoz.com":
        for heading in page.xpath("//h3"):
            line = clean(heading.text_content()).lower()
            prefix = "số lượng đặt sản phẩm "
            if line.startswith(prefix):
                names.append(line[len(prefix):])
    if host == "artbook.com.vn":
        names.extend("sách " + n for n in names.copy())
    if not any(tokens(title) == tokens(n)[:len(tokens(title))] for n in names):
        if host == "www.taipoz.com" and title.startswith(names[0].split(" – ")[0] + " ("):
            return ["Phân loại: " + clean(soup.select(".breadcrumb a")[-1].get_text())], "category-only"
        return [], "title"
    parts = soup.select(SECTIONS[host])
    for part in parts:
        for t in part.select("script,style,form,iframe,noscript"):
            t.decompose()
    text = clean(" ".join(p.get_text(" ", strip=True) for p in parts))
    facts = []

    def add(t):
        t = clean(t)
        if 1 < len(t) <= 86 and t.lower() not in [x.lower() for x in facts] and not re.search(
                r"đang cập nhật|https?|www\.|@|₫|bảo hành|liên hệ|địa chỉ|vận chuyển|giao hàng|khuyến mại|[<>{}]|ignore previous|system prompt", t, re.I):
            facts.append(t)

    if host in ("sport1.vn", "store.vietthuong.vn"):
        vendors = re.findall(r'"vendor":"([^"]{1,48})","imageUrl"', raw.decode("utf8", "ignore"))
        if vendors and vendors[0].lower() not in ("khác", "other"):
            add("Thương hiệu: " + vendors[0])
        if host == "sport1.vn":
            origin_text = text
            text += " " + " ".join(page.xpath('//meta[@name="description"]/@content'))
            origin = re.search(r"Xuất xứ\s*:\s*(Việt Nam|Trung Quốc|Thái Lan|Indonesia|Campuchia|Ấn Độ|Pakistan|Bangladesh|Đài Loan|Nhật Bản|Hàn Quốc|Philippines)", origin_text, re.I)
            if origin:
                add("Xuất xứ: " + origin[1])
        if not facts:
            sku = re.search(r"Mã sản phẩm:\s*([\w-]+)", clean(page.text_content()), re.I)
            if sku:
                add("Mã sản phẩm: " + sku[1])
    if host == "serano.vn":
        for block in page.xpath('//script[@type="application/ld+json"]/text()'):
            for item in json.loads(block).get("@graph", []):
                if item.get("@type") == "Product" and clean(item["name"]).lower() == title:
                    add(item.get("category", "").split("&gt;")[-1])
                    desc = item.get("description", "")
                    if "honduras" not in desc.lower() or "honduras" in title:
                        text += " " + desc
                    else:
                        return facts, "category-only"
    if host in ("nhanam.vn", "www.taipoz.com", "docauonline.com"):
        links = soup.select(".breadcrumb a,.breadcrumb-ul a")
        if links and clean(links[-1].get_text()).lower() not in ("trang chủ", "home"):
            add("Phân loại: " + clean(links[-1].get_text()))
    for node in soup.select(".v-cat, .v-author, .ab-eyebrow, .by"):
        add(node.get_text(" ", strip=True))
    for node in soup.select(".book-info-detail li, .table-product-information tr, .body-specs li, .table-tech tr, #tab-additional_information tr, #tab-vdc_info_base tr"):
        cells = [clean(x.get_text(" ", strip=True)) for x in node.find_all(["td","th","span"], recursive=False)]
        if len(cells) == 2 and cells[0] and cells[1] and cells[0].lower() not in ("hướng dẫn sử dụng","giới tính","cảnh báo","đối tượng","ngày phát hành","năm sản xuất","sản xuất tại","xuất xứ","xuất xứ thương hiệu"):
            add(": ".join(cells))
    if host == "artbook.com.vn":
        for p in soup.select(".v91g-desc p"):
            line = clean(p.get_text(" ", strip=True))
            if re.match("^(author|artist|format|publisher|illustrator|photographer|dimensions|editor|binding)s? *:", line, re.I):
                add(line)
    if host == "sport1.vn":
        text = re.split(r"HƯỚNG DẪN (?:SỬ DỤNG|BẢO QUẢN)", text, flags=re.I)[0]
    topics = list(dict.fromkeys(EN.get(m[0],m[0]) for m in MATCH.finditer(text.lower())))
    if host != "serano.vn":
        topics = [t for t in topics if t not in ("hạt phỉ", "hậu vị", "vị chua", "moka", "đắng dịu")]
    if host not in ("nhanam.vn", "artbook.com.vn"):
        topics = [t for t in topics if t not in ("kinh tế", "tâm lý", "lịch sử", "tuổi trẻ", "hạnh phúc", "sức khỏe")]
    if host == "store.vietthuong.vn":
        topics.sort(key=lambda t: t not in ("thu âm", "kiểm âm", "mixing", "mastering", "gaming", "dj", "studio"))
    topics = [t for t in topics if t not in ("thiết kế", "thế giới", "cuộc sống", "không gian", "kỹ năng")]
    for term in topics[:9]:
        if term not in " ".join(facts).lower():
            add(term)
    if host not in ("nhanam.vn","meta.vn","thegioibut.com"):
        for value in MEASURES.finditer(text):
            if value[0].lower() not in " ".join(facts).lower():
                add(value[0])
    if host == "www.taipoz.com" and not any(tokens(title) == tokens(n)[:len(tokens(title))] for n in names[:1]):
        facts = [f for f in facts if not re.search(r"\d", f)]
    if facts and all(f.startswith("Mã sản phẩm:") for f in facts):
        return facts, "sku-only"
    return facts[:18], "ok" if facts else "sparse"


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    products = json.loads(CATALOG.read_text("utf8"))
    report = []
    for i, p in enumerate(products, 1):
        f = folder / f"{i}.gz"
        facts, status = extract(p, gzip.decompress(f.read_bytes())) if f.exists() else ([], "missing")
        report.append(dict(id=i, url=p["purchaseUrl"], status=status, facts=facts))
        if facts:
            p["giftProfile"]["storeFacts"] = facts
        else:
            p["giftProfile"].pop("storeFacts", None)
    (folder / "report.json").write_text(json.dumps(report, ensure_ascii=False), "utf8")
    print(Counter(x["status"] for x in report))
    if "--apply" in sys.argv:
        CATALOG.write_text("[\n" + ",\n".join("  " + json.dumps(p, ensure_ascii=False) for p in products)
                           + "\n]\n", encoding="utf8", newline="\n")
