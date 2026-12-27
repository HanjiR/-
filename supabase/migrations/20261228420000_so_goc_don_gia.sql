-- Số gốc của dòng đơn so thêm đơn giá (Codex soát 59e8932 lỗi 3, chủ DUYỆT sửa 27/12/2026; docs/plan.md).
-- Lỗi: dòng rất nhẹ thì giá đổi mà tiền làm tròn không đổi (0,010 kg × 100.000 và × 100.040 đều là 1.000 đ), nên số gốc kg và tiền vẫn khớp. Sửa thành 100 kg
-- thì máy chủ ghi 10.004.000 tiền hàng (nợ 10.454.180) trong khi màn hình hiện 10.450.000.
-- Nay mỗi phần tử của "dong" nhận thêm khóa unit_price, so riêng với đơn giá của dòng. Không gửi khóa này (app cũ) thì so như trước.
-- Chép nguyên hàm của 20261228410000, chỉ thêm phần đơn giá.
create or replace function private.don_khop(p_order uuid, p jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders;
begin
  if jsonb_typeof(p) is distinct from 'object' or p = '{}'
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('giao', 'tong', 'chiet_khau', 'cuoc', 'ngay', 'ly_do_ngay', 'trang_thai', 'dong', 'gia_von'))
     or (p ? 'dong' and jsonb_typeof(p -> 'dong') <> 'array') or (p ? 'gia_von' and jsonb_typeof(p -> 'gia_von') <> 'object') then
    raise exception 'HH86_BAD_INPUT';
  end if;
  select * into o from public.orders x where x.id = p_order;
  if (p ? 'giao' and (p ->> 'giao')::timestamptz is distinct from o.delivered_at)
     or (p ? 'tong' and (p ->> 'tong')::bigint is distinct from o.grand_total)
     or (p ? 'chiet_khau' and (p ->> 'chiet_khau')::bigint is distinct from o.discount_total)
     or (p ? 'cuoc' and (p ->> 'cuoc')::bigint is distinct from o.shipping_cost)
     or (p ? 'ngay' and (p ->> 'ngay')::date is distinct from o.delivery_on)
     or (p ? 'ly_do_ngay' and coalesce(p ->> 'ly_do_ngay', '') <> coalesce(o.delivery_date_reason, ''))
     or (p ? 'trang_thai' and p ->> 'trang_thai' is distinct from o.status) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'dong' and exists (
       select 1 from (select l.id, l.sku, l.qty_ordered + coalesce(a.q, 0) as qty, l.line_amount + coalesce(a.g, 0) as goods, l.unit_price
                        from public.order_lines l
                        left join lateral (select sum(x.qty_change) as q, sum(x.goods_change) as g from public.order_adjustments x
                                            where x.order_line_id = l.id and x.status in ('approved', 'pending')) a on true
                       where l.order_id = p_order and l.removed_at is null) l
         full join (select (e ->> 'id')::uuid as id, e ->> 'sku' as sku, (e ->> 'qty')::numeric as qty, (e ->> 'goods')::numeric as goods,
                          e ? 'unit_price' as co_gia, (e ->> 'unit_price')::numeric as unit_price
                      from jsonb_array_elements(p -> 'dong') e) e on e.id = l.id
        where l.id is null or e.id is null or l.sku is distinct from e.sku or l.qty is distinct from e.qty or l.goods is distinct from e.goods
              or (e.co_gia and l.unit_price is distinct from e.unit_price)) then
    raise exception 'HH86_DU_LIEU_DA_DOI';
  end if;
  if p ? 'gia_von' then
    -- Giá vốn chỉ chủ thấy: người khác không dò được bằng cách gửi số đoán.
    if not private.has_role('owner') then
      raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
    end if;
    if exists (select 1 from (select l.id, (select c.unit_cost from public.order_line_costs c where c.order_line_id = l.id and c.sku = l.sku and c.adjustment_id is null order by c.id desc limit 1) as gia
                                from public.order_lines l where l.order_id = p_order and l.removed_at is null) l
                 full join (select g.key::uuid as id, (g.value #>> '{}')::bigint as gia from jsonb_each(p -> 'gia_von') g) e on e.id = l.id
                where l.id is null or e.id is null or l.gia is distinct from e.gia) then
      raise exception 'HH86_DU_LIEU_DA_DOI';
    end if;
  end if;
end $$;
