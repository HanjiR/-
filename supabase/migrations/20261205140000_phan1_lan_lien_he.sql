-- HH86 Food — Phần 1: màn Hôm nay với Đã nhắc, Hẹn ngày, Ghi phản hồi (chủ chọn cách A, 05/12/2026).
-- Thêm:
--   1. Bảng public.contacts ("lần liên hệ"): mỗi lần bấm Đã nhắc, Hẹn ngày hoặc Ghi phản hồi là một dòng.
--      Đã ghi thì không sửa, không xóa. Ghi sai thì ghi thêm một dòng mới.
--   2. Cột settings.hide_days: số ngày tạm ẩn khách vừa nhắc khỏi màn Hôm nay (mặc định 2).
-- Không đụng bảng đơn, bảng tiền, bảng sản phẩm. Ngày khách hẹn trả nằm trong dòng liên hệ, không ghi đè bảng công nợ.

-- 1. Số ngày tạm ẩn ------------------------------------------------------------------
alter table public.settings
  add column hide_days integer not null default 2 check (hide_days between 0 and 30);
comment on column public.settings.hide_days is 'Số ngày tạm ẩn khách vừa nhắc khỏi màn Hôm nay. Chỉ chủ sửa.';

-- 2. Bảng lần liên hệ ------------------------------------------------------------------
create table public.contacts (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references public.customers (id),
  contacted_at     timestamptz not null default now(),
  task_group       text not null check (task_group in ('debt', 'buy', 'care')),
  action           text not null check (action in ('reminded', 'scheduled', 'response')),
  channel          text not null default 'call' check (channel in ('call', 'zalo', 'facebook', 'shop')),
  response_code    text check (response_code ~ '^[a-z0-9_]+$'),
  customer_said    text check (length(customer_said) <= 1000),
  next_step        text check (length(next_step) <= 500),
  call_back_on     date,
  promised_pay_on  date,
  outcome          text check (outcome in ('not_yet', 'bought', 'lost')),
  lost_reason      text check (length(lost_reason) <= 500),
  care_step        text check (length(care_step) <= 50),
  created_at       timestamptz not null default now(),
  created_by       uuid default auth.uid(),
  check (outcome is distinct from 'lost' or length(btrim(coalesce(lost_reason, ''))) > 0),
  check (promised_pay_on is null or task_group = 'debt'),
  check (action <> 'scheduled' or call_back_on is not null)
);
comment on table public.contacts is 'Lần liên hệ khách: Đã nhắc, Hẹn ngày, Ghi phản hồi. Không sửa, không xóa.';
comment on column public.contacts.task_group is 'Nhóm việc: debt = khách công nợ, buy = đến thời điểm mua, care = khách mới cần chăm.';
comment on column public.contacts.action is 'reminded = bấm Đã nhắc, scheduled = Hẹn ngày gọi lại, response = Ghi phản hồi.';
comment on column public.contacts.response_code is 'Loại câu trả lời của khách (mã trong file ngôn ngữ; sau này nối bảng kịch bản).';
comment on column public.contacts.promised_pay_on is 'Ngày khách hẹn trả tiền (chỉ nhóm công nợ).';
comment on column public.contacts.outcome is 'Kết quả với khách tiềm năng: not_yet = chưa mua, bought = mua, lost = không mua (bắt buộc lý do).';
comment on column public.contacts.care_step is 'Mốc chăm. Để trống ở phần 1, dùng sau mốc kiểm tra 2 tuần.';

create index contacts_customer_idx on public.contacts (customer_id, contacted_at desc);
create index contacts_created_by_idx on public.contacts (created_by);

-- 3. Quy tắc ------------------------------------------------------------------------------
-- Thêm: giờ liên hệ do máy chủ ghi (không ghi lùi ngày); ngày hẹn không được trước hôm nay (giờ Việt Nam).
-- Sửa: không ai sửa được.
create or replace function private.contacts_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  r     text := private.effective_role();
begin
  if tg_op = 'UPDATE' then
    raise exception 'HH86_CONTACT_LOCKED' using hint = 'Lần liên hệ đã ghi không sửa được. Ghi thêm một dòng mới.';
  end if;
  if r <> 'system' then
    new.contacted_at := now();
  end if;
  if new.call_back_on < today or new.promised_pay_on < today then
    raise exception 'HH86_DATE_IN_PAST';
  end if;
  new.customer_said := nullif(btrim(new.customer_said), '');
  new.next_step     := nullif(btrim(new.next_step), '');
  new.lost_reason   := nullif(btrim(new.lost_reason), '');
  return new;
end $$;

create trigger a_block_delete before delete on public.contacts
  for each row execute function private.block_delete();
create trigger a_block_truncate before truncate on public.contacts
  for each statement execute function private.block_delete();
create trigger b_stamp_created before insert or update on public.contacts
  for each row execute function private.stamp_created();
create trigger c_guard before insert or update on public.contacts
  for each row execute function private.contacts_guard();
create trigger z_audit after insert or update on public.contacts
  for each row execute function private.audit();

-- 4. Phân quyền -------------------------------------------------------------------------
-- Xem: chủ, kế toán: tất cả; bán hàng: khách mình phụ trách; marketing: không.
-- Ghi: chủ: tất cả; bán hàng: khách mình phụ trách; kế toán: chỉ nhóm công nợ (kế toán được sửa ngày hẹn trả).
-- Không ai sửa hay xóa.
alter table public.contacts enable row level security;
grant select, insert on public.contacts to authenticated;

create policy contacts_select on public.contacts for select to authenticated
  using (private.can_see_customer(customer_id));
create policy contacts_insert on public.contacts for insert to authenticated
  with check (
    (private.has_role('owner') and private.can_see_customer(customer_id))
    or (private.has_role('sales') and private.can_see_customer(customer_id))
    or (private.has_role('accountant') and task_group = 'debt' and private.can_see_customer(customer_id))
  );
