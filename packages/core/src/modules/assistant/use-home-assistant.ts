'use client';

// Settings > Assistant > Home Assistant on both apps. Everyone sees whether it
// is connected; owners connect it, set what the assistant may do there, switch
// single tools off and disconnect. The token never comes back from the server.

import { useCallback, useEffect, useState } from 'react';
import { appToast } from '../../app-toast';
import { useServerSetting } from '../../data/use-server-setting';
import { errorText } from '../../error-text';
import { useModules } from '../../modules-store';
import { HOME_ASSISTANT_HELP } from '../../settings-parts';
import type { TrustLevel } from './assistant';
import type { AssistantApi } from './assistant-api';
import { homeAssistantToolAllowed, type HomeAssistantStatus, type HomeAssistantToolInfo } from './home-assistant';

/** The panel's line under its title. */
export function homeAssistantDescription(status: HomeAssistantStatus): string {
  if (status.connection) {
    return "The assistant can check and control the devices you expose to Assist. Home Assistant changes can't be undone from Rooftap.";
  }
  return status.isOwner ? HOME_ASSISTANT_HELP : 'An owner can connect Home Assistant so the assistant can check and control your home.';
}

/** `allowedTools` with one tool switched on or off; null means every tool. */
export function withHomeAssistantTool(tools: HomeAssistantToolInfo[], allowed: string[] | null, name: string, on: boolean): string[] | null {
  const current = tools.map((t) => t.name).filter((n) => homeAssistantToolAllowed(n, allowed));
  const next = on ? [...new Set([...current, name])] : current.filter((n) => n !== name);
  return next.length === tools.length ? null : next;
}

export function useHomeAssistant(api: AssistantApi) {
  const supported = useModules().server('assistant.home-assistant');
  const { value: status, busy, error, setError, change, run, replace } = useServerSetting<HomeAssistantStatus>(api.homeAssistant, {
    enabled: supported,
  });
  const [tools, setTools] = useState<HomeAssistantToolInfo[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');

  const connection = status?.connection ?? null;
  const connected = !!connection;
  const owner = !!status?.isOwner;

  const loadTools = useCallback(async () => {
    try {
      setTools((await api.homeAssistantTools()).tools);
    } catch (err) {
      setError(errorText(err, "Couldn't reach Home Assistant."));
    }
  }, [api, setError]);
  useEffect(() => {
    if (owner && connected && !tools) void loadTools();
  }, [owner, connected, tools, loadTools]);

  const save = (patch: (c: NonNullable<HomeAssistantStatus['connection']>) => { trust?: TrustLevel; allowedTools?: string[] | null }) => {
    if (!connection) return;
    void change(
      (s) => (s.connection ? { ...s, connection: { ...s.connection, ...patch(s.connection) } } : s),
      async (next) => (next.connection ? (await api.saveHomeAssistant(patch(next.connection))).status : next),
    );
  };

  return {
    /** Null while there is nothing to show: still loading, or a server from before Home Assistant. */
    status: supported ? status : null,
    connection,
    /** The address as the panel names it, without its scheme or path. */
    host: connection ? (/^[a-z]+:\/\/([^/]+)/i.exec(connection.url)?.[1] ?? connection.url) : '',
    owner,
    tools,
    busy: busy !== null,
    error,
    editing,
    /** Opens the form again on the address in use. */
    edit: () => {
      setUrl(connection?.url ?? '');
      setEditing(true);
    },
    cancelEdit: () => setEditing(false),
    url,
    setUrl,
    token,
    setToken,
    showForm: !!status && owner && status.canStore && (!connection || editing),
    canConnect: busy === null && !!url.trim() && (connected || !!token.trim()),
    connect: () =>
      run(
        async () => {
          const res = await api.saveHomeAssistant({ url, token: token || undefined });
          replace(res.status);
          if (res.tools) setTools(res.tools);
          // Saved again without a token, the answer has no tools: ask, in case the first try failed.
          else if (connected && !tools) void loadTools();
          setEditing(false);
          setToken('');
          appToast.success(connection ? 'Home Assistant updated' : 'Home Assistant connected');
        },
        { failed: "Couldn't connect.", show: 'inline' },
      ),
    disconnect: () =>
      run(
        async () => {
          await api.disconnectHomeAssistant();
          replace((s) => ({ ...s, connection: null }));
          setTools(null);
          appToast.message('Home Assistant disconnected.');
        },
        { failed: 'Could not disconnect.' },
      ),
    setTrust: (trust: TrustLevel) => save(() => ({ trust })),
    toggleTool: (name: string, on: boolean) => {
      if (tools) save((c) => ({ allowedTools: withHomeAssistantTool(tools, c.allowedTools, name, on) }));
    },
  };
}
