'use client';

// Assets (HOUP-836 Places, HOUP-873 Cars): what is assigned to a place or a
// car. Local-first like every group store, so the screen works with no
// signal. A link can vanish from this person's view when its to-do or policy
// goes "Just me" (row-level security), hence privateRows.

import { createGroupStore } from '../create-group-store';
import type { AssetLink } from '../../asset-links/asset-links';

export const assetLinks$ = createGroupStore<AssetLink>({
  collection: 'asset_links',
  storageName: 'asset_links',
  requiredFields: ['asset_type', 'asset_id', 'entity_type', 'entity_id'],
  privateRows: true,
});
