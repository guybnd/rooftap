import { defineModule } from '../../module-manifest';

export const documentsModule = defineModule({
  id: 'documents',
  label: 'Documents',
  description: 'Warranties, receipts and paperwork, filed in folders.',
  feeds: 'Files receipts and warranties next to your costs',
  askStarters: [{ text: "When does the car insurance renew?", with: [], needsData: true }],
  iconId: 'folder-open',
  defaultEnabled: true,
  enhances: ['costs', 'setup', 'groceries'],
  section: {
    label: 'Documents',
    shortLabel: 'Docs',
    basePath: '/documents',
    acceptsShares: false,
    navItems: [
      { href: '/documents', label: 'All Documents', iconId: 'folder-open', accent: true },
    ],
    // Cobalt (Guy's pick, Dec 7): slate made the whole Pop page grey.
    hue: '#2D5BFF',
  },
  tables: {
    documents: { reach: { tools: ['find_documents', 'read_document', 'upload_document', 'finish_upload', 'update_documents'] }, sync: ['documents'] },
    document_folders: { reach: { tools: ['find_documents', 'upload_document', 'finish_upload', 'update_documents', 'create_document_folder', 'update_document_folder'] } },
    document_links: { reach: { tools: ['link_document', 'unlink_document', 'get_tasks', 'get_insurance_policies'] } },
    pending_uploads: { reach: { tools: ['start_upload', 'finish_upload'] } },
    cost_documents: { reach: { none: 'Receipt files from before Documents; new receipts are documents.' } },
  },
  reminders: [{ kind: 'document', prefix: 'doc-reminder', href: '/documents' }],
  tools: [
    { name: 'find_documents', kind: 'read', outside: 'names' },
    { name: 'read_document', kind: 'read', outside: 'text' },
    { name: 'upload_document', kind: 'write', addsFile: true },
    { name: 'start_upload', kind: 'write', addsFile: true },
    { name: 'finish_upload', kind: 'write', addsFile: true },
    { name: 'update_documents', kind: 'write' },
    { name: 'create_document_folder', kind: 'write' },
    { name: 'update_document_folder', kind: 'write' },
    { name: 'link_document', kind: 'write' },
    { name: 'unlink_document', kind: 'write' },
  ],
  slots: ['search'],
});
