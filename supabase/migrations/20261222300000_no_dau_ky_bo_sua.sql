-- Nợ đầu kỳ, việc 3 (chủ DUYỆT bản gọn 21/12/2026): bỏ khoản ghi nhầm; sửa hạn trả, nguồn, ghi chú. Không thêm bảng, không đổi
-- cách tính tiền, không xóa dòng nào.
--   public.hh86_bo_no_dau_ky(p_id, p_reason) → json {status, repeat}: chỉ chủ (sai thì lỗi quyền 42501). Bắt buộc lý do
--   (HH86_OPENING_VOID_REASON). Chỉ khoản nợ đầu kỳ (HH86_OPENING_NOT_FOUND). Đã có tiền trừ vào khoản đó (bất kỳ dòng trừ tiền nào)
--   thì không cho bỏ (HH86_OPENING_HAS_PAYMENT). Khóa khách trước (cùng thứ tự với ghi thu) để không có tiền chen vào giữa lúc kiểm
--   và lúc bỏ. Bỏ = ghi "đã bỏ" (voided_at, voided_by, void_reason), khoản tính bằng 0, dòng vẫn giữ, nhật ký ghi lần sửa.
--   Gửi lại cùng lý do: trả về "đã bỏ" (repeat = true); khác lý do: HH86_REQUEST_CONFLICT.
--   Số tiền không sửa được (như cũ): sai thì bỏ rồi nhập lại.
--   Sửa thẳng trên bảng (có nhật ký như cũ): chủ sửa thêm được nguồn và ghi chú bằng chứng của nợ đầu kỳ (không để trống được,
--   chốt việc 1); hạn trả, ghi chú như cũ. Kế toán, bán hàng không sửa được nguồn / ghi chú bằng chứng. Lý do bỏ không ai sửa thẳng.
create or replace function private.receivables_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r text := private.effective_role();
begin
  if (new.voided_at, new.voided_by, new.voided_reversal_id) is distinct from (old.voided_at, old.voided_by, old.voided_reversal_id) then
    if current_user in ('anon', 'authenticated')
       or (coalesce(current_setting('hh86.reversal', true), '') = '' and coalesce(current_setting('hh86.shipping', true), '') = ''
           and coalesce(current_setting('hh86.rg', true), '') = ''
           and coalesce(current_setting('hh86.opening', true), '') = '')
       or old.voided_at is not null then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    -- Bỏ nợ đầu kỳ ghi nhầm (21/12/2026): chỉ qua hàm hh86_bo_no_dau_ky, đúng khoản đó, có lý do.
    if coalesce(current_setting('hh86.opening', true), '') <> '' then
      if current_setting('hh86.opening', true) <> old.id::text or old.source_kind <> 'opening'
         or new.void_reason is null or btrim(new.void_reason) = '' or new.voided_reversal_id is not null
         or not private.only_changed(to_jsonb(old), to_jsonb(new), array['voided_at', 'voided_by', 'void_reason', 'total_amount']) then
        raise exception 'HH86_FIELD_NOT_ALLOWED';
      end if;
      return new;
    end if;
    if not private.only_changed(to_jsonb(old), to_jsonb(new), array['voided_at', 'voided_by', 'voided_reversal_id', 'total_amount']) then
      raise exception 'HH86_FIELD_NOT_ALLOWED';
    end if;
    return new;
  end if;
  if (new.source_kind, new.order_id, new.shipping_id, new.returned_goods_id)
     is distinct from (old.source_kind, old.order_id, old.shipping_id, old.returned_goods_id) then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  if new.void_reason is distinct from old.void_reason then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  if r = 'system' then
    return new;
  end if;
  -- Nguồn và ghi chú bằng chứng chỉ có ở nợ đầu kỳ, chỉ chủ sửa (21/12/2026).
  if (new.evidence_source, new.evidence_note) is distinct from (old.evidence_source, old.evidence_note)
     and (r <> 'owner' or old.source_kind <> 'opening') then
    raise exception 'HH86_FIELD_NOT_ALLOWED';
  end if;
  if r = 'owner' and private.only_changed(to_jsonb(old), to_jsonb(new),
       array['due_on', 'promised_pay_on', 'reconcile_status', 'note', 'total_amount', 'evidence_source', 'evidence_note']) then
    return new;
  end if;
  if r = 'accountant' and private.only_changed(to_jsonb(old), to_jsonb(new),
       array['due_on', 'promised_pay_on', 'total_amount']) then
    return new;
  end if;
  raise exception 'HH86_FIELD_NOT_ALLOWED';
end $$;

create or replace function public.hh86_bo_no_dau_ky(p_id uuid, p_reason text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  x   public.receivables;
  rs  text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not private.has_role('owner') then
    raise exception 'permission denied for table receivables' using errcode = '42501';
  end if;
  -- Khóa khách trước, rồi khoản nợ (cùng thứ tự khóa với ghi thu, trừ tiền trả trước).
  perform 1 from public.customers c where c.id = (select r.customer_id from public.receivables r where r.id = p_id) for update;
  select * into x from public.receivables r where r.id = p_id for update;
  if not found or x.source_kind <> 'opening' then
    raise exception 'HH86_OPENING_NOT_FOUND';
  end if;
  if x.voided_at is not null then
    if private.same_text(x.void_reason, rs) then
      return json_build_object('status', 'voided', 'repeat', true);
    end if;
    raise exception 'HH86_REQUEST_CONFLICT';
  end if;
  if rs is null then
    raise exception 'HH86_OPENING_VOID_REASON';
  end if;
  if length(rs) > 500 then
    raise exception 'HH86_OPENING_TEXT_LONG';
  end if;
  if exists (select 1 from public.payment_allocations pa where pa.receivable_id = p_id) then
    raise exception 'HH86_OPENING_HAS_PAYMENT';
  end if;
  perform set_config('hh86.opening', p_id::text, true);
  update public.receivables r set voided_at = now(), voided_by = auth.uid(), void_reason = rs where r.id = p_id;
  perform set_config('hh86.opening', '', true);
  return json_build_object('status', 'voided', 'repeat', false);
end $$;
revoke all on function public.hh86_bo_no_dau_ky(uuid, text) from public, anon;
grant execute on function public.hh86_bo_no_dau_ky(uuid, text) to authenticated;
comment on function public.hh86_bo_no_dau_ky(uuid, text) is
  'Bỏ một khoản nợ đầu kỳ ghi nhầm (21/12/2026). Chỉ chủ, bắt buộc lý do, không xóa, có nhật ký; đã có tiền trừ vào thì không cho bỏ.';
