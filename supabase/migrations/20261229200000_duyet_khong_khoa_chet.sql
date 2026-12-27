-- C02 (Codex 27/12/2026, chủ DUYỆT sửa 27/12/2026; docs/plan.md): app cũ 9cd7d82 và app mới cùng duyệt một yêu cầu điều chỉnh thì khóa chết (40P01).
-- App cũ sửa thẳng order_adjustments: khóa bản ghi điều chỉnh TRƯỚC, chốt của bảng mới khóa các dòng của đơn. App mới (private.duyet_khop) khóa các dòng
-- của đơn trước, lệnh duyệt mới khóa bản ghi. App cũ còn nằm trong máy người dùng nên không đổi được thứ tự của nó; chỉ đổi phía app mới.
-- Nay duyet_khop lấy đủ khóa của đơn một lượt: các dòng của đơn, rồi MỌI bản ghi điều chỉnh của đơn (lệnh duyệt có thể tính lại cả bản ghi đi cùng nhóm).
-- Bản ghi nào đang bị máy khác giữ thì thả hết khóa, đợi máy đó xong, rồi lấy lại từ đầu: không bao giờ vừa giữ khóa vừa đợi bản ghi điều chỉnh.
-- Có đủ khóa mới đọc lại và so số gốc (private.dieu_chinh_khop) như trước. Không đổi chốt, không đổi quyền, không đổi công thức tiền, không sửa dữ liệu.
create or replace function private.duyet_khop(p_ids uuid[], p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare oid uuid; n integer; m integer; r record; lan integer := 0; co_dong boolean; du boolean := false;
begin
  if not private.has_role('owner', 'accountant') then
    raise exception 'HH86_NOT_ALLOWED' using errcode = '42501';
  end if;
  select count(*), count(distinct l.order_id), min(l.order_id::text)::uuid into n, m, oid
    from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where a.id = any (p_ids);
  if n = 0 or n <> cardinality(p_ids) or m <> 1 then
    raise exception 'HH86_BAD_INPUT';
  end if;
  while not du loop
    lan := lan + 1;
    if lan > 50 then   -- máy khác liên tục ghi vào đúng đơn này: chưa duyệt gì, báo xem lại đơn
      raise exception 'HH86_DU_LIEU_DA_DOI';
    end if;
    co_dong := false;
    begin
      perform 1 from public.order_lines l where l.order_id = oid order by l.id for update;
      co_dong := true;
      perform 1 from public.order_adjustments a where a.order_line_id in (select l.id from public.order_lines l where l.order_id = oid) order by a.id for update nowait;
      du := true;
    exception when lock_not_available then   -- khối này bị hủy nên mọi khóa vừa lấy đã thả
      if not co_dong then   -- hết giờ đợi (lock_timeout) ở các dòng của đơn: báo lỗi như trước
        raise;
      end if;
    end;
    if not du then
      -- Đợi từng bản ghi một, lấy được là thả ngay, nên lúc đợi không giữ khóa nào.
      for r in select a.id from public.order_adjustments a join public.order_lines l on l.id = a.order_line_id where l.order_id = oid order by a.id loop
        begin
          perform 1 from public.order_adjustments a where a.id = r.id for update;
          raise exception using errcode = 'HH86W', message = 'thả khóa';
        exception when sqlstate 'HH86W' then null;
        end;
      end loop;
    end if;
  end loop;
  perform private.dieu_chinh_khop(oid, p);
end $$;
