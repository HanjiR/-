-- 4. Quay lại luật cũ
select thu.ok('quay_lai.sql: mọi luật, hàm, quyền về y như trước migration', not exists (select 1 from thu.chup_cu a full join thu.chup() b using (loai, ten) where a.nd is distinct from b.nd));
select thu.ok('quay_lai.sql: từng người đọc được y như cũ', thu.khac() = 0);
select thu.ok('gặp một luật lạ: migration dừng, nêu đúng bảng, không đổi luật nào', :'chot' = '1');
select case when dat then 'ĐẠT   ' else 'TRƯỢT ' end || ten || case when not dat and coalesce(them, '') <> '' then ' [' || them || ']' else '' end from thu.kq order by n;
select 'TỔNG: đạt ' || count(*) filter (where dat) || ', trượt ' || count(*) filter (where not dat) from thu.kq;
