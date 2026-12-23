'use client';

// The estate agents of a home search (Settings), for both apps: the list with
// each one's listings, the add and edit fields, and the delete.

import { useState } from 'react';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { envRandomUUID } from '../../data/store-environment';
import { agents$, apartmentAgents$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { dialog } from '../../dialog-store';
import type { Agent } from '../../types';
import { pickAgentColor } from '../calendar/calendar-overlap';

const listings = (count: number) => `${count} listing${count !== 1 ? 's' : ''}`;

interface AgentFields {
  name: string;
  phone: string;
  notes: string;
}
const EMPTY: AgentFields = { name: '', phone: '', notes: '' };

export function useAgentsManager(groupId: string | null | undefined, currentUserId: string | null | undefined) {
  const store$ = agents$(groupId);
  const linksStore$ = apartmentAgents$(groupId);
  useReconnectSync(store$);
  useReconnectSync(linksStore$);
  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(store$, currentUserId);
  const agents = useRows(store$);
  const links = useRows(linksStore$);
  /** The open fields: 'new', an agent's id, or null. */
  const [openId, setOpenId] = useState<string | null>(null);
  /** What is typed for each. A new agent's fields stay when another one is opened in between. */
  const [drafts, setDrafts] = useState<Record<string, AgentFields>>({});
  const fields = (openId && drafts[openId]) || EMPTY;
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Agent | null>(null);

  const start = (id: string, from: AgentFields) => {
    setOpenId(id);
    // An agent on the list always opens as it is now: someone else may have changed it since.
    setDrafts((d) => ({ ...d, [id]: (id === 'new' && d.new) || from }));
    setError(null);
  };
  const cancel = () => {
    if (openId) setDrafts(({ [openId]: _dropped, ...rest }) => rest);
    setOpenId(null);
  };

  return {
    rows: agents.map((agent) => {
      const count = links.filter((l) => l.agent_id === agent.id).length;
      return {
        agent,
        editing: openId === agent.id,
        meta: [agent.phone, count > 0 ? listings(count) : null].filter(Boolean).join(' · '),
        view: () => setDetail(agent),
        edit: () => start(agent.id, { name: agent.name, phone: agent.phone ?? '', notes: agent.notes ?? '' }),
        remove: async () => {
          if (count > 0) {
            setError(`${agent.name} is on ${listings(count)}. Unassign them first.`);
            return;
          }
          setError(null);
          if (await dialog.confirm({ title: `Delete agent "${agent.name}"?`, destructive: true })) softDeleteRow(agent.id);
        },
      };
    }),
    adding: openId === 'new',
    add: () => start('new', EMPTY),
    cancel,
    fields,
    set: (patch: Partial<AgentFields>) => openId && setDrafts((d) => ({ ...d, [openId]: { ...(d[openId] ?? EMPTY), ...patch } })),
    save: () => {
      const saved = { name: fields.name.trim(), phone: fields.phone.trim() || null, notes: fields.notes.trim() || null };
      if (!saved.name || !openId || !groupId) return;
      setError(null);
      if (openId === 'new') {
        writeRow({
          id: envRandomUUID(),
          user_id: currentUserId ?? '',
          group_id: groupId,
          ...saved,
          color: pickAgentColor(agents),
          deleted: false,
          // Null times mark it new for the store.
          created_at: null as unknown as string,
          updated_at: null as unknown as string,
        });
      } else {
        patchRow(openId, saved);
      }
      cancel();
    },
    error,
    detail,
    closeDetail: () => setDetail(null),
  };
}
