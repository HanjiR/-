-- Nợ đầu kỳ, việc 2 (chủ DUYỆT bản gọn 21/12/2026): hàm ghi nợ đầu kỳ một lần, chỉ chủ gọi được; bỏ quyền chủ thêm thẳng vào bảng.
-- Không thêm bảng, không đổi cách tính tiền: khoản nợ đầu kỳ vẫn tính và bị trừ tiền thu như khoản nợ thường
-- (tiền chỉ định đơn trừ đơn đó trước, rồi nợ cũ nhất; tiền trả trước có sẵn tự trừ vào khoản mới như cũ).
--
-- public.hh86_ghi_no_dau_ky(p_req, p_customer, p_amount, p_arisen_on, p_due_on, p_source, p_evidence, p_note) → json {id, repeat}
--   Thứ tự kiểm: (1) quyền: chỉ chủ, sai thì báo lỗi quyền như RLS (42501), không kèm gì khác; (2) mã lần ghi: đã có khoản cùng mã
--   thì trả về khoản đó (repeat = true) nếu cùng nội dung, khác nội dung thì HH86_REQUEST_CONFLICT; (3) kiểm nghiệp vụ; (4) ghi.
--   Số tiền là số nguyên đồng, lớn hơn 0, ghi hết vào tiền hàng (không tính khoản thu thêm). Ngày phát sinh không sau hôm nay
--   (giờ Việt Nam); hạn trả không trước ngày phát sinh. Khoản ghi qua hàm luôn ở trạng thái "đã đối chiếu" (ok), vì phải có nguồn.
--   Khoản chưa có bằng chứng thì chủ không nhập (giữ ở Sheet), theo quyết định 21/12/2026.
-- Quyền: thu hồi luật cho phép chủ thêm thẳng dòng "nợ đầu kỳ" (receivables_insert). Không còn ai thêm thẳng được dòng nào vào
-- bảng khoản nợ; khoản nợ đơn, phí, hàng hỏng vẫn do máy chủ tự sinh như cũ. Quyền cấp bảng (grant) giữ nguyên.
drop policy receivables_insert on public.receivables;

create or replace function public.hh86_ghi_no_dau_ky(p_req uuid, p_customer uuid, p_amount bigint, p_arisen_on date, p_due_on date,
                                                     p_source text, p_evidence text, p_note text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  x   public.receivables;
  nid uuid;
  ev  text := nullif(btrim(coalesce(p_evidence, '')), '');
  nt  text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not private.has_role('owner') then
    raise exception 'new row violates row-level security policy for table "receivables"' using errcode = '42501';
  end if;
  if p_req is null then
    raise exception 'HH86_OPENING_REQ';
  end if;
  perform pg_advisory_xact_lock(hashtext('hh86_req_id'), hashtext(p_req::text));
  select * into x from public.receivables r where r.req_id = p_req;
  if found then
    if x.source_kind = 'opening' and x.customer_id = p_customer and x.goods_amount = p_amount and x.surcharge_amount = 0
       and x.arisen_on = p_arisen_on and x.due_on = p_due_on and x.evidence_source is not distinct from p_source
       and private.same_text(x.evidence_note, ev) and private.same_text(x.note, nt) then
      return json_build_object('id', x.id, 'repeat', true);
    end if;
    raise exception 'HH86_REQUEST_CONFLICT';
  end if;
  if p_customer is null or not exists (select 1 from public.customers c where c.id = p_customer) then
    raise exception 'HH86_OPENING_CUSTOMER';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'HH86_OPENING_AMOUNT';
  end if;
  if p_arisen_on is null or p_arisen_on > private.vn_today() then
    raise exception 'HH86_OPENING_DATE';
  end if;
  if p_due_on is null or p_due_on < p_arisen_on then
    raise exception 'HH86_OPENING_DUE';
  end if;
  if p_source is null or p_source not in ('bank', 'zalo', 'delivery_note') or ev is null then
    raise exception 'HH86_OPENING_EVIDENCE';
  end if;
  if length(ev) > 500 or length(coalesce(nt, '')) > 500 then
    raise exception 'HH86_OPENING_TEXT_LONG';
  end if;
  insert into public.receivables (customer_id, source_kind, goods_amount, surcharge_amount, arisen_on, due_on, reconcile_status,
                                  note, evidence_source, evidence_note, req_id)
  values (p_customer, 'opening', p_amount, 0, p_arisen_on, p_due_on, 'ok', nt, p_source, ev, p_req)
  returning id into nid;
  return json_build_object('id', nid, 'repeat', false);
end $$;
revoke all on function public.hh86_ghi_no_dau_ky(uuid, uuid, bigint, date, date, text, text, text) from public, anon;
grant execute on function public.hh86_ghi_no_dau_ky(uuid, uuid, bigint, date, date, text, text, text) to authenticated;
comment on function public.hh86_ghi_no_dau_ky(uuid, uuid, bigint, date, date, text, text, text) is
  'Ghi một khoản nợ đầu kỳ (21/12/2026). Chỉ chủ. Gửi lại cùng mã lần ghi: trả về khoản đã có, không tạo khoản thứ hai.';
