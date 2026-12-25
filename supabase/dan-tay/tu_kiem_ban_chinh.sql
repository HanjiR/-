-- CHỈ DÀNH CHO BẢN CHÍNH (project "HH86 chính thức", dữ liệu thật). Thêm hàm máy chủ tự kiểm số liệu (chủ duyệt lên bản chính 23/12/2026).
-- Cách làm: chép NGUYÊN tệp này, dán vào SQL Editor của project "HH86 chính thức" (một tab mới, còn trống), bấm Run một lần.
-- Tệp chỉ thêm MỘT hàm chỉ đọc và một dòng trong sổ migration. Không đổi bảng, không sửa hay xóa dữ liệu nào.
-- Nhầm máy chủ, chạy lần hai, hoặc có lỗi giữa chừng: tự dừng, không đổi gì.
begin;
set local lock_timeout = '10s';
do $kiem_truoc$
declare
  ma_ban_thu   constant text := '7709921036448056681';   -- mã máy chủ của bản thử, cùng số với supabase/nhap-so/xoa_ban_thu.sql
  ma_ban_chinh constant text := '7720368535670470033';   -- mã máy chủ của bản chính
  ma_day       text := (select system_identifier::text from pg_control_system());
begin
  if ma_day is distinct from ma_ban_chinh then
    raise exception 'HH86_DAN_KHONG_PHAI_BAN_CHINH: máy chủ này không phải BẢN CHÍNH%. Đã dừng, chưa đổi gì.',
      case when ma_day = ma_ban_thu then ', ĐÂY LÀ BẢN THỬ' else '' end;
  end if;
  if current_user <> 'postgres' then
    raise exception 'HH86_DAN_SAI_VAI: hãy chọn vai "postgres" trong SQL Editor rồi chạy lại. Đã dừng, chưa đổi gì.';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'hh86_tu_kiem') then
    raise exception 'HH86_DAN_DA_CO: hàm tự kiểm đã có sẵn, không cần chạy lại. Đã dừng, chưa đổi gì.';
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is null then
    raise exception 'HH86_DAN_KHONG_CO_SO: không thấy sổ migration. Đã dừng, chưa đổi gì.';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223100000') then
    raise exception 'HH86_DAN_SO_DA_GHI: sổ migration đã có 20261223100000 mà chưa có hàm. Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261222600000') then
    raise exception 'HH86_DAN_THIEU_BAN_TRUOC: chưa có migration ngay trước (20261222600000). Đã dừng, chưa đổi gì, báo lại để xem.';
  end if;
end $kiem_truoc$;

-- >>> Từ đây tới dấu <<< giống từng chữ supabase/migrations/20261223100000_tu_kiem.sql (trừ phần ghi chú đầu tệp đó). KHÔNG sửa tay.
create function public.hh86_tu_kiem() returns jsonb
language plpgsql stable security definer
set search_path = ''
set row_security = off   -- nếu quyền theo dòng che bớt dữ liệu thì báo lỗi ("không kiểm được"), không đếm thiếu rồi báo đạt
set jit = off              -- biên dịch câu lệnh lâu hơn chạy câu lệnh: tắt thì nhanh hơn gấp đôi
as $$
declare
  dieu text[] := array['A1', 'A2', 'A4', 'A5', 'A8', 'A11', 'A12', 'LAI'];
  loi  jsonb := '{}';
  ma   text;
  n    bigint;
  n2   bigint;
  thieu bigint;   -- số chỗ thiếu nhật ký để kiểm
  n3   bigint;
  a    record;
  bg   record;
  doi_roi text[] := array['status', 'delivered_at', 'delivered_by', 'delivery_date_reason', 'goods_total', 'surcharge_total', 'grand_total', 'shipping_cost',
                          'cancel_reason', 'cancel_reason_code', 'cancel_kind', 'cancelled_at', 'cancelled_by'];
  no_doi text[] := array['due_on', 'promised_pay_on', 'reconcile_status', 'note', 'evidence_source', 'evidence_note'];
  khoa text := '';
  q    numeric; v bigint; bq numeric; bv bigint; gia bigint; mong bigint;
begin
  foreach ma in array dieu loop
    n := null; thieu := 0;
    begin
      case ma

      -- ---------------------------------------------------------------- A1 công nợ
      when 'A1' then
        with dong as (   -- tiền hàng gốc của đơn, tính lại từ số lượng × đơn giá
          select l.order_id, sum(round(l.qty_ordered * l.unit_price)) hang
            from public.order_lines l where l.removed_at is null group by l.order_id),
        dc as (
          select l.order_id, sum(x.goods_change) hang, sum(x.surcharge_change) them
            from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
           where x.status = 'approved' group by l.order_id),
        tra as (
          select p.receivable_id, sum(p.goods_part) hang, sum(p.surcharge_part) them from public.payment_allocations p group by p.receivable_id),
        goc as (
          select o.id, o.customer_id, o.status, o.surcharge_bp, coalesce(d.hang, 0) - o.discount_total hang
            from public.orders o left join dong d on d.order_id = o.id),
        phai as (   -- mỗi khoản phải thu: số đúng tính lại từ nguồn của nó
          select r.id, r.customer_id,
                 case when r.voided_at is not null then 0
                      when r.source_kind = 'order' then g.hang + coalesce(dc.hang, 0)
                      when r.source_kind = 'fee' then s.amount
                      else r.goods_amount end hang,
                 case when r.voided_at is not null then 0
                      when r.source_kind = 'order' then round(greatest(g.hang, 0) * g.surcharge_bp / 10000) + coalesce(dc.them, 0)
                      when r.source_kind = 'fee' then 0
                      else r.surcharge_amount end them,
                 coalesce(t.hang, 0) tra_hang, coalesce(t.them, 0) tra_them
            from public.receivables r
            left join goc g on g.id = r.order_id
            left join dc on dc.order_id = r.order_id and r.source_kind = 'order'
            left join public.return_shippings s on s.id = r.shipping_id
            left join tra t on t.receivable_id = r.id),
        song as (   -- số khoản còn hiệu lực theo từng nguồn
          select r.source_kind, coalesce(r.shipping_id, r.returned_goods_id, r.order_id) nguon, count(*) c
            from public.receivables r where r.voided_at is null and r.source_kind <> 'opening' group by 1, 2)
        select
          -- từng khoản: số app đọc phải đúng bằng số tính lại
          (select count(*) from phai p full join public.receivable_balances b on b.id = p.id
            where p.id is null or b.id is null or b.customer_id is distinct from p.customer_id
               or b.goods_due is distinct from p.hang or b.surcharge_due is distinct from p.them
               or b.goods_paid is distinct from p.tra_hang or b.surcharge_paid is distinct from p.tra_them
               or b.goods_outstanding is distinct from p.hang - p.tra_hang
               or b.surcharge_outstanding is distinct from p.them - p.tra_them
               or b.total_outstanding is distinct from p.hang + p.them - p.tra_hang - p.tra_them)
          -- đơn đã giao có đúng một khoản, đơn khác không có khoản nào
          + (select count(*) from public.orders o left join song k on k.source_kind = 'order' and k.nguon = o.id
              where coalesce(k.c, 0) <> case when o.status = 'delivered' then 1 else 0 end)
          -- khoản nợ và đơn của nó cùng một khách
          + (select count(*) from public.receivables r join public.orders o on o.id = r.order_id where o.customer_id <> r.customer_id)
          -- khoản cước, khoản hàng hỏng: đúng khách, đúng đơn của dòng nguồn; khoản hàng hỏng bị bỏ khi và chỉ khi dòng hàng hỏng bị bỏ
          + (select count(*) from public.receivables r join public.return_shippings s on s.id = r.shipping_id
              where (r.customer_id, r.order_id) is distinct from (s.customer_id, s.order_id))
          + (select count(*) from public.receivables r join public.returned_goods g on g.id = r.returned_goods_id
              where (r.customer_id, r.order_id) is distinct from (g.customer_id, g.order_id) or (r.voided_at is null) <> (g.voided_at is null))
          -- cước khách chịu: chưa bỏ thì đúng một khoản, đã bỏ hoặc không tính cho khách thì không có
          + (select count(*) from public.return_shippings s left join song k on k.source_kind = 'fee' and k.nguon = s.id
              where coalesce(k.c, 0) <> case when s.payer_case = 'shop_billed' and s.voided_at is null then 1 else 0 end)
          -- hàng hỏng khách chịu ghi thẳng (không qua lần trả): đúng một khoản; qua lần trả: chỉ có khoản riêng khi đơn đã hủy
          + (select count(*) from public.returned_goods g join public.orders o on o.id = g.order_id
              left join song k on k.source_kind = 'damage' and k.nguon = g.id
              where case when g.voided_at is not null or g.payer is distinct from 'customer' then coalesce(k.c, 0) <> 0
                         when g.adjustment_id is null then coalesce(k.c, 0) <> 1
                         when o.status = 'cancelled' then coalesce(k.c, 0) > 1
                         else coalesce(k.c, 0) <> 0 end)
          -- hàng hỏng khách chịu qua lần trả (kể cả dòng đã bỏ): phải nối tới đúng dòng "khách chịu" của lần trả đó, cùng số lượng; thiếu là khách
          -- được miễn khoản lẽ ra phải chịu. Cột nối có từ lúc tạo bảng và máy chủ luôn tự điền, nên dòng cũ cũng không được trống.
          + (select count(*) from public.returned_goods g left join public.order_adjustments c on c.id = g.charge_adjustment_id
              left join public.order_adjustments x on x.id = g.adjustment_id
              where g.condition = 'discard' and g.payer = 'customer' and g.adjustment_id is not null
                and (c.id is null or c.kind <> 'customer_bears' or c.status <> 'approved' or c.qty_change <> g.qty
                     or (c.order_line_id, c.sku, c.unit_price) is distinct from (x.order_line_id, x.sku, x.unit_price)))
          into n;

        -- Khoản hàng hỏng ghi thẳng = số lượng × đơn giá, thu thêm theo tỉ lệ của đơn, ĐÚNG lúc ghi dòng hàng hỏng: đơn đưa về chưa giao có thể
        -- đã sửa giá, tỉ lệ sau đó, nên giá và tỉ lệ lấy ở lần ghi cuối trong nhật ký trước dòng hàng hỏng.
        with hong as (
          select r.goods_amount, r.surcharge_amount, g.qty, g.order_line_id, g.order_id,
                 (select min(h.id) from public.audit_log h where h.table_name = 'returned_goods' and h.row_key = g.id::text and h.action = 'insert') luc
            from public.receivables r join public.returned_goods g on g.id = r.returned_goods_id where g.adjustment_id is null),
        gia_cu as (
          select hong.*,
                 (select (h.new_data ->> 'unit_price')::numeric from public.audit_log h where h.table_name = 'order_lines' and h.row_key = order_line_id::text
                     and h.id < luc order by h.id desc limit 1) dg,
                 (select (h.new_data ->> 'surcharge_bp')::numeric from public.audit_log h where h.table_name = 'orders' and h.row_key = order_id::text
                     and h.id < luc order by h.id desc limit 1) tl
            from hong)
        select count(*) filter (where goods_amount <> round(qty * dg) or surcharge_amount <> round(round(qty * dg) * tl / 10000)),
               count(*) filter (where dg is null or tl is null)
          into n2, n3 from gia_cu;
        n := n + n2; thieu := thieu + n3;

        -- Tiền của từng điều chỉnh đã duyệt: dựng lại theo thứ tự có hiệu lực, từ số lượng, đơn giá và chiết khấu chia cho dòng.
        -- Mỗi dòng chỉ được có một mức giá còn hàng; dòng có hai mức thì không dựng lại được, tính là một lỗi (máy chủ vốn chặn việc này).
        n2 := 0;
        for a in
          with ck as (   -- chiết khấu chia cho từng dòng, phần dư dồn vào dòng cuối
            select l.id, l.order_id, l.sku, l.unit_price, l.qty_ordered, l.tien, o.discount_total d,
                   sum(l.tien) over w cong, sum(l.tien) over (partition by l.order_id) tong
              from (select x.*, round(x.qty_ordered * x.unit_price) tien from public.order_lines x where x.removed_at is null) l
              join public.orders o on o.id = l.order_id
            window w as (partition by l.order_id order by l.created_at, l.id rows unbounded preceding))
          select x.id, x.order_line_id::text || ':' || x.sku khoa, x.kind, x.unit_price, x.qty_change, x.goods_change,
                 (ck.sku = x.sku) la_goc, ck.qty_ordered, ck.unit_price gia_goc, ck.tien,
                 case when ck.tong > 0 then round(ck.d * ck.cong / ck.tong) - round(ck.d * (ck.cong - ck.tien) / ck.tong) else 0 end chia
            from public.order_adjustments x left join ck on ck.id = x.order_line_id
           where x.status = 'approved' and x.kind <> 'customer_bears'
           order by x.order_line_id, x.sku, coalesce(x.approved_at, x.created_at), x.created_at, x.id
        loop
          if a.khoa <> khoa then
            khoa := a.khoa;
            q := case when a.la_goc then a.qty_ordered else 0 end;
            v := case when a.la_goc then a.tien - a.chia else 0 end;
            gia := case when a.la_goc then a.gia_goc end;
            bq := q; bv := v;
          end if;
          if a.kind = 'price_change' then
            mong := a.goods_change;
          elsif a.qty_change > 0 then
            mong := round(a.qty_change * a.unit_price);
            if a.kind = 'entry_fix' and a.tien > 0 then
              mong := mong - round(mong * a.chia / a.tien);
            end if;
            if q > 0 and gia is distinct from a.unit_price then n2 := n2 + 1; end if;
            gia := a.unit_price;
          else
            mong := case when v <= 0 then 0
                         when -a.qty_change >= q then -v
                         else least(round(bv * (q + a.qty_change) / bq) - v, 0) end;
          end if;
          if mong is distinct from a.goods_change then n2 := n2 + 1; end if;
          q := q + a.qty_change; v := v + a.goods_change;
          if a.kind = 'price_change' or a.qty_change > 0 then bq := q; bv := v; end if;
        end loop;
        n := n + n2;

        -- Hàng hỏng khách chịu qua lần trả: phần tính lại cho khách = đúng tỉ lệ của lần trả. Đơn đã hủy thì chuyển nguyên số đó sang khoản riêng.
        with nguon as (
          select x.id, x.order_line_id, x.sku, o.status, o.surcharge_bp,
                 case when coalesce(h.con, 0) >= -x.qty_change then -x.goods_change else round(x.goods_change * coalesce(h.con, 0) / x.qty_change) end chiu
            from public.order_adjustments x
            join public.order_lines l on l.id = x.order_line_id join public.orders o on o.id = l.order_id
            left join (select g.adjustment_id, sum(g.qty) con from public.returned_goods g join public.orders d on d.id = g.order_id
                        where g.adjustment_id is not null and g.charge_adjustment_id is not null
                          -- đơn đã hủy: tính các dòng còn hiệu lực LÚC HỦY, tức dòng chưa bỏ hoặc bỏ sau lúc hủy theo thứ tự nhật ký
                          and (g.voided_at is null or (d.status = 'cancelled'
                               and coalesce((select min(h.id) from public.audit_log h where h.table_name = 'returned_goods' and h.row_key = g.id::text and h.new_data ->> 'voided_at' is not null)
                                            > (select min(h.id) from public.audit_log h where h.table_name = 'orders' and h.row_key = d.id::text and h.new_data ->> 'status' = 'cancelled'),
                                            g.voided_at >= d.cancelled_at)))   -- thiếu nhật ký thì đành so giờ
                        group by g.adjustment_id) h
              on h.adjustment_id = x.id
           where x.kind = 'return' and x.status = 'approved' and x.qty_change < 0),
        ghi as (
          select x.order_line_id, x.sku, sum(x.goods_change) tien from public.order_adjustments x
           where x.kind = 'customer_bears' and x.status = 'approved' group by x.order_line_id, x.sku),
        rieng as (
          select g.adjustment_id, sum(r.goods_amount) hang, sum(r.surcharge_amount) them
            from public.receivables r join public.returned_goods g on g.id = r.returned_goods_id where g.adjustment_id is not null group by g.adjustment_id)
        select (select count(*) from (select order_line_id, sku, sum(chiu) chiu from nguon group by order_line_id, sku) s
                  full join ghi using (order_line_id, sku) where coalesce(s.chiu, 0) <> coalesce(ghi.tien, 0))
             + (select count(*) from nguon s left join rieng k on k.adjustment_id = s.id
                 where case when s.status = 'cancelled'
                            then coalesce(k.hang, 0) <> s.chiu or coalesce(k.them, 0) <> round(s.chiu * s.surcharge_bp / 10000)
                            else k.adjustment_id is not null end)
          into n2;
        n := n + n2;

      -- ---------------------------------------------------------------- A2 mỗi đồng thu nằm đúng một chỗ
      when 'A2' then
        with pb as (
          select p.payment_id, sum(p.goods_part + p.surcharge_part) rong,
                 sum(p.goods_part + p.surcharge_part) filter (where p.release_id is null) vao
            from public.payment_allocations p group by p.payment_id),
        hoan as (
          select f.payment_id, f.customer_id, sum(f.amount) filter (where f.status = 'approved') da, sum(f.amount) filter (where f.status = 'pending') cho
            from public.refunds f group by f.payment_id, f.customer_id),
        tru as (
          select u.payment_id, sum(u.amount) filter (where u.status = 'approved') da, sum(u.amount) filter (where u.status = 'pending') cho
            from public.deposit_uses u group by u.payment_id),
        thu as (
          select p.*, coalesce(pb.rong, 0) rong, coalesce(pb.vao, 0) vao, coalesce(h.da, 0) da_hoan, coalesce(h.cho, 0) cho_hoan,
                 coalesce(u.da, 0) da_tru, coalesce(u.cho, 0) cho_tru
            from public.payments p left join pb on pb.payment_id = p.id left join tru u on u.payment_id = p.id
            left join (select payment_id, sum(da) da, sum(cho) cho from hoan where payment_id is not null group by payment_id) h on h.payment_id = p.id),
        khach as (   -- tiền trả trước của từng khách, tính lại
          select c.id, coalesce(t.du, 0) - coalesce(h.da, 0) con, coalesce(h.cho, 0) cho
            from public.customers c
            left join (select customer_id, sum(amount - rong) du from thu where status = 'confirmed' and not is_deposit group by customer_id) t on t.customer_id = c.id
            left join hoan h on h.customer_id = c.id and h.payment_id is null),
        cap as (   -- từng cặp khoản thu – khoản nợ
          select p.payment_id, p.receivable_id, sum(p.goods_part) hang, sum(p.surcharge_part) them
            from public.payment_allocations p group by p.payment_id, p.receivable_id),
        no as (
          select r.id, r.customer_id, r.voided_at,
                 r.goods_amount + case when r.source_kind = 'order' then coalesce(d.hang, 0) else 0 end hang,
                 r.surcharge_amount + case when r.source_kind = 'order' then coalesce(d.them, 0) else 0 end them,
                 coalesce(k.hang, 0) tra_hang, coalesce(k.them, 0) tra_them
            from public.receivables r
            left join (select l.order_id, sum(x.goods_change) hang, sum(x.surcharge_change) them
                         from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id
                        where x.status = 'approved' group by l.order_id) d on d.order_id = r.order_id
            left join (select receivable_id, sum(hang) hang, sum(them) them from cap group by receivable_id) k on k.receivable_id = r.id)
        select
          -- khoản chưa xác nhận không trừ vào đâu; không trừ quá số tiền của khoản thu
          (select count(*) from thu t where (t.status <> 'confirmed' and (t.rong <> 0 or t.vao <> 0)) or t.rong < 0 or t.rong > t.amount)
          -- tiền của khách nào trừ nợ khách đó; phần hoàn ngược không quá phần đã trừ
          + (select count(*) from cap join public.payments p on p.id = cap.payment_id join public.receivables r on r.id = cap.receivable_id
              where p.customer_id <> r.customer_id or cap.hang < 0 or cap.them < 0)
          -- khoản nợ đã bỏ không còn giữ đồng nào; khoản còn hiệu lực không giữ quá số phải thu
          + (select count(*) from no where case when no.voided_at is not null then no.tra_hang <> 0 or no.tra_them <> 0
                                                else no.tra_hang > no.hang or no.tra_them > no.them end)
          -- mỗi lần giải phóng tiền có đúng một dòng hoàn ngược cùng số, cùng khoản thu, cùng khoản nợ
          + (select count(*) from public.credit_releases c
              left join (select release_id, count(*) c from public.payment_allocations where release_id is not null group by release_id) k on k.release_id = c.id
              left join public.payment_allocations p on p.release_id = c.id and p.payment_id = c.payment_id
                    and p.receivable_id = c.receivable_id and p.goods_part = -c.goods_part and p.surcharge_part = -c.surcharge_part
              where coalesce(k.c, 0) <> 1 or p.id is null)
          -- cọc: trừ vào nợ đúng bằng các lần Trừ cọc đã duyệt; còn lại không âm; số app đọc đúng
          + (select count(*) from thu t left join public.deposits_held h on h.payment_id = t.id
              where t.is_deposit and t.status = 'confirmed'
                and (t.vao <> t.da_tru or t.amount - t.rong - t.da_hoan - t.cho_hoan - t.cho_tru < 0
                     or coalesce(h.held, 0) <> t.amount - t.rong - t.da_hoan - t.cho_hoan or coalesce(h.refund_pending, 0) <> t.cho_hoan
                     or (h.payment_id is not null and (h.pending <> t.cho_tru or h.used <> t.rong or h.refunded <> t.da_hoan or h.customer_id <> t.customer_id))))
          + (select count(*) from public.deposits_held h left join thu t on t.id = h.payment_id and t.is_deposit and t.status = 'confirmed' where t.id is null)
          -- hoàn từ cọc, trừ cọc: phải gắn khoản cọc đã xác nhận của chính khách đó
          + (select count(*) from public.refunds f left join public.payments p on p.id = f.payment_id
              where f.kind = 'deposit' and f.status in ('approved', 'pending')
                and (p.id is null or not p.is_deposit or p.status <> 'confirmed' or p.customer_id <> f.customer_id))
          + (select count(*) from public.deposit_uses u join public.payments p on p.id = u.payment_id
              where u.status in ('approved', 'pending') and (not p.is_deposit or p.status <> 'confirmed' or p.customer_id <> u.customer_id))
          -- trả trước: không âm; số app đọc đúng (view ẩn dòng bằng 0)
          + (select count(*) from khach k left join public.customer_credits c on c.customer_id = k.id
              where k.con - k.cho < 0 or coalesce(c.credit, 0) <> k.con - k.cho or coalesce(c.refund_pending, 0) <> k.cho)
          -- khách còn nợ thì không thể vừa có trả trước chưa dùng: máy chủ trừ ngay lúc xác nhận thu, lúc phát sinh nợ, lúc điều chỉnh, lúc từ chối hoàn.
          -- Phần đang chờ hoàn được giữ lại hợp lệ nên không tính (cho); trả trước của khách hết nợ cũng hợp lệ.
          + (select count(*) from khach k where k.con - k.cho > 0
              and exists (select 1 from no where no.customer_id = k.id and no.voided_at is null and no.hang + no.them - no.tra_hang - no.tra_them > 0))
          into n;

      -- ---------------------------------------------------------------- A4 số lượng và tiền hàng ròng không âm
      when 'A4' then
        with ck as (
          select l.id, l.order_id, l.sku, l.qty_ordered, l.tien, o.status, o.discount_total d,
                 sum(l.tien) over w cong, sum(l.tien) over (partition by l.order_id) tong
            from (select x.*, round(x.qty_ordered * x.unit_price) tien from public.order_lines x where x.removed_at is null) l
            join public.orders o on o.id = l.order_id
          window w as (partition by l.order_id order by l.created_at, l.id rows unbounded preceding)),
        gop as (
          select id, order_id, sku, status, qty_ordered sl,
                 tien - case when tong > 0 then round(d * cong / tong) - round(d * (cong - tien) / tong) else 0 end tien, null::timestamptz luc, null::timestamptz luc2, id xep from ck
          union all
          select l.id, l.order_id, x.sku, o.status, x.qty_change, x.goods_change, coalesce(x.approved_at, x.created_at), x.created_at, x.id
            from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id join public.orders o on o.id = l.order_id
           where x.status = 'approved' and x.kind <> 'customer_bears')
        select
          -- từng dòng, từng sản phẩm: không lúc nào âm, kể cả giữa hai điều chỉnh (cộng dồn theo thứ tự có hiệu lực).
          -- Đơn nháp được tạm có chiết khấu lớn hơn tiền hàng lúc đang sửa dòng (cùng luật với chốt của bảng đơn), nên không xét tiền.
          (select count(*) from (select status, sum(sl) over w sl, sum(tien) over w tien from gop
                                 window w as (partition by id, sku order by luc nulls first, luc2, xep rows unbounded preceding)) t
            where t.sl < 0 or (t.tien < 0 and t.status <> 'draft'))
          -- cả đơn: tiền hàng ròng không âm (đơn nháp được tạm lệch lúc đang thêm dòng)
          + (select count(*) from (select o.id from public.orders o join gop g on g.order_id = o.id
                                    where o.status in ('confirmed', 'delivered') group by o.id having sum(g.tien) < 0) t)
          into n;

      -- ---------------------------------------------------------------- A5 hàng hoàn về không vượt số đã giao
      when 'A5' then
        with ve as (
          select g.*, case when d.kind = 'undo_delivery' then d.id end lan   -- lần giao đã đưa về; trống = lần giao cuối
            from public.returned_goods g left join public.delivery_reversals d on d.id = g.reversal_id where g.voided_at is null),
        cong as (
          select x.order_line_id, x.sku, x.unit_price,
                 sum(x.qty_change) filter (where x.qty_change > 0) them, -sum(x.qty_change) filter (where x.kind = 'return' and x.qty_change < 0) tra
            from public.order_adjustments x where x.status = 'approved' and x.kind <> 'customer_bears' group by x.order_line_id, x.sku, x.unit_price)
        select
          -- theo từng lần trả: không quá số của lần trả đó
          (select count(*) from (select ve.adjustment_id, ve.order_line_id, sum(ve.qty) sl from ve where ve.adjustment_id is not null group by 1, 2) t
             left join public.order_adjustments x on x.id = t.adjustment_id
            where x.id is null or x.kind <> 'return' or x.status <> 'approved' or x.order_line_id <> t.order_line_id or t.sl > -x.qty_change)
          -- lần giao cuối của từng dòng: mọi nguồn cộng lại không quá số đã giao
          + (select count(*) from (select ve.order_line_id, sum(ve.qty) sl from ve where ve.lan is null group by 1) t
               join public.order_lines l on l.id = t.order_line_id
              where t.sl > l.qty_ordered + coalesce((select sum(x.qty_change) from public.order_adjustments x
                                                      where x.order_line_id = l.id and x.sku = l.sku and x.kind = 'entry_fix' and x.status = 'approved'), 0))
          -- theo từng mức giá: số trả không quá số đã giao ở đơn giá đó
          + (select count(*) from cong k left join public.order_lines l on l.id = k.order_line_id and l.sku = k.sku and l.unit_price = k.unit_price and l.removed_at is null
              where coalesce(k.tra, 0) > coalesce(l.qty_ordered, 0) + coalesce(k.them, 0))
          into n;

        -- lần giao đã đưa về: số đã giao của ĐÚNG lần đó, đọc trong nhật ký ở lần ghi cuối của dòng trước khi đưa về (đơn có điều chỉnh thì không đưa về được)
        with t as (
          select g.order_line_id, d.id lan, sum(g.qty) sl from public.returned_goods g join public.delivery_reversals d on d.id = g.reversal_id
           where g.voided_at is null and d.kind = 'undo_delivery' group by 1, 2),
        giao as (
          select t.sl, (select (h.new_data ->> 'qty_ordered')::numeric from public.audit_log h
                         where h.table_name = 'order_lines' and h.row_key = t.order_line_id::text
                           and h.id < (select min(k.id) from public.audit_log k
                                        where k.table_name = 'delivery_reversals' and k.row_key = t.lan::text and k.new_data ->> 'status' = 'approved')
                         order by h.id desc limit 1) da_giao from t)
        select count(*) filter (where sl > da_giao), count(*) filter (where da_giao is null) into n2, n3 from giao;
        n := n + n2; thieu := thieu + n3;

      -- ---------------------------------------------------------------- A8 tiền là số nguyên, làm tròn một quy tắc
      when 'A8' then
        with cot as (
          select c.ten, t.atttypid kieu from unnest(array[
              'orders.goods_total', 'orders.surcharge_total', 'orders.grand_total', 'orders.discount_total', 'orders.shipping_cost',
              'order_lines.unit_price', 'order_lines.line_amount', 'order_line_costs.unit_cost', 'order_expenses.amount', 'monthly_expenses.amount',
              'order_adjustments.unit_price', 'order_adjustments.goods_change', 'order_adjustments.surcharge_change',
              'receivables.goods_amount', 'receivables.surcharge_amount', 'receivables.total_amount',
              'payments.amount', 'payment_allocations.goods_part', 'payment_allocations.surcharge_part', 'deposit_uses.amount', 'refunds.amount',
              'credit_releases.goods_part', 'credit_releases.surcharge_part', 'return_shippings.amount', 'returned_goods.unit_cost',
              'product_costs.cost', 'group_prices.price', 'promises.promised_price']) c(ten)
            left join pg_catalog.pg_attribute t on t.attrelid = pg_catalog.to_regclass('public.' || split_part(c.ten, '.', 1))
                                               and t.attname = split_part(c.ten, '.', 2) and not t.attisdropped)
        select
          -- mọi cột tiền phải là kiểu số nguyên; không thấy cột thì kết quả là null: không kiểm được
          (select case when bool_and(kieu is not null) then count(*) filter (where kieu <> 'pg_catalog.int8'::pg_catalog.regtype) end from cot)
          -- tiền một dòng = làm tròn(số lượng × đơn giá); dòng đã bỏ bằng 0
          + (select count(*) from public.order_lines l
              where l.line_amount <> case when l.removed_at is null then round(l.qty_ordered * l.unit_price) else 0 end)
          -- tiền hàng của đơn = tổng dòng − chiết khấu (đơn nháp chưa có dòng nào thì chưa tính)
          + (select count(*) from public.orders o left join (select order_id, sum(line_amount) tien, count(*) c from public.order_lines group by order_id) l on l.order_id = o.id
              where o.goods_total <> coalesce(l.tien, 0) - o.discount_total and not (o.status in ('draft', 'cancelled') and l.c is null))
          -- thu thêm = làm tròn(tiền hàng × tỉ lệ)
          + (select count(*) from public.orders o where o.surcharge_total <> round(greatest(o.goods_total, 0)::numeric * o.surcharge_bp / 10000))
          -- thu thêm của TỪNG điều chỉnh = làm tròn trên tiền hàng ròng sau trừ trước, theo thứ tự có hiệu lực: hai chỗ sai bù nhau cũng thấy
          + (select count(*) from (
               select x.surcharge_change, x.goods_change, o.surcharge_bp bp, o.goods_total + sum(x.goods_change) over w sau
                 from public.order_adjustments x join public.order_lines l on l.id = x.order_line_id join public.orders o on o.id = l.order_id
                where x.status = 'approved'
               window w as (partition by o.id order by coalesce(x.approved_at, x.created_at), x.created_at, x.id rows unbounded preceding)) t
              where t.surcharge_change <> round(t.sau * t.bp / 10000) - round((t.sau - t.goods_change) * t.bp / 10000))
          into n;

      -- ---------------------------------------------------------------- A11 một lần ghi chỉ tạo một dòng
      when 'A11' then
        with bang(ten) as (select unnest(array['payments', 'order_expenses', 'monthly_expenses', 'deposit_uses', 'refunds', 'orders', 'receivables'])),
        ma_ghi as (
          select 'payments' b, req_id from public.payments union all select 'order_expenses', req_id from public.order_expenses
          union all select 'monthly_expenses', req_id from public.monthly_expenses union all select 'deposit_uses', req_id from public.deposit_uses
          union all select 'refunds', req_id from public.refunds union all select 'orders', req_id from public.orders
          union all select 'receivables', req_id from public.receivables),
        ghi as (   -- "giống nhau" theo đúng chốt nghi trùng lúc ghi: cùng nhóm, cùng số tiền
          select 'payments' b, p.id, p.customer_id::text || p.is_deposit::text nhom, p.amount, p.created_at, p.req_id, p.dup_ok from public.payments p
          union all select 'order_expenses', e.id, e.order_id::text || e.kind, e.amount, e.created_at, e.req_id, e.dup_ok from public.order_expenses e
          union all select 'monthly_expenses', e.id, e.month::text || ':' || e.category_id::text, e.amount, e.created_at, e.req_id, e.dup_ok from public.monthly_expenses e
          union all select 'deposit_uses', u.id, p.customer_id::text, u.amount, u.created_at, u.req_id, u.dup_ok from public.deposit_uses u join public.payments p on p.id = u.payment_id
          union all select 'refunds', f.id, f.customer_id::text, f.amount, f.created_at, f.req_id, f.dup_ok from public.refunds f),
        tt as (   -- thứ tự ghi thật: theo nhật ký lúc tạo
          select ghi.*, h.id tt, h.new_data n from ghi left join public.audit_log h on h.table_name = ghi.b and h.row_key = ghi.id::text and h.action = 'insert'),
        truoc as (
          select tt.*, max(tt.created_at) over (partition by b, nhom, amount order by tt.tt rows between unbounded preceding and 1 preceding) gan_nhat,
                 count(*) filter (where tt.tt is null) over (partition by b, nhom, amount) mat from tt)   -- nhóm có dòng thiếu nhật ký thì không biết thứ tự
        select
          -- hai dòng cùng mã lần ghi
          (select coalesce(sum(c - 1), 0) from (select count(*) c from ma_ghi where req_id is not null group by b, req_id having count(*) > 1) t)::bigint
          -- ràng buộc duy nhất của mã lần ghi còn đó và còn hiệu lực
          + (select count(*) from bang where not exists (
               select 1 from pg_catalog.pg_index i join pg_catalog.pg_attribute t on t.attrelid = i.indrelid and t.attnum = i.indkey[0]
                where i.indrelid = pg_catalog.to_regclass('public.' || bang.ten) and i.indisunique and i.indisvalid and i.indisready and i.indnkeyatts = 1 and t.attname = 'req_id'
                  and (i.indpred is null or pg_catalog.pg_get_expr(i.indpred, i.indrelid) = '(req_id IS NOT NULL)')))
          -- chốt kiểm mã lần ghi đang bật
          + (select count(*) from bang where bang.ten <> 'receivables' and not exists (
               select 1 from pg_catalog.pg_trigger t where t.tgrelid = pg_catalog.to_regclass('public.' || bang.ten) and t.tgname = 'a0_req_id_first' and t.tgenabled in ('O', 'A')))
          -- lần ghi có mã, không xác nhận "Vẫn ghi", mà trước nó đã có một dòng giống hệt trong 30 phút (dòng trước có xác nhận hay không
          -- cũng tính): chốt lúc ghi đã phải chặn. Hoặc mã, xác nhận, giờ ghi khác lúc tạo.
          + (select count(*) from truoc x where (x.mat = 0 and x.req_id is not null and not x.dup_ok and x.gan_nhat > x.created_at - interval '30 minutes')
                or (x.n ? 'req_id' and (x.n ->> 'req_id')::uuid is distinct from x.req_id) or (x.n ? 'dup_ok' and (x.n ->> 'dup_ok')::boolean is distinct from x.dup_ok)
                or (x.n ->> 'created_at')::timestamptz <> x.created_at),
          (select count(*) from truoc where tt is null)
          into n, thieu;

      -- ---------------------------------------------------------------- A12 nợ đầu kỳ
      when 'A12' then
        select count(*) from public.receivables r
         where r.source_kind = 'opening'
           and (r.goods_amount <= 0 or r.surcharge_amount <> 0 or r.due_on < r.arisen_on
                or r.arisen_on > (r.created_at at time zone 'Asia/Ho_Chi_Minh')::date
                -- khoản có mã lần ghi hoặc đã có nguồn thì phải đủ nguồn và ghi chú bằng chứng (dòng cũ không nguồn được giữ nguyên)
                or ((r.req_id is not null or r.evidence_source is not null)
                    and (r.evidence_source is null or coalesce(btrim(r.evidence_note), '') = ''))
                -- từ 22/12/2026 chỉ ghi qua hàm máy chủ, nên luôn có mã lần ghi
                or (r.req_id is null and r.created_at >= timestamptz '2026-12-22 00:00:00+07')
                -- bỏ khoản phải có lý do, và không bỏ khoản đã có tiền trừ vào
                or (r.voided_at is not null and (coalesce(btrim(r.void_reason), '') = ''
                                                 or exists (select 1 from public.payment_allocations p where p.receivable_id = r.id))))
          into n;

      -- ---------------------------------------------------------------- LAI số gốc của lãi tháng: phần luật riêng (phần chung ở dưới)
      when 'LAI' then
        with roi as (   -- đơn đã giao đổi sang chưa giao hoặc đã hủy: chỉ qua Hủy việc giao đã duyệt
          select h.row_key, h.new_data ->> 'status' den, count(*) c,
                 bool_or((h.old_data - doi_roi) <> (h.new_data - doi_roi)) sai
            from public.audit_log h
           where h.table_name = 'orders' and h.action = 'update' and h.old_data ->> 'status' = 'delivered' and h.new_data ->> 'status' <> 'delivered' group by 1, 2),
        huy as (
          select d.order_id::text row_key, case d.kind when 'undo_delivery' then 'confirmed' else 'cancelled' end den, count(*) c
            from public.delivery_reversals d
           where d.status = 'approved' and exists (select 1 from public.audit_log h where h.table_name = 'orders' and h.row_key = d.order_id::text and h.action = 'insert') group by 1, 2)
        select
          (select count(*) from roi full join huy using (row_key, den) where roi.c is distinct from huy.c or roi.sai)
          -- đơn: không đổi khách; giờ giao đã có thì không đổi khi đơn vẫn là đã giao, đã hủy
          + (select count(*) from public.audit_log h where h.table_name = 'orders' and h.action = 'update'
              and (h.old_data -> 'customer_id' <> h.new_data -> 'customer_id'
                   or (h.old_data ->> 'status' in ('delivered', 'cancelled') and h.old_data ->> 'status' = h.new_data ->> 'status' and h.old_data ->> 'delivered_at' is not null
                       and (h.old_data -> 'delivered_at', h.old_data -> 'delivered_by') is distinct from (h.new_data -> 'delivered_at', h.new_data -> 'delivered_by'))))
          -- dòng hàng: chỉ sửa khi đơn còn nháp hoặc chưa giao, dòng đã bỏ thì thôi, không chuyển sang đơn khác
          + (select count(*) from public.audit_log h where h.table_name = 'order_lines' and h.action = 'update'
              and (h.old_data - array['qty_delivered', 'delivery_status']) <> (h.new_data - array['qty_delivered', 'delivery_status'])
              and (h.old_data ->> 'removed_at' is not null or h.old_data -> 'order_id' <> h.new_data -> 'order_id'
                   or (select k.new_data ->> 'status' from public.audit_log k where k.table_name = 'orders' and k.row_key = h.new_data ->> 'order_id' and k.id < h.id
                        order by k.id desc limit 1) not in ('draft', 'confirmed')))
          -- loại chi phí: đã có khoản chi thì không đổi dấu Lương
          + (select count(*) from public.audit_log h where h.table_name = 'expense_categories' and h.action = 'update'
              and h.old_data -> 'is_salary' <> h.new_data -> 'is_salary'
              and exists (select 1 from public.audit_log k where k.table_name = 'monthly_expenses' and k.action = 'insert' and k.id < h.id and k.new_data ->> 'category_id' = h.row_key))
          -- ngày giao (tháng tính lãi) phải đúng bằng ngày phát sinh của khoản nợ đơn đó
          + (select count(*) from public.orders o join public.receivables r on r.order_id = o.id and r.source_kind = 'order' and r.voided_at is null
              where o.status = 'delivered' and r.arisen_on <> coalesce(o.delivery_on, (o.delivered_at at time zone 'Asia/Ho_Chi_Minh')::date))
          -- giá vốn của dòng điều chỉnh: đúng dòng hàng, đúng sản phẩm của điều chỉnh thêm hàng đó
          + (select count(*) from public.order_line_costs c left join public.order_adjustments x on x.id = c.adjustment_id
              where c.adjustment_id is not null
                and (x.id is null or (x.order_line_id, x.sku) is distinct from (c.order_line_id, c.sku) or x.kind not in ('entry_fix', 'wrong_item') or x.qty_change <= 0))
          -- dòng chi phí âm chỉ để bớt khoản đã ghi: tổng theo loại của một đơn, của một tháng không âm
          + (select count(*) from (select e.order_id, e.kind from public.order_expenses e group by e.order_id, e.kind having sum(e.amount) < 0) t)
          + (select count(*) from (select e.month, e.category_id from public.monthly_expenses e group by e.month, e.category_id having sum(e.amount) < 0) t)
          into n;
      end case;

      -- ---------------------------------------------------------------- từng dòng tiền so với nhật ký thay đổi
      for bg in
        select * from (values
          -- điều, bảng, cột chốt, giá trị khi chưa chốt, cột được đổi khi chưa chốt, cột được đổi sau khi chốt (đúng theo chốt sửa của từng bảng), lọc, trừ khi
          -- "được đổi khi chưa chốt" để trống = lúc đó cột nào cũng có thể đổi hợp lệ; "trừ khi" = lần sửa có luật riêng (kiểm ở phần LAI)
          ('A1', 'receivables', 'voided_at', null::text[], no_doi || array['voided_at', 'voided_by', 'voided_reversal_id'], no_doi, 'source_kind', '<> ''opening''', 'false'),
          ('A12', 'receivables', 'voided_at', null, no_doi || array['voided_at', 'voided_by', 'void_reason'], no_doi, 'source_kind', '= ''opening''', 'false'),
          ('A1', 'return_shippings', 'voided_at', null, array['voided_at', 'voided_by', 'void_reason'], '{}', 'id', 'is not null', 'false'),
          -- đổi giá: số tiền là số người nhập, lúc duyệt máy chủ giữ nguyên, chỉ tính lại thu thêm. Loại khác lúc duyệt tính lại cả tiền hàng (dòng LAI ở dưới).
          ('A1', 'order_adjustments', 'status', array['pending'], array['status', 'approved_by', 'approved_at', 'surcharge_change'], '{}', 'kind', '= ''price_change''', 'false'),
          ('A2', 'payments', 'status', array['pending'], array['status', 'confirmed_by', 'confirmed_at', 'note'], '{}', 'id', 'is not null', 'false'),
          ('A2', 'payment_allocations', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A2', 'credit_releases', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('A2', 'deposit_uses', 'status', array['pending'], array['status', 'decided_by', 'decided_at'], '{}', 'id', 'is not null', 'false'),
          ('A2', 'refunds', 'status', array['pending'], array['status', 'decision_note', 'decided_at', 'decided_by', 'refunded_on'], '{}', 'id', 'is not null', 'false'),
          -- LAI: mọi bảng private.month_figures đọc (cước chiều về và khoản hàng hỏng đã kiểm ở A1). Bảng nào cũng có nhật ký và cấm xóa.
          ('LAI', 'orders', 'status', array['draft', 'confirmed'], null, array['note', 'grand_total', 'shipping_cost', 'delivered_at', 'delivered_by', 'profit_approved_at', 'profit_approved_by'], 'id', 'is not null',
             $l$nk.o ->> 'status' = 'delivered' and nk.n ->> 'status' in ('confirmed', 'cancelled')$l$),
          ('LAI', 'order_lines', 'delivery_status', array['pending'], null, array['qty_delivered', 'delivery_status'], 'id', 'is not null', 'false'),
          ('LAI', 'order_adjustments', 'status', array['pending'], array['status', 'approved_by', 'approved_at', 'goods_change', 'surcharge_change'], '{}', 'id', 'is not null', 'false'),
          ('LAI', 'delivery_reversals', 'status', array['pending'], array['status', 'decision_note', 'decided_at', 'decided_by', 'receivable_id', 'old_shipping_cost', 'old_shipping_payer'], '{}', 'id', 'is not null', 'false'),
          ('LAI', 'returned_goods', 'voided_at', null, array['voided_at', 'voided_by', 'void_reason'], '{}', 'id', 'is not null', 'false'),
          ('LAI', 'order_line_costs', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('LAI', 'order_expenses', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('LAI', 'monthly_expenses', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          ('LAI', 'month_closes', 'id', null, '{}', '{}', 'id', 'is not null', 'false'),
          -- giá vốn sản phẩm: người dùng chỉ thêm giá mới; chỉ quản trị cơ sở dữ liệu (không có người đăng nhập) sửa được
          ('LAI', 'product_costs', 'id', null, '{}', '{}', 'id', 'is not null', 'nk.actor is null'),
          ('LAI', 'expense_categories', 'id', null, '{}', array['name', 'is_salary', 'note_required', 'sort_order', 'is_active'], 'id', 'is not null', 'false')
        ) x(dieu, bang, chot, mo, truoc_chot, sau_chot, cot_loc, loc, tru) where x.dieu = ma
      loop
        execute format($q$
          with nk as (
            select h.id, h.row_key, h.action, h.actor, h.old_data o, h.new_data n, lag(h.new_data) over w truoc, lead(h.id) over w sau
              from public.audit_log h where h.table_name = %1$L window w as (partition by h.row_key order by h.id))
          select
            -- lần ghi cuối trong nhật ký phải đúng bằng dòng đang có; mất dòng là lỗi
            (select count(*) from nk left join public.%1$I r on r.id::text = nk.row_key
              where nk.sau is null and (nk.n ->> %2$L) %3$s and (r.id is null or jsonb_populate_record(r, nk.n) is distinct from r))
            -- lần sửa: nối tiếp lần ghi trước, chỉ đổi cột được phép
            + (select count(*) from nk
                where nk.action = 'update' and (nk.n ->> %2$L) %3$s
                  and ((not (%5$s) and (nk.o - case when case when $1 is null then nk.o ->> %4$L is not null else not nk.o ->> %4$L = any ($1) end then $3 else $2 end) <> (nk.n - case when case when $1 is null then nk.o ->> %4$L is not null else not nk.o ->> %4$L = any ($1) end then $3 else $2 end))
                       or (nk.truoc <> nk.o   -- khác chữ mới đổi kiểu để so (giờ có thể ghi ở múi giờ khác, cột có thể mới thêm)
                           and jsonb_populate_record(jsonb_populate_record(null::public.%1$I, nk.o), nk.truoc) is distinct from jsonb_populate_record(null::public.%1$I, nk.o))))
            -- tạo hai lần cùng một mã: dòng cũ đã bị xóa rồi tạo lại (nhật ký không có lần xóa vì máy chủ không cho xóa)
            + (select count(*) from nk where nk.action = 'insert' and nk.truoc is not null and (nk.n ->> %2$L) %3$s),
            -- dòng không có nhật ký lúc tạo: không biết số ban đầu
            (select count(*) from public.%1$I r where r.%2$I %3$s
                and not exists (select 1 from nk where nk.row_key = r.id::text and nk.action = 'insert'))
          $q$, bg.bang, bg.cot_loc, bg.loc, bg.chot, bg.tru) into n2, n3 using bg.mo, bg.truoc_chot, bg.sau_chot;
        n := n + n2; thieu := thieu + n3;
      end loop;

      if n = 0 and thieu > 0 then n := null; end if;   -- không thấy sai, nhưng cũng không đủ nhật ký để nói là đạt
    exception when others then
      n := null;   -- không kiểm được điều này; các điều khác vẫn kiểm tiếp
    end;
    loi := loi || jsonb_build_object(ma, n);
  end loop;

  return jsonb_build_object(
    'phien_ban', 1,
    'ket_qua', case when exists (select 1 from jsonb_each_text(loi) x where x.value::bigint <> 0) then 'khong_dat'
                    when exists (select 1 from jsonb_each_text(loi) x where x.value is null) then 'khong_kiem_duoc'
                    else 'dat' end,
    'dieu', (select jsonb_object_agg(x.key, jsonb_build_object(
               'ket_qua', case when x.value is null then 'khong_kiem_duoc' when x.value::bigint = 0 then 'dat' else 'khong_dat' end,
               'so_loi', x.value::bigint)) from jsonb_each_text(loi) x));
end $$;

comment on function public.hh86_tu_kiem() is 'Tự kiểm bất biến về tiền (docs/quy-tac-so-lieu.md mục A). Chỉ đọc. Chỉ service_role gọi được.';
revoke execute on function public.hh86_tu_kiem() from public, anon, authenticated;
grant execute on function public.hh86_tu_kiem() to service_role;
-- <<< Hết phần chép.

insert into supabase_migrations.schema_migrations (version, name) values ('20261223100000', 'tu_kiem');

-- Chạy thử hàm một lần. Có điều không đạt thì vẫn giữ hàm; hàm báo lỗi, quá giờ, hoặc quyền gọi sai thì hủy tất cả.
do $chay_thu$
declare
  luc timestamptz;
  ms  integer;
  kq  jsonb;
begin
  if has_function_privilege('anon', 'public.hh86_tu_kiem()', 'execute') or has_function_privilege('authenticated', 'public.hh86_tu_kiem()', 'execute')
     or not has_function_privilege('service_role', 'public.hh86_tu_kiem()', 'execute') then
    raise exception 'HH86_DAN_SAI_QUYEN: quyền gọi hàm không đúng. Đã hủy, chưa đổi gì.';
  end if;
  luc := clock_timestamp();
  kq := public.hh86_tu_kiem();
  ms := round(extract(epoch from clock_timestamp() - luc) * 1000);
  if kq ->> 'phien_ban' is distinct from '1' or (select count(*) from jsonb_object_keys(kq -> 'dieu')) is distinct from 8 then
    raise exception 'HH86_DAN_KET_QUA_LA: kết quả tự kiểm sai dạng. Đã hủy, chưa đổi gì.';
  end if;
  perform set_config('hh86.dan_tu_kiem', jsonb_build_object('kq', kq, 'ms', ms)::text, false);   -- giữ tới câu cuối, sau khi đã lưu
end $chay_thu$;
commit;

-- Bảng kết quả (SQL Editor chỉ hiện câu cuối này). Chỉ có đạt / không đạt và số lỗi.
with k as (select current_setting('hh86.dan_tu_kiem')::jsonb d)
select b.muc as "Mục", b.kq as "Kết quả", b.so as "Số lỗi"
  from k, lateral (
    select 1 tt, 'KẾT QUẢ CHUNG, BẢN CHÍNH' muc, d -> 'kq' ->> 'ket_qua' ma, null::text kq0, null::text so
    union all
    select 1 + t.tt, t.ma || '. ' || t.ten, d -> 'kq' -> 'dieu' -> t.ma ->> 'ket_qua', null, coalesce(d -> 'kq' -> 'dieu' -> t.ma ->> 'so_loi', '?')
      from (values (1, 'A1', 'Công nợ'), (2, 'A2', 'Mỗi đồng thu nằm đúng một chỗ'), (3, 'A4', 'Số lượng, tiền hàng không âm'), (4, 'A5', 'Hàng hoàn về không vượt số đã giao'),
                   (5, 'A8', 'Tiền số nguyên, làm tròn'), (6, 'A11', 'Một lần ghi chỉ một dòng'), (7, 'A12', 'Nợ đầu kỳ'), (8, 'LAI', 'Số gốc của lãi tháng')) t(tt, ma, ten)
    union all select 10, 'Thời gian chạy hàm', null, (d ->> 'ms') || ' mili giây', null
    union all
    select 10 + v.tt, v.ten, null, case when has_function_privilege(v.vai, 'public.hh86_tu_kiem()', 'execute') then 'Gọi được' else 'Bị chặn' end || v.dung, null
      from (values (1, 'anon', 'Người lạ gọi hàm (anon)', ' (đúng: bị chặn)'), (2, 'authenticated', 'Người dùng app gọi hàm (authenticated)', ' (đúng: bị chặn)'),
                   (3, 'service_role', 'Máy sao lưu gọi hàm (service_role)', ' (đúng: gọi được)')) v(tt, vai, ten, dung)
    union all
    select 14, 'Sổ migration 20261223100000', null, case when exists (select 1 from supabase_migrations.schema_migrations where version = '20261223100000' and name = 'tu_kiem') then 'Đã ghi' else 'CHƯA GHI' end, null
  ) a, lateral (select a.tt, a.muc, coalesce(a.kq0, case a.ma when 'dat' then 'Đạt' when 'khong_dat' then 'KHÔNG ĐẠT' when 'khong_kiem_duoc' then 'KHÔNG KIỂM ĐƯỢC' else 'KHÔNG RÕ' end) kq, a.so) b
 order by b.tt;
