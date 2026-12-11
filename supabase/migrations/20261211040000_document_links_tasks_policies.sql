-- HOUP-835: files on to-dos and on insurance policies.
-- Additive: the entity_type check only widens, so code that predates it is
-- unaffected. Each policy's single document_id is copied into document_links;
-- the column stays for older apps.

alter table document_links drop constraint if exists document_links_entity_type_check;
alter table document_links add constraint document_links_entity_type_check
  check (entity_type in ('cost_item', 'grocery_session', 'setup_item', 'recipe', 'event', 'household_task', 'insurance_policy'));

insert into document_links (document_id, group_id, entity_type, entity_id, link_role)
select p.document_id, p.group_id, 'insurance_policy', p.id, 'policy'
from insurance_policies p
join documents d on d.id = p.document_id and d.group_id = p.group_id
where p.document_id is not null and not p.deleted and not d.deleted
on conflict (document_id, entity_type, entity_id) do nothing;
