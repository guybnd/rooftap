'use client';
import { useModules } from './modules-store';
import { helperAvailable, moduleHelper } from './module-helpers';

/** Whether the screen has a helper row at all: cheap, no brief is read. */
export function useHelperOn(module: string): boolean {
  const modules = useModules();
  return helperAvailable(module, (id) => modules.isEnabled(id)) && modules.server('assistant.helpers') && !!moduleHelper(module);
}
