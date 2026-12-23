'use client';

// Settings > Assistant > Telegram on both apps. A person links their Telegram
// account with a one-time code. While a code shows, the panel checks every few
// seconds, so it turns to "Linked" by itself.

import { useEffect, useState } from 'react';
import { appToast } from '../../app-toast';
import { useServerSetting } from '../../data/use-server-setting';
import { useAwakeInterval } from '../../hooks/use-awake-interval';
import type { AssistantApi, AssistantTelegramCode, AssistantTelegramStatus } from './assistant-api';

const CHECK_MS = 4000;

export function useAssistantTelegram(api: AssistantApi) {
  const { value: status, busy, reload, run, replace } = useServerSetting<AssistantTelegramStatus>(api.telegramStatus);
  const [code, setCode] = useState<AssistantTelegramCode | null>(null);
  const linked = !!status?.linked;
  useEffect(() => {
    if (linked) setCode(null);
  }, [linked]);

  useAwakeInterval(
    () => {
      if (!code) return;
      if (Date.parse(code.expiresAt) < Date.now()) setCode(null);
      else void reload();
    },
    CHECK_MS,
    !!code,
  );

  return {
    status,
    code,
    busy: busy !== null,
    /** How the panel names the bot. */
    bot: status?.botUsername ? `@${status.botUsername}` : 'the bot',
    makeCode: () => run(async () => setCode(await api.telegramLinkCode()), { failed: 'Could not make a code.' }),
    unlink: () =>
      run(
        async () => {
          await api.telegramUnlink();
          replace((s) => ({ ...s, linked: null }));
          appToast.message('Telegram disconnected.');
        },
        { failed: 'Could not disconnect.' },
      ),
  };
}
