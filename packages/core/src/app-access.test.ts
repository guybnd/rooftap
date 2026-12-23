import { describe, expect, it } from 'vitest';
import { APP_ACCESS_LEVELS, appAccessAllows, parseAppAccess, storedAppAccess } from './app-access';
import { MCP_TOOLS } from './mcp-tools';

describe('app access levels', () => {
  const allowed = (access: 'read' | 'files' | 'full') => MCP_TOOLS.filter((t) => appAccessAllows(access, t)).map((t) => t.name);

  it('read only gets exactly the read tools', () => {
    expect(allowed('read')).toEqual(MCP_TOOLS.filter((t) => t.kind === 'read').map((t) => t.name));
  });

  // The whole list on purpose: a tool newly marked addsFile must be added here by hand.
  it('read and add files adds only the tools that add a file', () => {
    expect(allowed('files').filter((n) => !allowed('read').includes(n))).toEqual(['upload_document', 'start_upload', 'finish_upload']);
  });

  it('full access gets every tool', () => {
    expect(allowed('full')).toHaveLength(MCP_TOOLS.length);
  });

  it('marks only write tools as adding a file', () => {
    expect(MCP_TOOLS.filter((t) => t.addsFile && t.kind !== 'write')).toEqual([]);
  });

  it('keeps full access for a row from before the levels, and gives the least to a value it does not know', () => {
    expect(storedAppAccess({})).toBe('full');
    for (const l of APP_ACCESS_LEVELS) expect(storedAppAccess({ access: l.value })).toBe(l.value);
    for (const access of [null, '', 'admin', 1]) expect(storedAppAccess({ access })).toBe('read');
  });

  it('refuses a level that is not one', () => {
    for (const v of [undefined, null, 'FULL', 'admin', {}, ['full']]) expect(parseAppAccess(v)).toBeNull();
  });
});
