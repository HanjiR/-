-- Nợ đầu kỳ, việc 1 (chủ DUYỆT bản gọn 21/12/2026): thêm cột vào bảng khoản nợ. Không thêm bảng (sao lưu vẫn 31 bảng),
-- không đổi quyền ở file này, không đổi cách tính tiền, không sửa dữ liệu cũ.
--   evidence_source  nguồn bằng chứng của khoản nợ đầu kỳ: 'bank' (sao kê), 'zalo' (tin nhắn Zalo), 'delivery_note' (phiếu giao).
--   evidence_note    ghi chú bằng chứng (ví dụ: ngày sao kê, tin nhắn ngày nào). Tối đa 500 ký tự.
--   req_id           mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; không đổi được sau khi ghi.
--   void_reason      lý do bỏ khoản ghi nhầm (dùng ở việc 3). Tối đa 500 ký tự.
-- Khoản nợ đầu kỳ mới (hoặc sửa nguồn / ghi chú bằng chứng) mà thiếu nguồn hoặc ghi chú: máy chủ từ chối (HH86_OPENING_EVIDENCE).
-- Dùng chốt (trigger) chứ không dùng ràng buộc CHECK: dòng cũ không có nguồn vẫn giữ nguyên, vẫn sửa được hạn trả;
-- khôi phục sao lưu (tắt trigger lúc nạp) không bị chặn bởi dòng cũ.
alter table public.receivables add column evidence_source text check (evidence_source in ('bank', 'zalo', 'delivery_note'));
alter table public.receivables add column evidence_note text check (length(evidence_note) <= 500);
alter table public.receivables add column req_id uuid;
alter table public.receivables add constraint receivables_req_id_key unique (req_id);
alter table public.receivables add column void_reason text check (length(void_reason) <= 500);
comment on column public.receivables.evidence_source is 'Nguồn bằng chứng của nợ đầu kỳ: bank = sao kê, zalo = tin nhắn Zalo, delivery_note = phiếu giao (21/12/2026).';
comment on column public.receivables.evidence_note is 'Ghi chú bằng chứng của nợ đầu kỳ (bắt buộc với nợ đầu kỳ ghi từ 21/12/2026).';
comment on column public.receivables.req_id is 'Mã lần ghi do app tạo khi mở ô ghi; duy nhất khi có giá trị; gửi lại cùng mã không tạo khoản mới.';
comment on column public.receivables.void_reason is 'Lý do bỏ khoản nợ đầu kỳ ghi nhầm (bắt buộc khi bỏ).';

create trigger a_req_id_fixed before update on public.receivables for each row execute function private.req_id_fixed();

create or replace function private.receivables_opening_evidence() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.source_kind = 'opening'
     and (tg_op = 'INSERT' or (new.evidence_source, new.evidence_note) is distinct from (old.evidence_source, old.evidence_note))
     and (new.evidence_source is null or new.evidence_note is null or btrim(new.evidence_note) = '') then
    raise exception 'HH86_OPENING_EVIDENCE';
  end if;
  if new.evidence_note is not null then
    new.evidence_note := btrim(new.evidence_note);
  end if;
  return new;
end $$;
revoke all on function private.receivables_opening_evidence() from public, anon, authenticated;
create trigger a_opening_evidence before insert or update on public.receivables
  for each row execute function private.receivables_opening_evidence();
