-- HOUP-835 follow-up, Guy's security rule (Dec 11): a file link is seen only
-- by people who can see the item it hangs on, and a link checks that both ends
-- are in the same household.
--
-- Before this, any household member could read every document_links row, so
-- a link on someone's "Just me" to-do, policy, event or setup item showed that
-- the item exists. Reading a link now reads the item's own table as the person
-- asking, so the item's row-level security decides. Links on costs, grocery
-- sessions and recipes have no private items and stay visible to the household.
-- A kind of link this policy does not name is hidden until it is added here.
--
-- A new link must name a document of its own household, and an item of its
-- own household that the person can see. The apps save some items (a new
-- event, a scanned recipe) to their local store first and link the file at
-- once, so an item the server does not have yet is allowed; its link shows
-- once the item arrives. A random item id can't be aimed at another household's
-- future row. Tolerant of older code: the apps only link items the person sees.

-- Where an item is, ignoring row-level security: 'missing', 'same' (in this
-- household) or 'other'. Answers only a member of p_group (null otherwise),
-- and says nothing more about the item.
create or replace function public.document_link_item_place(p_type text, p_id uuid, p_group uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when not is_group_member(p_group) then null
    when g is null then 'missing'
    when g = p_group then 'same'
    else 'other'
  end
  from (
    select case p_type
      when 'household_task' then (select group_id from household_tasks where id = p_id)
      when 'insurance_policy' then (select group_id from insurance_policies where id = p_id)
      when 'event' then (select group_id from events where id = p_id)
      when 'setup_item' then (select group_id from setup_items where id = p_id)
      when 'cost_item' then (select group_id from cost_items where id = p_id)
      when 'grocery_session' then (select group_id from grocery_sessions where id = p_id)
      when 'recipe' then (select group_id from recipes where id = p_id)
    end as g
  ) item;
$$;
revoke execute on function public.document_link_item_place(text, uuid, uuid) from public, anon;
grant execute on function public.document_link_item_place(text, uuid, uuid) to authenticated, service_role;

drop policy if exists "Group members can manage document links" on document_links;
create policy "Group members can manage document links"
  on document_links for all
  using (
    is_group_member(group_id)
    and case entity_type
      when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id and i.group_id = document_links.group_id)
      when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id and i.group_id = document_links.group_id)
      when 'event' then exists (select 1 from events i where i.id = entity_id and i.group_id = document_links.group_id)
      when 'setup_item' then exists (select 1 from setup_items i where i.id = entity_id and i.group_id = document_links.group_id)
      when 'cost_item' then true
      when 'grocery_session' then true
      when 'recipe' then true
      else false
    end
    -- An item still on its way from a device: the link shows (it reveals
    -- nothing), and hides itself if the item turns out to be someone's private one.
    or (is_group_member(group_id) and document_link_item_place(entity_type, entity_id, group_id) = 'missing')
  )
  with check (
    is_group_member(group_id)
    and exists (select 1 from documents d where d.id = document_id and d.group_id = document_links.group_id)
    and case document_link_item_place(entity_type, entity_id, group_id)
      when 'missing' then entity_type in ('household_task', 'insurance_policy', 'event', 'setup_item', 'cost_item', 'grocery_session', 'recipe')
      when 'same' then case entity_type
        when 'household_task' then exists (select 1 from household_tasks i where i.id = entity_id)
        when 'insurance_policy' then exists (select 1 from insurance_policies i where i.id = entity_id)
        when 'event' then exists (select 1 from events i where i.id = entity_id)
        when 'setup_item' then exists (select 1 from setup_items i where i.id = entity_id)
        else true
      end
      else false
    end
  );
