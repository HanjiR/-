-- HH86 Food — Giá thực khi Sửa ghi sai (cách 1, chủ DUYỆT 24/12/2026; lỗi 1 Codex soát 7334225..7fe4cc7; docs/cong-no-ncc.md mục cuối).
-- CHỈ chạy trên cơ sở dữ liệu thử có dữ liệu giả. Chạy trong một giao dịch và ROLLBACK ở cuối, không để lại dữ liệu.
-- Không dùng bảng hay hàm nào của phần kho: chạy được cả khi chưa có các file kho.

begin;
set local jit = off;   -- chỉ để chạy nhanh

create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated, anon;
grant insert, select on t.results to authenticated, anon;
grant usage on sequence t.results_n_seq to authenticated, anon;

create function t.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  if uid is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
end $$;
create function t.as_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
create function t.ok(name text, cond boolean, detail text default null) returns void language sql as $$
  insert into t.results (name, ok, detail) values (name, coalesce(cond, false), detail)
$$;
create function t.blocked(name text, stmt text) returns void language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  perform t.ok(name, n = 0, 'không lỗi, ' || n || ' dòng bị ảnh hưởng');
exception when others then
  perform t.ok(name, true, sqlerrm);
end $$;
-- Bị chặn với đúng mã lỗi.
create function t.blocked_with(name text, code text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, false, 'không lỗi');
exception when others then
  perform t.ok(name, sqlerrm like '%' || code || '%', sqlerrm);
end $$;
create function t.runs(name text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(name, true);
exception when others then
  perform t.ok(name, false, sqlerrm);
end $$;
-- Kiểm một câu hỏi đúng/sai viết dạng chữ: lỗi (ví dụ cột, hàm chưa có trên mã cũ) thì tính là KHÔNG ĐẠT, chạy tiếp mục sau.
create function t.chk(name text, q text) returns void language plpgsql as $$
declare r boolean;
begin
  execute 'select (' || q || ')' into r;
  perform t.ok(name, r);
exception when others then
  perform t.ok(name, false, sqlerrm);
end $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'chu@vidu.test'), ('00000000-0000-0000-0000-00000000000c', 'banhang.a@vidu.test');
insert into public.profiles (id, full_name, role) values ('00000000-0000-0000-0000-00000000000a', 'Chủ (giả)', 'owner'), ('00000000-0000-0000-0000-00000000000c', 'Bán hàng A (giả)', 'sales');
\set O '''00000000-0000-0000-0000-00000000000a'''
\set A '''00000000-0000-0000-0000-00000000000c'''
insert into public.products (sku, name, base_unit) values ('T-A', 'Chả giả A', 'kg'), ('T-B', 'Chả giả B', 'kg');
insert into public.customer_groups (code, name, default_cycle_days, default_pay_days) values ('t_rest', 'Nhà hàng', 7, 7);
insert into public.customers (id, code, name, group_code, owner_id, phone, status, surcharge_bp) values
  ('10000000-0000-0000-0000-000000000001', 'T-01', 'Khách giả 1', 't_rest', :A, '0900 000 001', 'active', 0),
  ('10000000-0000-0000-0000-000000000002', 'T-02', 'Khách giả 2 (thu thêm 10%)', 't_rest', :A, '0900 000 002', 'active', 1000);

-- Đơn n là 2…n; dòng k của đơn n là 3…n*10+k. Mỗi đơn đã giao; chiết khấu và khách (1: không thu thêm, 2: thu thêm 10%) tùy chọn.
create function t.d(n integer) returns uuid language sql immutable as $$ select ('20000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.l(n integer) returns uuid language sql immutable as $$ select ('30000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.don(n integer, qs numeric[], ps bigint[], disc bigint default 0, kh integer default 1) returns void language plpgsql as $$
begin
  insert into public.orders (id, customer_id, status, delivery_on, discount_total) values (t.d(n), ('10000000-0000-0000-0000-00000000000' || kh)::uuid, 'draft', private.vn_today(), disc);
  for i in 1 .. array_length(qs, 1) loop
    insert into public.order_lines (id, order_id, sku, qty_ordered, unit_price, price_source) values (t.l(n * 10 + i), t.d(n), 'T-A', qs[i], ps[i], 'manual');
  end loop;
  update public.orders set status = 'confirmed' where id = t.d(n);
  update public.orders set status = 'delivered' where id = t.d(n);
end $$;
-- Một lần gửi: các dòng [dòng đơn, loại, sản phẩm, đơn giá, số lượng], theo đúng thứ tự gửi. Mỗi lần gọi là một lần gửi riêng: giờ ghi do
-- máy chủ lấy theo giao dịch, còn bộ thử chạy trong một giao dịch, nên lùi giờ của các lần trước để không bị coi là cùng lần gửi.
create function t.gui(x jsonb, st text default 'approved') returns void language plpgsql as $$
begin
  perform t.tach();
  insert into public.order_adjustments (order_line_id, kind, sku, unit_price, qty_change, goods_change, reason, status)
    select t.l((e->>0)::int), e->>1, e->>2, (e->>3)::bigint, (e->>4)::numeric, (e->>5)::bigint, 'Giả', st from jsonb_array_elements(x) with ordinality y(e, i) order by i;
end $$;
create sequence t.lan;
create function t.tach() returns void language plpgsql security definer as $$
declare k bigint;
begin
  k := nextval('t.lan');
  set local session_replication_role = replica;
  update public.order_adjustments set created_at = now() - interval '10 days' + k * interval '1 second' where created_at = now();
  set local session_replication_role = origin;
end $$;
create function t.duyet(n integer) returns void language sql as $$
  update public.order_adjustments a set status = 'approved' from public.order_lines l where l.id = a.order_line_id and l.order_id = t.d(n) and a.status = 'pending' $$;
-- Tiền hàng, thu thêm của đơn theo máy chủ, và phiếu có khớp không: tổng dòng = tiền hàng; giá + đổi giá − chiết khấu + làm tròn = tiền hàng.
create function t.tien(n integer) returns bigint language sql security definer as $$ select goods_total + coalesce((select sum(a.goods_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
  where l.order_id = o.id and a.status = 'approved'), 0)::bigint from public.orders o where o.id = t.d(n) $$;
create function t.thu(n integer) returns bigint language sql security definer as $$ select surcharge_total + coalesce((select sum(a.surcharge_change) from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id
  where l.order_id = o.id and a.status = 'approved'), 0)::bigint from public.orders o where o.id = t.d(n) $$;
create function t.phieu_ok(n integer, lt integer default 5) returns boolean language sql as $$
  select (p->>'lines_match')::boolean and (select coalesce(sum((e->>'gross')::bigint), 0) from json_array_elements(p->'lines') e) + (p->>'price_change')::bigint - (p->>'discount_applied')::bigint
         + (p->>'rounding')::bigint + (p->>'bears_goods')::bigint = (p->>'goods')::bigint and (p->>'goods')::bigint = t.tien(n) and (p->>'surcharge')::bigint = t.thu(n) and abs((p->>'rounding')::bigint) <= lt and (p->>'discount_applied')::bigint >= 0
    from public.hh86_phieu(t.d(n)) p $$;
-- Số còn của một mức giá theo các dòng đã ghi (tính độc lập với hàm của máy chủ).
create function t.con(line integer, s text, p bigint) returns numeric language sql security definer as $$
  select coalesce((select qty_ordered from public.order_lines where id = t.l(line) and sku = s and unit_price = p), 0)
       + coalesce((select sum(qty_change) from public.order_adjustments where order_line_id = t.l(line) and sku = s and unit_price = p and status = 'approved'), 0) $$;
grant execute on all functions in schema t to authenticated, anon;
select t.as_user(:O);

-- 1. Ca Codex nêu: hai dòng, mỗi dòng giao nhầm 1 kg sang T-B giá 450.000, chiết khấu 400.000 cả đơn --------------------------------
do $$ begin
  perform t.don(1, array[5, 5], array[400000, 400000]::bigint[], 400000);
  perform t.gui('[[11,"wrong_item",null,null,-1],[11,"wrong_item","T-B",450000,1],[12,"wrong_item",null,null,-1],[12,"wrong_item","T-B",450000,1]]');
end $$;
select t.tien(1) as g1 \gset
select t.gui('[[11,"entry_fix","T-B",450000,-0.5],[12,"entry_fix","T-B",450000,0.5]]');
select t.ok('01 Chuyển 0,5 kg giữa hai dòng: tiền khách không đổi', t.tien(1) = :g1, t.tien(1) || ' so với ' || :g1);
select t.gui('[[12,"entry_fix","T-B",450000,-0.5],[11,"entry_fix","T-B",450000,0.5]]');
select t.ok('02 Chuyển ngược lại: tiền khách không đổi', t.tien(1) = :g1, t.tien(1) || ' so với ' || :g1);
select t.gui('[[11,"entry_fix","T-B",450000,0.5]]');
select t.ok('03 Thêm 0,5 kg hàng giao nhầm: đúng 225.000, không trừ chiết khấu', t.tien(1) = :g1 + 225000, t.tien(1)::text);
select t.gui('[[11,"entry_fix","T-B",450000,-0.5]]');
select t.ok('04 Bớt lại 0,5 kg: về đúng số cũ', t.tien(1) = :g1, t.tien(1)::text);
select t.gui('[[11,"entry_fix","T-A",400000,0.5]]');
select t.ok('05 Thêm 0,5 kg hàng gốc: vẫn trừ chiết khấu như trước (200.000 − 20.000)', t.tien(1) = :g1 + 180000, t.tien(1)::text);
select t.gui('[[11,"entry_fix","T-A",400000,-0.5]]');
select t.ok('06 Bớt lại hàng gốc: về đúng số cũ', t.tien(1) = :g1, t.tien(1)::text);
select t.ok('07 Phiếu của đơn khớp, làm tròn không quá 5 đồng', t.phieu_ok(1));

-- 2. Số lẻ, thêm bớt nhiều lần, mức về 0 rồi thêm lại; có và không chiết khấu, thu thêm; hàng gốc và hàng giao nhầm --------------------------
do $$
declare
  n int := 10; dsc bigint; kh int; hang text; g bigint; s bigint; lech int; q numeric; buoc numeric[]; b numeric; tr text;
begin
  foreach dsc in array array[0, 33333]::bigint[] loop for kh in 1 .. 2 loop foreach hang in array array['gốc', 'giao nhầm'] loop
    n := n + 1; tr := format('%s, chiết khấu %s, %s', hang, dsc, case kh when 1 then 'không thu thêm' else 'thu thêm 10%' end);
    perform t.don(n, array[3.333, 2], array[100001, 77777]::bigint[], dsc, kh);
    if hang = 'giao nhầm' then perform t.gui(format('[[%s1,"wrong_item",null,null,-1.275],[%s1,"wrong_item","T-B",45001,1.275]]', n, n)::jsonb); end if;
    g := t.tien(n); s := t.thu(n); lech := 0;
    q := case hang when 'gốc' then 3.333 else 1.275 end;
    foreach b in array array[0.333, 1.001, 0.5, 7.777] loop
      perform t.gui(format('[[%s1,"entry_fix","%s",%s,%s]]', n, case hang when 'gốc' then 'T-A' else 'T-B' end, case hang when 'gốc' then 100001 else 45001 end, b)::jsonb);
      perform t.gui(format('[[%s1,"entry_fix","%s",%s,%s]]', n, case hang when 'gốc' then 'T-A' else 'T-B' end, case hang when 'gốc' then 100001 else 45001 end, -b)::jsonb);
      if t.tien(n) <> g or t.thu(n) <> s then lech := lech + 1; end if;
    end loop;
    perform t.ok('10 Thêm rồi bớt, bốn lần số lẻ, về đúng số cũ (' || tr || ')', lech = 0, lech || ' lần lệch');
    foreach b in array array[0.333, 1.001, 0.5, q] loop
      perform t.gui(format('[[%s1,"entry_fix","%s",%s,%s]]', n, case hang when 'gốc' then 'T-A' else 'T-B' end, case hang when 'gốc' then 100001 else 45001 end, -b)::jsonb);
      perform t.gui(format('[[%s1,"entry_fix","%s",%s,%s]]', n, case hang when 'gốc' then 'T-A' else 'T-B' end, case hang when 'gốc' then 100001 else 45001 end, b)::jsonb);
      if t.tien(n) <> g or t.thu(n) <> s then lech := lech + 1; end if;
    end loop;
    perform t.ok('11 Bớt rồi thêm, kể cả bớt hết về 0, về đúng số cũ (' || tr || ')', lech = 0, lech || ' lần lệch');
    -- Đi vòng: thêm hai lần rồi bớt hai lần với số khác nhau.
    foreach b in array array[0.7, 0.45, -1, -0.15] loop
      perform t.gui(format('[[%s1,"entry_fix","%s",%s,%s]]', n, case hang when 'gốc' then 'T-A' else 'T-B' end, case hang when 'gốc' then 100001 else 45001 end, b)::jsonb);
    end loop;
    perform t.ok('12 Đi vòng +0,7 +0,45 −1 −0,15 về đúng số cũ, phiếu khớp (' || tr || ')', t.tien(n) = g and t.thu(n) = s and t.phieu_ok(n), t.tien(n) || ' so với ' || g);
  end loop; end loop; end loop;
end $$;

-- 3. Hai dòng cùng đơn giá mà giá thực khác nhau (một dòng đã giảm giá): chuyển qua lại không đổi tiền ---------------------------------------
select t.don(30, array[4, 4], array[100000, 100000]::bigint[], 80000);
select t.gui('[[301,"price_change",null,null,null,-60001]]');
select t.tien(30) as g30 \gset
select t.gui('[[301,"entry_fix","T-A",100000,-1.5],[302,"entry_fix","T-A",100000,1.5]]');
select t.ok('20 Chuyển 1,5 kg từ dòng đã giảm giá sang dòng kia: tiền không đổi, phiếu khớp', t.tien(30) = :g30 and t.phieu_ok(30), t.tien(30) || ' so với ' || :g30);
select t.ok('21 Phiếu vẫn ghi đủ phần đã giảm giá 60.001', (public.hh86_phieu(t.d(30))->>'price_change')::bigint = -60001, public.hh86_phieu(t.d(30))->>'price_change');
select t.gui('[[302,"entry_fix","T-A",100000,-1.5],[301,"entry_fix","T-A",100000,1.5]]');
select t.ok('22 Chuyển ngược lại: tiền không đổi, phiếu khớp', t.tien(30) = :g30 and t.phieu_ok(30), t.tien(30)::text);
select t.gui('[[301,"entry_fix","T-A",100000,-4],[302,"entry_fix","T-A",100000,4]]');
select t.ok('23 Chuyển hết cả dòng: tiền không đổi, phiếu khớp', t.tien(30) = :g30 and t.phieu_ok(30), t.tien(30)::text);
select t.gui('[[302,"entry_fix","T-A",100000,-3.333],[301,"entry_fix","T-A",100000,3.333]]');
select t.ok('24 Chuyển lại số lẻ vào dòng đang 0: tiền không đổi, phiếu khớp', t.tien(30) = :g30 and t.phieu_ok(30), t.tien(30)::text);
-- Vừa chuyển vừa tăng tổng: bớt 1 kg dòng 1, thêm 1,5 kg dòng 2. 1 kg là chuyển (bằng tiền bớt), 0,5 kg theo giá thực của dòng 2.
select t.don(31, array[4, 4], array[100000, 100000]::bigint[], 80000);
select t.gui('[[311,"entry_fix","T-A",100000,-1],[312,"entry_fix","T-A",100000,1.5]]');
select t.ok('25 Vừa chuyển 1 kg vừa thêm 0,5 kg: tiền tăng đúng 45.000', t.tien(31) = 720000 + 45000 and t.phieu_ok(31), t.tien(31)::text);
-- Hai lần gửi khác nhau thì không phải chuyển: mỗi phần theo giá thực của dòng mình.
select t.don(32, array[4, 4], array[100000, 100000]::bigint[]);
select t.gui('[[321,"price_change",null,null,null,-40000]]');
select t.gui('[[321,"entry_fix","T-A",100000,-1]]');
select t.gui('[[322,"entry_fix","T-A",100000,1]]');
select t.ok('26 Hai lần gửi riêng: bớt 90.000 ở dòng 1, thêm 100.000 ở dòng 2', t.tien(32) = 760000 - 90000 + 100000, t.tien(32)::text);

-- 4. Đã giảm giá rồi mới thêm kg: phần thêm theo giá đã giảm -----------------------------------------------------------------------------
select t.don(40, array[10], array[100000]::bigint[]);
select t.gui('[[401,"price_change",null,null,null,-50000]]');
select t.gui('[[401,"entry_fix","T-A",100000,2]]');
select t.ok('30 10 kg × 100.000, giảm 50.000 còn 950.000; thêm 2 kg: thêm 190.000, thành 1.140.000', t.tien(40) = 1140000 and t.phieu_ok(40), t.tien(40)::text);
select t.gui('[[401,"entry_fix","T-A",100000,-2]]');
select t.ok('31 Bớt lại 2 kg: về đúng 950.000, phần giảm giá trên phiếu về đúng 50.000', t.tien(40) = 950000 and (public.hh86_phieu(t.d(40))->>'price_change')::bigint = -50000, t.tien(40)::text);

-- 5. Đề nghị của bán hàng, chủ duyệt muộn khi mức giá đã đổi ------------------------------------------------------------------------------
select t.don(50, array[10, 10], array[100000, 100000]::bigint[], 0, 2);
select t.as_user(:A);
select t.gui('[[501,"entry_fix","T-A",100000,2]]', 'pending');
select t.ok('40 Lúc gửi: phần thêm chờ duyệt ghi 200.000', (select goods_change = 200000 and status = 'pending' from public.order_adjustments where order_line_id = t.l(501)));
select t.as_user(:O);
select t.gui('[[501,"price_change",null,null,null,-50000]]');
select t.duyet(50);
select t.ok('41 Lúc duyệt: tính lại theo giá thực mới, thành 190.000, thu thêm 19.000',
  (select goods_change = 190000 and surcharge_change = 19000 from public.order_adjustments where order_line_id = t.l(501) and kind = 'entry_fix'), t.tien(50)::text);
select t.ok('42 Tiền đơn sau duyệt đúng 2.140.000, phiếu khớp', t.tien(50) = 2140000 and t.thu(50) = 214000 and t.phieu_ok(50), t.tien(50)::text);
select t.tien(50) as g50 \gset
-- Đề nghị chuyển kg, duyệt muộn sau khi dòng cho đi được giảm giá; ép máy chủ duyệt phần thêm TRƯỚC phần bớt (theo mã dòng), như có thể xảy ra ở bảng lớn.
select t.as_user(:A);
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, reason, status) values
  ('f0000000-0000-0000-0000-000000000009', t.l(501), 'entry_fix', 'T-A', 100000, -3, 'Giả', 'pending'), ('f0000000-0000-0000-0000-000000000001', t.l(502), 'entry_fix', 'T-A', 100000, 3, 'Giả', 'pending');
select t.as_user(:O);
select t.as_admin();
select t.tach();
select t.as_user(:O);
select t.gui('[[501,"price_change",null,null,null,-30000]]');
set local enable_seqscan = off; set local enable_bitmapscan = off;
update public.order_adjustments set status = 'approved' where id in ('f0000000-0000-0000-0000-000000000009', 'f0000000-0000-0000-0000-000000000001');
set local enable_seqscan = on; set local enable_bitmapscan = on;
select t.ok('43 Đúng là phần thêm được duyệt trước phần bớt', (select a.approved_at < b.approved_at from public.order_adjustments a, public.order_adjustments b
  where a.id = 'f0000000-0000-0000-0000-000000000001' and b.id = 'f0000000-0000-0000-0000-000000000009'));
select t.ok('44 Duyệt muộn một lần chuyển kg: tiền khách không đổi, thu thêm không đổi, phiếu khớp', t.tien(50) = :g50 - 30000 and t.thu(50) = (:g50 - 30000) / 10 and t.phieu_ok(50), t.tien(50) || ' so với ' || (:g50 - 30000));

-- 6. Dòng đã lệch từ trước (ghi theo cách cũ): số cũ giữ nguyên, sửa tiếp không lệch thêm ---------------------------------------------------
select t.don(60, array[5], array[400000]::bigint[], 200000);
select t.gui('[[601,"wrong_item",null,null,-1],[601,"wrong_item","T-B",450000,1]]');
select t.as_admin();
set local session_replication_role = replica;
insert into public.order_adjustments (id, order_line_id, kind, sku, unit_price, qty_change, goods_change, surcharge_change, reason, status, approved_by, approved_at, created_at, created_by)
  values ('f1000000-0000-0000-0000-000000000001', t.l(601), 'entry_fix', 'T-B', 450000, 0.5, 202500, 0, 'Giả, ghi theo cách cũ', 'approved', :O, clock_timestamp(), clock_timestamp() - interval '1 hour', :O);
set local session_replication_role = origin;
select t.as_user(:O);
select t.tien(60) as g60 \gset
select t.gui('[[601,"entry_fix","T-B",450000,0.7]]');
select t.gui('[[601,"entry_fix","T-B",450000,-0.7]]');
select t.ok('50 Dòng đã lệch: thêm rồi bớt về đúng số đang có, không lệch thêm', t.tien(60) = :g60 and t.phieu_ok(60), t.tien(60) || ' so với ' || :g60);
select t.gui('[[601,"entry_fix","T-B",450000,-0.7]]');
select t.gui('[[601,"entry_fix","T-B",450000,0.7]]');
select t.ok('51 Dòng đã lệch: bớt rồi thêm về đúng số đang có', t.tien(60) = :g60, t.tien(60)::text);
select t.ok('52 Số tiền của dòng ghi theo cách cũ giữ nguyên 202.500', (select goods_change = 202500 from public.order_adjustments where id = 'f1000000-0000-0000-0000-000000000001'));

-- 7. Việc không thuộc Sửa ghi sai: tiền như trước ------------------------------------------------------------------------------------------
select t.don(70, array[5], array[400000]::bigint[], 200000);
select t.gui('[[701,"return",null,null,-1]]');
select t.ok('60 Trả hàng 1 kg: bớt 360.000 như trước', t.tien(70) = 1440000, t.tien(70)::text);
select t.gui('[[701,"wrong_item",null,null,-1],[701,"wrong_item","T-B",450000,1]]');
select t.ok('61 Giao nhầm: phần nhận vẫn tính đủ đơn giá 450.000', t.tien(70) = 1440000 - 360000 + 450000, t.tien(70)::text);
select t.gui('[[701,"entry_fix","T-B",450000,-1],[701,"entry_fix","T-B",300000,1]]');
select t.ok('62 Sửa ghi sai sang mức giá chưa từng có: đơn giá trừ chiết khấu của dòng như trước (270.000)', t.tien(70) = 1530000 - 450000 + 270000, t.tien(70)::text);
select t.chk('63 Người thường không gọi được ba hàm mới', $q$not has_function_privilege('authenticated', 'private.level_add(numeric, bigint, numeric, bigint, numeric)', 'execute')
  and not has_function_privilege('authenticated', 'private.fix_pool(public.order_adjustments)', 'execute') and not has_function_privilege('anon', 'private.phieu_replay(uuid)', 'execute')$q$);

-- 8. Đơn tự sinh (hạt giống cố định): 60 đơn, mỗi đơn 8 bước. Bước chuyển: tiền đơn không đổi. Bước thêm hoặc bớt: làm ngược lại ngay thì về đúng số cũ.
-- Giá và số kg lẻ tới từng gam nên phần làm tròn trên phiếu cộng dồn qua nhiều lần chuyển; tiền phải thu không lệch.
-- Vẫn là chủ nhưng không đổi vai của cơ sở dữ liệu, để không phải lọc quyền trên từng dòng (chạy nhanh hơn nhiều lần).
select t.as_admin();
select set_config('request.jwt.claim.sub', :O, true);
do $$
declare
  n int; dsc bigint; b int; i int; j int; h text; p bigint; q numeric; co numeric; g bigint; s bigint; lech_c int := 0; lech_t int := 0; phieu int := 0; nc int := 0; nt int := 0; am int := 0; r numeric; vd text;
begin
  perform setseed(0.241224);
  for n in 101 .. 160 loop
    -- Bảng vừa đầy lên trong cùng giao dịch: đo lại để máy chủ chọn đường đọc hợp lý (chỉ để chạy nhanh).
    if n % 20 = 1 then analyze public.orders, public.order_lines, public.order_adjustments, public.receivables, public.audit_log; end if;
    p := (30001 + floor(random() * 400000))::bigint; dsc := case when random() < 0.7 then floor(random() * p * 2) else 0 end;
    perform t.don(n, array[1 + floor(random() * 5000) / 1000, 1 + floor(random() * 5000) / 1000]::numeric[], array[p, case when random() < 0.7 then p else p + 1000 end]::bigint[], dsc, 1 + floor(random() * 2)::int);
    perform t.gui(format('[[%s1,"wrong_item",null,null,-0.5],[%s1,"wrong_item","T-B",45001,0.5],[%s2,"wrong_item",null,null,-0.725],[%s2,"wrong_item","T-B",45001,0.725]]', n, n, n, n)::jsonb);
    for b in 1 .. 8 loop
      i := 1 + floor(random() * 2); j := 3 - i; h := case when random() < 0.6 then 'T-B' else 'T-A' end;
      p := case h when 'T-B' then 45001 else (select unit_price from public.order_lines where id = t.l(n * 10 + i)) end;
      co := t.con(n * 10 + i, h, p); g := t.tien(n); s := t.thu(n); r := random();
      if r < 0.15 and co > 0 and h = 'T-A' and (select count(*) from (select 1 from public.order_adjustments a where a.order_line_id = t.l(n * 10 + i) and a.sku = 'T-B' group by a.unit_price having sum(a.qty_change) > 0) z) = 0 then
        perform t.gui(format('[[%s,"price_change",null,null,null,%s]]', n * 10 + i, -floor(random() * 5000))::jsonb);
      elsif r < 0.6 and co > 0 and (h = 'T-B' or (select unit_price from public.order_lines where id = t.l(n * 10 + j)) = p) then
        q := case when random() < 0.25 then co else greatest(round((random() * co)::numeric, 3), 0.001) end;
        perform t.gui(format('[[%s,"entry_fix","%s",%s,%s],[%s,"entry_fix","%s",%s,%s]]', n * 10 + i, h, p, -q, n * 10 + j, h, p, q)::jsonb);
        nc := nc + 1; if t.tien(n) <> g or t.thu(n) <> s then lech_c := lech_c + 1; vd := coalesce(vd, format('chuyển, đơn %s bước %s: %s thành %s', n, b, g, t.tien(n))); end if;
      else
        q := case when random() < 0.5 and co > 0 then -greatest(round((random() * co)::numeric, 3), 0.001) else 0.001 + floor(random() * 3000) / 1000 end;
        perform t.gui(format('[[%s,"entry_fix","%s",%s,%s]]', n * 10 + i, h, p, q)::jsonb);
        if (t.tien(n) - g) * q < 0 then am := am + 1; end if;
        if not t.phieu_ok(n, 10) then phieu := phieu + 1; vd := coalesce(vd, format('phiếu giữa bước, đơn %s bước %s: %s', n, b, public.hh86_phieu(t.d(n)))); end if;
        perform t.gui(format('[[%s,"entry_fix","%s",%s,%s]]', n * 10 + i, h, p, -q)::jsonb);
        nt := nt + 1; if t.tien(n) <> g or t.thu(n) <> s then lech_t := lech_t + 1; vd := coalesce(vd, format('thêm bớt, đơn %s bước %s (%s): %s thành %s', n, b, q, g, t.tien(n))); end if;
      end if;
      if not t.phieu_ok(n, 10) then phieu := phieu + 1; vd := coalesce(vd, format('phiếu, đơn %s bước %s: %s', n, b, public.hh86_phieu(t.d(n)))); end if;
    end loop;
  end loop;
  perform t.ok(format('70 %s lần chuyển kg giữa hai dòng: tiền khách không đổi lần nào', nc), lech_c = 0 and nc > 150, lech_c || ' lần lệch; ' || coalesce(vd, ''));
  perform t.ok(format('71 %s lần thêm bớt rồi làm ngược lại: về đúng số cũ', nt), lech_t = 0 and nt > 150, lech_t || ' lần lệch; ' || coalesce(vd, ''));
  perform t.ok('72 Mọi phiếu khớp, làm tròn không quá 10 đồng', phieu = 0, phieu || ' phiếu; ' || coalesce(vd, ''));
  perform t.ok('73 Thêm không làm giảm tiền, bớt không làm tăng tiền', am = 0, am::text);
end $$;
select t.as_admin();

-- Kết quả -----------------------------------------------------------------------------------
\pset pager off
select n, case when ok then 'ĐẠT' else 'KHÔNG ĐẠT' end as ket_qua, name, detail from t.results order by n;
select count(*) filter (where ok) as dat, count(*) filter (where not ok) as khong_dat from t.results;

rollback;
