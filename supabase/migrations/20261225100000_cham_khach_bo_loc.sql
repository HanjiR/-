-- Chăm khách, phần 1: BỘ LỌC LỜI KHÁCH (24/12/2026, chủ duyệt viết trên nhánh; docs/cua-duet.md mục 8.2). Chưa chạy lên đâu.
-- Lời khách là chữ tự do, có thể lẫn số điện thoại, số tiền, tên, địa chỉ. Hàm private.cs_loc(chữ) trả về:
--   loc  = bản đã che: "[số điện thoại]", "[dãy số]", "[số tiền]", "[email]", "[liên kết]", "[khách]", "[địa chỉ]"
--   nghi = các lý do còn đáng nghi (rỗng = không thấy gì). Còn nghi thì phải có người xem.
-- KHÔNG bộ lọc nào bắt hết: tên một người chưa có trong app, viết thường, giữa câu, vẫn có thể lọt.
-- Chỉ đọc bảng khách để biết tên cần che. Không đổi bảng nào, không ai gọi thẳng được (không cấp quyền cho vai trò nào).
--
-- Cách làm: giữ hai chuỗi dài bằng nhau, s (chữ gốc) và f (chữ thường, bỏ dấu, từng chữ một), tìm trên f rồi che đúng chỗ đó ở cả hai.
-- Trong lúc làm, chỗ đã che là MỘT ký tự riêng (vùng U+E000), cuối cùng mới đổi thành chữ "[...]" để các luật sau không đụng vào.

-- Chữ hoa thành chữ thường, 1 chữ ra 1 chữ, không phụ thuộc ngôn ngữ cài trên máy chủ.
create function private.cs_thuong(p text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select translate(p, 'ABCDEFGHIJKLMNOPQRSTUVWXYZÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐÄÅĀĄĆČÇĒĖĘËÎÏĪŁŃÑÖØŌßŚŠÜÛŪŸŽŹŻ',
                      'abcdefghijklmnopqrstuvwxyzàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđäåāąćčçēėęëîïīłńñöøōßśšüûūÿžźż')
$$;
-- Chữ thường, bỏ dấu, 1 chữ ra 1 chữ.
create function private.cs_bo_dau(p text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select translate(private.cs_thuong(p), 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđäåāąćčçēėęëîïīłńñöøōßśšüûūÿžźż₫',
                                         'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydaaaaccceeeeiiilnnooosssuuuyzzzd')
$$;

-- Che mọi chỗ khớp mẫu (nhóm con p_nhom; 0 = cả chỗ khớp) bằng một ký tự p_ky.
create function private.cs_che(inout s text, inout f text, p_mau text, p_ky text, p_nhom integer default 0)
language plpgsql immutable set search_path = '' as $$
declare a integer; b integer; tu integer := 1;
begin
  loop
    a := regexp_instr(f, p_mau, tu, 1, 0, '', p_nhom);
    exit when a = 0;
    b := regexp_instr(f, p_mau, tu, 1, 1, '', p_nhom);
    if b <= a then tu := a + 1; exit when tu > length(f); continue; end if;
    s := overlay(s placing p_ky from a for b - a);
    f := overlay(f placing p_ky from a for b - a);
    tu := a + 1;
    exit when tu > length(f);
  end loop;
end $$;
-- Giữ nguyên một chỗ (ngày tháng, số lượng): đổi chữ số thành ký tự riêng để luật tiền, luật dãy số không đụng vào; cuối cùng đổi lại.
create function private.cs_giu(inout s text, inout f text, p_mau text, p_nhom integer default 0)
language plpgsql immutable set search_path = '' as $$
declare a integer; b integer; tu integer := 1; x text;
  so constant text := '0123456789/';
  thay constant text := U&'\E010\E011\E012\E013\E014\E015\E016\E017\E018\E019\E01A';
begin
  loop
    a := regexp_instr(f, p_mau, tu, 1, 0, '', p_nhom);
    exit when a = 0;
    b := regexp_instr(f, p_mau, tu, 1, 1, '', p_nhom);
    if b <= a then tu := a + 1; exit when tu > length(f); continue; end if;
    x := translate(substr(s, a, b - a), so, thay);
    s := overlay(s placing x from a for b - a);
    f := overlay(f placing translate(substr(f, a, b - a), so, thay) from a for b - a);
    tu := b;
    exit when tu > length(f);
  end loop;
end $$;

-- Một chữ của tên khách (p_ten, đã bỏ dấu) đứng trong câu: che, chỉ nghi, hay để yên.
--   p_mot  = tên riêng chỉ có đúng chữ này ("Chị Lan"); ngược lại là một phần của họ tên ("Nguyễn Thị Hương").
--   p_dau  = tên trong app, chữ thường, còn dấu. Nhờ đó "vắng" không bị nhầm với "Vàng", "đi" không bị nhầm với "dì".
create function private.cs_che_ten(inout s text, inout f text, inout nghi text[], p_ten text, p_dau text, p_mot boolean, p_ky text)
language plpgsql immutable set search_path = '' as $$
declare i integer; k integer := 1; n integer := length(p_ten); goc text; thuong text; truoc text; sau text; xung boolean; hoa boolean; cung boolean; dau_cau boolean; che boolean;
  so constant boolean := p_ten = any (array['mot','hai','ba','bon','tu','nam','sau','bay','tam','chin','muoi','ut','ca']);
  hay_gap constant boolean := so or p_ten = any (array['mai','an','hoa','thu','dong','xuan','ha','binh','thanh','tam','long','tien','hang','vang','trang','xanh','do','den','moi','cu','sang','nga','my','loan']);
begin
  if n < 2 or p_ten = any (array['anh','chi','em','co','chu','bac','ong','me','bo','khach','quan','nha','ban','con']) then return; end if;
  loop
    i := regexp_instr(f, '(?<![a-z0-9])' || p_ten || '(?![a-z0-9])', k);
    exit when i = 0;
    goc := substr(s, i, n); thuong := private.cs_thuong(goc);
    truoc := private.cs_thuong(substr(s, greatest(1, i - 12), least(12, i - 1))); sau := substr(f, i + n, 12);
    xung := truoc ~ '(^|[^[:alpha:]])(?:chị|anh|cô|chú|bác|ông|bà|ba|em|thím|dì|di|cậu|cau|mợ|bé|be|chi|co|chu|bac|ong|thim|c|a|e)[ .]+$' and truoc !~ '(?:đi|có|chủ|cơ|bể) +$';
    hoa := left(goc, 1) <> left(thuong, 1);
    dau_cau := truoc = '' or truoc ~ '(?:[.!?:]|\n)\s*$';
    cung := p_dau ~ ('(^|[^[:alpha:]])' || thuong || '($|[^[:alpha:]])');
    che := false;
    if so and sau ~ '^\s*(?:[0-9]|kg|ky|ki|can|g|gam|goi|hop|con|thung|tui|khay|suat|phan|nguoi|khach|lan|tuan|ngay|thang|loai|bua|mam|muoi|tram|chuc)' then null;   -- "ba ký" là số lượng
    elsif xung and not (hay_gap and not hoa and truoc ~ '(?:em|e|a|c|di|be|cau) +$') and (cung or thuong = p_ten or hoa) then che := true;
    elsif hay_gap then
      if hoa and not dau_cau then che := true;
      elsif (hoa or cung or thuong = p_ten) and not so then nghi := nghi || 'ten'::text; end if;
    elsif hoa or (p_mot and (cung or thuong = p_ten)) then che := true;
    elsif cung or thuong = p_ten or p_dau ~ ('(^|[^[:alpha:]])' || p_ten || '($|[^[:alpha:]])') then nghi := nghi || 'ten'::text;
    end if;
    if che then
      s := overlay(s placing p_ky from i for n); f := overlay(f placing p_ky from i for n); k := i + 1;
    else k := i + n; end if;
    exit when k > length(f);
  end loop;
end $$;

create function private.cs_loc(p_chu text, out loc text, out nghi text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  s text; f text; a text; g text; r record; w text[]; c text[]; m text; i integer; k integer; tu_goc text; tu_f text; truoc text;
  -- ký tự riêng cho từng loại
  k_dt constant text := U&'\E001'; k_so constant text := U&'\E002'; k_tien constant text := U&'\E003'; k_mail constant text := U&'\E004';
  k_link constant text := U&'\E005'; k_khach constant text := U&'\E006'; k_dc constant text := U&'\E007';
  -- mẫu dùng lại
  dv constant text := '(?:kg|kgs|ky|ki|kilo|can|g|gr|gam|gram|lang|goi|hop|con|thung|bich|bi|tui|khay|phan|nguoi|ng|khach|ban|mam|suat|xuat|dia|to|ngay|hom|thang|tuan|nam|gio|h|p|phut|cai|chai|lon|lit|l|ml|mieng|trai|qua|bo|cap|lan|loai|mon|mau|cho|chiec|cay|xau|xien|set|combo|xe|don|cua|quan|nha|noi|nhanh|chi|co|tet|cm|mm|m|size|tuoi|bua|dot|chuyen|kien|vi|hu|lo|bat|chen|ke|tang|thanh|cuc|vien|khuc|dui|canh|sang|trua|chieu|toi)';
  dvhang constant text := '(?:kg|ky|ki|can|g|gr|gam|gram|goi|hop|con|thung|tui|khay|suat|phan|nguoi|khach|ml|lit)';
  sotu constant text := '(?:khong|mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin|muoi|linh|le|tram|chuc|vai|may|dam|nua|ruoi|hon|gan|muot)';
  chuso constant text := '(?:khong|mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin|muoi|linh|[0-9]{1,3})';
  dvtien constant text := '(?:k|ka|nghin|ngan|ngin|tr|trieu|ty|ti|d|dong|vnd|vnđ|usd|do)';
  haiso constant text := '(?:một|hai|ba|bốn|năm|sáu|bảy|bẩy|tám|chín)\s+(?:mốt|ba|bốn|tư|lăm|nhăm|sáu|bảy|bẩy|tám|chín|hai)\M(?:\s+rưỡi\M)?';   -- bốn mốt, ba tám rưỡi
  dvdau constant text := '(?:kg|ký|kí|cân|lạng|g|gam|gói|hộp|con|thùng|bịch|bì|túi|khay|phần|người|khách|bạn|bàn|mâm|suất|xuất|đĩa|tô|ngày|hôm|bữa|tháng|tuần|năm|giờ|tiếng|phút|cái|chai|lon|lít|miếng|trái|quả|bộ|cặp|lần|lượt|loại|món|mẫu|chỗ|chiếc|cây|xâu|xiên|xe|đơn|quán|nhà|nơi|nhánh|chị|em|đứa|tết|đợt|chuyến|kiện|vỉ|lô|bát|chén|tầng|cục|viên|khúc|size|tuổi)';
  xung constant text[] := array['chi','anh','co','chu','bac','ong','ba','em','thim','di','cau','mo','be','c','a','e','ban','sep','me','bo'];
  chung constant text[] := array['quan','nha','hang','com','pho','bun','tiem','cua','lau','nuong','cong','ty','tnhh','shop','dai','ly','cho','bep','bo','ga','heo',
    'lon','ca','tom','vit','chao','oc','hai','san','muc','cua','de','trau','ngan','ngong','food','foods','bia','nhau','an','uong','cafe','ca','phe','khach','le','moi','cu','online','sieu','thi','tap','hoa',
    'kho','lanh','dong','thit','rau','xoi','mi','mien','banh','nuoc','mam','chay','man','va','the','ha','noi','sai','gon'];
  ho constant text[] := array['nguyen','tran','le','pham','hoang','huynh','phan','vu','vo','dang','bui','do','ho','ngo','duong','ly','dinh','trinh','truong','luong','mai','dao','doan','lam','cao','ta','ha','thai','quach','chau','luu'];
begin
  nghi := '{}';
  if p_chu is null then loc := null; return; end if;
  -- 1. Đưa về một dạng chữ: số viết kiểu lạ (toàn góc, có khung) thành số thường; bỏ ký tự vô hình và vùng ký tự riêng.
  s := normalize(p_chu, NFKC);
  s := regexp_replace(s, U&'[\00AD\034F\061C\180E\200B-\200F\202A-\202E\2060-\206F\20E3\FE00-\FE0F\FEFF\E000-\F8FF]', '', 'g');
  s := regexp_replace(s, '[\t\r\f\v]', ' ', 'g');
  -- chữ che có sẵn (lọc lại một bản đã lọc) thì giữ nguyên là chỗ đã che
  s := replace(replace(replace(replace(s, '[số điện thoại]', k_dt), '[dãy số]', k_so), '[số tiền]', k_tien), '[email]', k_mail);
  s := replace(replace(replace(s, '[liên kết]', k_link), '[khách]', k_khach), '[địa chỉ]', k_dc);
  f := private.cs_bo_dau(s);
  if length(s) <> length(f) then raise exception 'HH86_LOC_LOI'; end if;

  -- 2. Số nhà, đường: xét trước khi ngày tháng bị nhầm với số nhà.
  if f ~ '\mso\s*(?:nha\s*)?[0-9]+\M(?!\s*(?:luong|ky|kg|goi))' or f ~ '\m[0-9]+[a-z]?/[0-9]+[a-z]?/[0-9]+[a-z]?(?:/[0-9]+)+' then nghi := nghi || 'dia_chi'::text; end if;

  -- 3. Email, đường link.
  select * into s, f from private.cs_che(s, f, '[a-z0-9._%+-]+\s?@\s?[a-z0-9-]+(?:\s?\.\s?[a-z0-9-]+)+', k_mail);
  select * into s, f from private.cs_che(s, f, '(?:https?:\s*//|www\.)[^\s]+', k_link);
  select * into s, f from private.cs_che(s, f, '\m[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|vn|net|org|me|io|info|shop|page|link|store|gl|ly|asia|xyz|biz|edu|gov)(?:/[^\s]*)?(?![a-z0-9])', k_link);
  select * into s, f from private.cs_che(s, f, '\m(?:fb|m)\.?(?:me|com)?/[^\s]+', k_link);
  select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])@[a-z0-9._]+', k_link);

  select * into s, f from private.cs_che(s, f, '\m[a-z0-9-]+\s?(?:[[(]\s?(?:\.|dot|cham)\s?[])]|\s(?:dot|cham)\s)\s?(?:com|vn|net|org|info|shop)\M', k_link);

  -- 4. Ngày tháng: giữ lại (có năm, hoặc dạng 28/12 mà sau đó không phải đơn vị tiền).
  select * into s, f from private.cs_giu(s, f, '(?<![0-9/.-])(?:0?[1-9]|[12][0-9]|3[01])([/.-])(?:0?[1-9]|1[0-2])\1(?:20)?[0-9]{2}(?![0-9]|[/.-][0-9]|\s[0-9]{3})');
  select * into s, f from private.cs_giu(s, f, '(?<![0-9/.,-])(?:0?[1-9]|[12][0-9]|3[01])/(?:0?[1-9]|1[0-2])(?![0-9]|[/.,-]\s?[0-9]|\s*' || dvtien || '(?![a-z])|\s*/?\s*(?:kg|ky|goi)\M)');

  -- 5. Số điện thoại, số tài khoản, dãy số dài: từ 8 chữ số, được cách nhau bằng dấu; chữ o đọc như số 0.
  --    Số tiền viết đủ như 1.250.000 (không bắt đầu bằng 0) để luật tiền xử lý.
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z])(?:\+\s?)?\(?(?:84|[0o])(?:[^a-z0-9\n' || U&'\E000-\F8FF' || ']{0,3}[0-9o]){8,11}(?![0-9])', k_dt);
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z.,])[1-9][0-9]{0,2}(?:([., ])[0-9]{3})(?:\1[0-9]{3})*(?![0-9]|[., ]?[0-9]{3})(?:\s*' || dvtien || '(?![a-z]))?(?!\s*' || dvhang || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z])[0-9o]*[0-9](?:[^a-z0-9\n' || U&'\E000-\F8FF' || ']{0,3}[0-9o]){7,}(?![0-9])', k_so);
  select * into s, f from private.cs_che(s, f, '\m' || chuso || '(?:[\s.,-]+' || chuso || '){6,}\M', k_dt);

  -- 6. Số tiền. Số viết bằng chữ số có đơn vị tiền: 500k, 2tr5, 2-3 triệu, 1 triệu 200, 50 nghìn.
  select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])[0-9][0-9.,]*(?:\s*(?:-|~|den|toi|hay|hoac)\s*[0-9][0-9.,]*)?\s*' || dvtien
    || '(?:[0-9]{1,3}(?![0-9])|\s+(?:ruoi|' || sotu || '(?:\s+' || sotu || ')*|[0-9]{1,3}(?:k|\s*(?:nghin|ngan))?)(?!\s*' || dv || '\M))?(?![a-z0-9])(?:\s*(?:nghin|ngan|dong|d|vnd)(?![a-z0-9]))?', k_tien);
  select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])(?:[0-9]+|' || sotu || ')\s+cu\s+(?:ruoi|' || sotu || ')\M(?!\s*' || dvhang || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '(?:[$€]\s*[0-9][0-9.,]*|[0-9][0-9.,]*\s*[$€])', k_tien);
  -- "tạm đóng" (cửa) không phải "tám đồng".
  loop
    i := position('tạm đóng' in private.cs_thuong(s)); exit when i = 0 or substr(f, i + 3, 1) = '_';
    f := overlay(f placing repeat('_', 8) from i for 8); s := overlay(s placing U&'\E01B' from i + 3 for 1);
  end loop;
  -- Viết bằng chữ: hai triệu, năm trăm nghìn, nửa triệu, trăm rưởi, chục triệu.
  select * into s, f from private.cs_che(s, f, '\m(?:' || sotu || '\s+)+(?:nghin|ngan|ngin|trieu|ty|dong|k)\M(?:\s+(?:' || sotu || '|nghin|ngan|dong|[0-9]{1,3})(?!\s*' || dv || '\M))*(?:\s+(?:nghin|ngan|dong)\M)?', k_tien);
  select * into s, f from private.cs_che(s, f, '\m(?:(?:' || sotu || '|[0-9]+)\s+)+tram\M(?:\s+(?:' || sotu || '|[0-9]{1,3})\M(?!\s*' || dv || '\M))*(?!\s*(?:' || sotu || '\s+)*' || dv || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '\mtram\s+(?:ruoi|' || sotu || ')\M(?!\s*' || dv || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z.,])[1-9][0-9]{0,3}000(?![0-9a-z]|\s*' || dvhang || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z.,])[0-9]{1,2}\s*lit\s+(?:[0-9]{1,2}|ruoi)(?![0-9]|\s*' || dv || '\M)', k_tien);
  -- Giá mỗi đơn vị: 250/ký, 180 một gói.
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z])([0-9]{2,}(?:[.,][0-9]+)?)\s*(?:/|mot|1|tren|moi)\s*(?:kg|ky|ki|can|goi|hop|con|thung|suat|phan|khay|lang|nguoi|cai|lon|chai|thang|don)\M', k_tien, 1);
  -- Số lượng: giữ lại (20 ký, 500 gam, 15h30).
  select * into s, f from private.cs_giu(s, f, '(?<![0-9a-z.,])[0-9]{1,3}(?:[.,][0-9]{1,2})?(?=(?:\s*-\s*[0-9]{1,3})?\s*' || dv || '(?![a-z]))');
  -- Con số đứng sau chữ nói về giá: giá 480, bớt còn 45, trả hai trăm rưởi.
  for i in 1..3 loop
    select * into s, f from private.cs_che(s, f, '\m(?:gia|tra|bot|giam|ban|tong|chuyen khoan|ck|coc|no|tien|re hon|dat hon|re|dat|mat|ship|phi|lai|them|thieu|chuyen|bao|chao|con|duoc|thanh toan|tinh|dang|day|cung|len|xuong)\M(?:\s*[:=]?\s*[a-z]+){0,3}?\s*[:=]?\s*(?<!(?:thang|ngay|nam|luc|size|loai|so|tuan|quy|tet|thu|mung|don|#)\s?)([0-9]{2,}(?:[.,][0-9]+)?)(?![0-9.,]*\s*(?:%|/|' || dv || '\M))(?![0-9])', k_tien, 1);
  end loop;
  -- Ba, bốn chữ số đọc liền nhau: bốn ba năm (435).
  select * into s, f from private.cs_che(s, f, '\m(?:mot|hai|ba|bon|nam|sau|bay|tam|chin)(?:\s+(?:khong|mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin)){2,3}\M(?!\s*' || dv || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '\m(?:vai|dam|may)\s+(?:chuc|tram)\M(?!\s*' || dv || '\M)', k_tien);
  -- Số có 3 chữ số đứng một mình, không kèm đơn vị hàng: gần như luôn là giá (465, 500).
  select * into s, f from private.cs_che(s, f, '(?<![0-9a-z.,])[0-9]{3}(?![0-9a-z]|[.,][0-9]|\s*(?:-\s*[0-9]+\s*)?' || dv || '\M)', k_tien);
  select * into s, f from private.cs_che(s, f, '\m(?:gia|tra|bot|giam|tien|no|coc|re hon|dat hon|mat|ship|phi|thieu|chuyen)\M(?:\s+[a-z]+){0,2}?\s+((?:' || sotu || '\s+)*(?:chuc|tram|muoi|ruoi)(?:\s+' || sotu || ')*|' || sotu || '\s+(?:hai|ba|bon|tu|nam|lam|sau|bay|tam|chin|ruoi))\M(?!\s*' || dv || '\M)', k_tien, 1);

  -- 7. Tên, địa chỉ của MỌI khách trong app. Bỏ dấu, viết liền, viết thường, có gạch đều nhận ra.
  g := regexp_replace(f, '[^a-z0-9]', '', 'g');
  -- Hai lượt: che hết tên nhiều chữ của mọi khách trước, rồi mới tới từng chữ, để tên ngắn của khách này không làm vỡ tên dài của khách kia.
  for r in
    select distinct lu.luot, length(x.t) as dai, x.loai, private.cs_bo_dau(normalize(x.t, NFKC)) as t, private.cs_thuong(normalize(x.t, NFKC)) as co_dau
      from public.customers cu
      cross join lateral (values ('ten', cu.name), ('ten', cu.invoice_name), ('ten', regexp_replace(coalesce(cu.other_contact, ''), '^\s*(?:fb|facebook|zalo|nick|face)\s*[:.-]?\s*', '', 'i')),
                                 ('dc', cu.delivery_place), ('dc', cu.area)) x(loai, t)
      cross join (values (1), (2)) lu(luot)
     where x.t ~ '\S'
       and exists (select 1 from regexp_split_to_table(private.cs_bo_dau(normalize(x.t, NFKC)), '[^a-z0-9]+') y where length(y) >= 2 and position(y in g) > 0)
     order by 1, 2 desc, 4
  loop
    w := regexp_split_to_array(btrim(regexp_replace(r.t, '[^a-z0-9]+', ' ', 'g')), ' ');
    if w = array[''] then continue; end if;
    if r.loai = 'dc' then
      if r.luot = 2 then continue; end if;
      -- từng đoạn giữa hai dấu phẩy, có và không có số nhà, chữ đường/ngõ/phường ở đầu
      foreach m in array regexp_split_to_array(r.t, '[,;\n]+') loop
        w := regexp_split_to_array(btrim(regexp_replace(m, '[^a-z0-9]+', ' ', 'g')), ' ');
        loop
          if cardinality(w) >= 2 and position(array_to_string(w, '') in g) > 0 then
            select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(w, '[^a-z0-9]*') || '(?![a-z0-9])', k_dc);
          end if;
          exit when cardinality(w) <= 2 or not (w[1] ~ '[0-9]' or w[1] = any (array['so','nha','duong','ngo','ngach','hem','phuong','quan','huyen','xa','thon','tp','pho','khu','ap','toa','chung','cu','p','q','cho']));
          w := w[2:];
        end loop;
      end loop;
      continue;
    end if;
    -- cả tên
    if r.luot = 1 and cardinality(w) >= 2 and position(array_to_string(w, '') in g) > 0 then
      select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(w, '[^a-z0-9]*') || '(?![a-z0-9])', k_khach);
    end if;
    -- phần tên riêng: bỏ chữ xưng hô ở đầu, bỏ các chữ chung (quán, nhà hàng, bún bò...)
    c := w;
    while cardinality(c) > 1 and c[1] = any (xung) loop c := c[2:]; end loop;
    if r.luot = 1 and cardinality(c) >= 2 and cardinality(c) < cardinality(w) and position(array_to_string(c, '') in g) > 0 then
      select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(c, '[^a-z0-9]*') || '(?![a-z0-9])', k_khach);
    end if;
    if cardinality(c) = 1 or not (c[1] = any (ho)) then
      c := array(select y from unnest(c) with ordinality z(y, n) where not (y = any (chung)) order by n);
    end if;
    if cardinality(c) >= 2 then
      if r.luot = 1 and position(array_to_string(c, '') in g) > 0 then
        select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(c, '[^a-z0-9]*') || '(?![a-z0-9])', k_khach);
      end if;
      -- hai chữ cuối (Thị Hương), và một chữ của tên đứng sau chữ xưng hô (chị Hương, cô Hiền)
      if r.luot = 1 and cardinality(c) >= 3 and position(array_to_string(c[cardinality(c) - 1:], '') in g) > 0 then
        select * into s, f from private.cs_che(s, f, '(?<![a-z0-9])' || array_to_string(c[cardinality(c) - 1:], '[^a-z0-9]*') || '(?![a-z0-9])', k_khach);
      end if;
      if r.luot = 1 then continue; end if;
      if c[1] = any (ho) then select * into s, f, nghi from private.cs_che_ten(s, f, nghi, c[cardinality(c)], r.co_dau, false, k_khach);
      elsif r.t ~ '\m(?:chi|anh|co|chu|bac|ong|ba|thim|di|cau|mo)\M' then
        foreach m in array c loop
          if not (m = any (chung)) then select * into s, f, nghi from private.cs_che_ten(s, f, nghi, m, r.co_dau, false, k_khach); end if;
        end loop;
      end if;
    elsif cardinality(c) = 1 and r.luot = 2 then
      select * into s, f, nghi from private.cs_che_ten(s, f, nghi, c[1], r.co_dau, true, k_khach);
    end if;
  end loop;

  -- 8. Còn gì đáng nghi. a = chữ thường CÓ dấu, để phân biệt "đường" với "dương", "quận" với "quán".
  a := private.cs_thuong(s);
  if f ~ '[0-9]{4,}' or f ~ '(?<![0-9])[0-9](?:[ .,-]{1,2}[0-9]){4,}' or f ~ ('\m' || chuso || '(?:[\s.,-]+' || chuso || '){3,}\M')
     or f ~ '\m(?:stk|so tai khoan|tai khoan|so dt|sdt|so dien thoai|duoi so)\M' then nghi := nghi || 'day_so'::text; end if;
  if f ~ ('(?<![0-9a-z])[0-9]{3}(?![0-9a-z])') or f ~ '\m(?:trieu|nghin|ty dong)\M' or f ~ '[0-9]\s*(?:cu|chai|loet|xi|lit|ve)\M' or a ~ '\m(?:hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|vài|mấy)\s+(?:củ|chai|lốp|vé|xị|lít|loét)\M'
     or a ~ '\m(?:trăm|ngàn|chục)\M' then nghi := nghi || 'tien'::text; end if;
  -- Giá nói tắt bằng hai chữ số, cách chữ "giá", "bán"... vài chữ: "giá em đang lấy bốn mốt", "chỗ kia để 38". Chỉ đánh dấu, không che.
  -- a = f nghĩa là cả câu viết không dấu; chữ không dấu dễ nhầm nên chỉ xét riêng loại câu đó.
  if a ~ ('(?:\m(?:giá|bán|báo|trả|lấy|nhập|mua|để|bớt|còn|lên|xuống)\M[^.,;?!\n]{0,40}(?<!ngày|mùng|mồng|thứ)\s)' || haiso || '(?!\s*' || dvdau || '\M)')
     or private.cs_bo_dau(a) ~ ('\m(?:gia|ban|bao|nhap|de|bot|len|xuong)\M[^.,;?!\n]{0,40}(?<!ngay|mung|mong|thu|luc|truoc)\s[1-9][0-9](?![0-9%]|[.,:/-][0-9]|\s*(?:phan tram|tang)|\s*' || dv || '\M)')
     or a ~ (haiso || '\s+là\s+giá\M')
     or (a = f and f ~ ('\m(?:gia|ban|bao|tra|lay|nhap|mua|de|bot|con|len|xuong)\M[^.,;?!\n]{0,40}(?<!ngay|mung|mong|thu)\s(?:hai|ba|bon|nam|sau|bay|tam|chin)\s+(?:mot|hai|ba|bon|tu|lam|nham|sau|bay|tam|chin)\M(?!\s*' || dv || '\M)'))
     then nghi := nghi || 'tien'::text; end if;
  -- Sức khỏe, tang gia, chuyện riêng: không che, chỉ nhắc người duyệt đọc kỹ.
  if a ~ ('\m(?:ốm|bệnh|nằm viện|nhập viện|trên viện|vào viện|ra viện|xuất viện|cấp cứu|phẫu thuật|ung thư|tiểu đường|huyết áp|tai biến|đột quỵ|tim mạch|tai nạn|ngộ độc|hóa trị|hoá trị|xạ trị|covid'
       || '|mang thai|mang bầu|có bầu|đang bầu(?! chọn)|bầu bí|có thai|sảy thai|ở cữ|sinh em bé|sinh con|ly hôn|ly dị|ly thân|li hôn|li dị|ngoại tình|đám tang|có tang|chịu tang|tang lễ|đám ma|qua đời|vỡ nợ|phá sản|cờ bạc|đi tù|ở tù'
       || '|trầm cảm|thoát vị|cãi nhau|đánh nhau|uống thuốc|đơn thuốc|đi khám|sốt cao|sốt xuất huyết|bị (?:mổ|sốt|đau)|(?:mới|vừa|phải|đi|sắp|ca) mổ|đau (?:bụng|lưng|chân|tay|dạ dày|răng|mắt|họng|khớp|tim))\M')
     or a ~ '\m(?:mới|vừa|sắp|đi)\s+(?:đẻ|sinh)\M(?!\s+(?:nhật|viên))'
     or a ~ '\m(?:bố|mẹ|ba|má|cha|chồng|vợ|ông|bà|con|anh|chị|em|cháu|bác|chú|cô|dì|người)\M(?:\s+[^\s.,;?!]+){0,3}\s+(?:mới|vừa)\s+mất\M(?!\s+(?:điện|công|nước|tiền|hàng|mạng|sóng|máy|xe|khách))'
     or a ~ '\m(?:bố|mẹ|ba|má|cha|chồng|vợ|ông|bà|cụ)\M(?:\s+(?:nội|ngoại|chị|anh|em|cô|chú|bác|chồng|vợ))?\s+mất\M(?=\s*(?:[.,;!?\n]|$|rồi|hôm|tuần|tháng|năm|nên))'
     or f ~ '\m(?:benh|nhap vien|cap cuu|phau thuat|tieu duong|huyet ap|tai nan|mang thai)\M'
     or (a = f and f ~ '\m(?:(?:dang|bi|moi) om|(?:dang|phai|om|dau) nam vien|ung thu|tai bien|dot quy|co bau|mang bau|co thai|ly di|ly than|dam tang|dam ma|qua doi|pha san|uong thuoc|di kham|sot cao|(?:moi|vua|sap) sinh(?!\s+(?:nhat|vien)))\M')
     or (a = f and f ~ '(?<!hop )\mly hon\M')
     then nghi := nghi || 'rieng_tu'::text; end if;
  if a ~ '\m(?:số nhà|đường|ngõ|ngách|hẻm|phường|quận|huyện|xã|thôn|ấp|tổ dân phố|khu phố|khu đô thị|kđt|chung cư|tòa|toà|căn hộ|block|lầu|tầng|thành phố|tp|phố|địa chỉ|đ/c)\M'
     or f ~ '\m(?:so nha|dia chi|phuong [0-9a-z]|quan [0-9]|q\.?\s?[0-9]|p\.?\s?[0-9]+|hem|ngach|chung cu|thanh pho|to dan pho|khu pho|d/c)\M'
     or a ~ '\m(?:duong|ngo|huyen|thon)\M' then nghi := nghi || 'dia_chi'::text; end if;
  if f ~ '\m(?:gmail|yahoo|hotmail|outlook|icloud|cham com|a cong|facebook|fb|instagram|insta|tiktok|telegram|viber|nick)\M' then nghi := nghi || 'lien_ket'::text; end if;
  -- chữ lạ: chữ cái, chữ số ngoài tiếng Việt và Latinh thường (có thể là chữ giả dạng). Biểu tượng cảm xúc, dấu câu thì bình thường.
  if regexp_replace(f, U&'[\0001-\007E\00A0-\00BF\00D7\00F7\0300-\036F\2010-\205E\20A0-\20BF\2100-\2BFF\3000-\3003\E000-\F8FF\+01F000-\+01FAFF]', '', 'g') <> '' then nghi := nghi || 'chu_la'::text; end if;

  if a ~ '\mtên\s+(?!gì|quán|khách|hàng|món|loại|này|là gì)[[:alpha:]]' then nghi := nghi || 'ten'::text; end if;
  -- tên người: xưng hô + chữ không quen thuộc; chữ viết hoa giữa câu; tên hay gặp đứng đầu câu.
  k := 1; truoc := '';
  loop
    i := regexp_instr(f, '[a-z]+', k);
    exit when i = 0;
    k := regexp_instr(f, '[a-z]+', k, 1, 1);
    tu_f := substr(f, i, k - i); tu_goc := substr(s, i, k - i);
    m := rtrim(substr(f, 1, i - 1));
    if left(tu_goc, 1) <> left(private.cs_thuong(tu_goc), 1) and length(tu_f) >= 2
       and not (tu_f = any (array['ok','kg','sdt','zalo','tet','uc','my','nhat','han','noel','vip','facebook','fb','stk','ck','ship','cod','tphcm','a','c','e'])) then
      if m <> '' and right(m, 1) !~ '[.!?:;"“”(\n-]' and substr(f, length(m) + 1, i - 1 - length(m)) !~ '\n'
         and not (tu_goc = upper(tu_goc) and s !~ '[a-z]') then
        nghi := nghi || 'ten'::text;
      elsif private.cs_thuong(tu_goc) = any (array['lan','hoa','hương','hà','hằng','hạnh','hiền','hồng','huệ','hùng','hưng','huy','khánh','kiên','lâm','liên','linh','loan','long','ly','mai','minh','my','nam','nga','ngân','ngọc','nhung','oanh','phong','phúc','phương','quân','quang','quỳnh','sơn','tâm','thảo','thu','thủy','thúy','thanh','thắng','tiến','toàn','trang','trung','tú','tuấn','tùng','tuyết','vân','việt','vinh','xuân','yến','đức','dũng','duy','giang','cường','bình','an','anh','bảo','châu','chi','dung','đạt','hải','hiếu','hoàng'])
         and substr(f, k) !~ '^\s*(?:em|anh|chi|co|chu|bac|khach|minh|ben|quan|nha)\M' and tu_f <> 'anh' and tu_f <> 'chi' and tu_f <> 'an' and tu_f <> 'bao' and tu_f <> 'mai' then
        nghi := nghi || 'ten'::text;
      end if;
    end if;
    if (truoc = any (array['chị','anh','cô','chú','bác','ông','bà','thím','dì','cậu','mợ'])
        or (truoc = any (array['chi','bac','ong','thim','c','a']) )) and substr(f, i - 1, 1) in (' ', '.')
       and length(tu_f) >= 2 and not (tu_f = any (array['oi','a','ay','nay','kia','do','em','noi','bao','hoi','muon','can','lay','dat','mua','thay','co','khong','ko','k','kg','chua','se','dang','da','con','de','cho','ve','di',
         'xem','thich','che','ban','hop','o','la','cung','rat','hoi','van','goi','nhan','tra','sang','qua','chu','hang','bep','gai','trai','minh','nha','quan','ben','tam','het','dung','duoc','bi','nhe','nha','tu','moi','hay','thi','ma','nen','vi','neu','khi','luc','ngay','mai','hom',
         'chi','anh','toi','trua','chieu','khen','keu','than','phan','nan','doi','so','biet','nghi','tinh','tiep','lam','mo','dong','nghe','may','bat','tat','ra','vao','len','xuong','lai','roi','xong','vua','du','gui','cam','chac','suy','phai','nho','dan','hen','giup','lo','yen','quen','quay','quyet','thu','an','nau','nuong','uong','ngoi','gap','giao','nhap','tru','chot','them','bot','giam','chon','xin','ca','hai','ba','ruot','ho','em','moi','cu','kho','de','do','vui','tuoi','gia','ket','thay','tin','cong','doc','khach','cap','tham','khao'])) then
      nghi := nghi || 'ten'::text;
    end if;
    truoc := private.cs_thuong(tu_goc);
    exit when k > length(f);
  end loop;
  nghi := array(select distinct x from unnest(nghi) x order by x);

  -- 9. Đổi ký tự riêng về chữ.
  s := replace(s, U&'\E01B', ' ');
  s := translate(s, U&'\E010\E011\E012\E013\E014\E015\E016\E017\E018\E019\E01A', '0123456789/');
  s := replace(replace(replace(replace(s, k_dt, '[số điện thoại]'), k_so, '[dãy số]'), k_tien, '[số tiền]'), k_mail, '[email]');
  loc := btrim(replace(replace(replace(s, k_link, '[liên kết]'), k_khach, '[khách]'), k_dc, '[địa chỉ]'));
end $$;

revoke all on function private.cs_thuong(text), private.cs_bo_dau(text), private.cs_che(text, text, text, text, integer), private.cs_giu(text, text, text, integer),
  private.cs_che_ten(text, text, text[], text, text, boolean, text), private.cs_loc(text)
  from public, anon, authenticated;
comment on function private.cs_loc(text) is 'Lọc lời khách trước khi cho trợ lý (Claude) đọc: che số điện thoại, tiền, email, link, tên và địa chỉ của mọi khách trong app; nghi = lý do còn đáng nghi. Không bắt được hết.';
