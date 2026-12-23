import { beforeEach, describe, expect, it, vi } from "vitest";

const getSessionUserMock = vi.fn();
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: getSessionUserMock }));
vi.mock("@/lib/server-modules", () => ({ requireModules: async () => null }));
const member = { select: () => member, eq: () => member, limit: () => member, maybeSingle: async () => ({ data: { group_id: "g1", role: "member" } }) };
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => member }) }));
vi.mock("@/lib/mcp/tool-kit", () => ({ personToday: async () => "2026-12-22" }));

const resolveAiKeyMock = vi.fn();
const recordAiReadMock = vi.fn();
vi.mock("@/lib/ai/access", async () => {
  class AiBlockedError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return { AiBlockedError, resolveAiKey: resolveAiKeyMock, recordAiRead: recordAiReadMock };
});

const readWithModelMock = vi.fn();
vi.mock("@/lib/ai/document-reader", () => ({ readDocumentWithModel: readWithModelMock }));

const readFileMock = vi.fn();
vi.mock("@/lib/document-files", () => ({ readDocumentFile: readFileMock }));

const pdfTextMock = vi.fn();
vi.mock("@/lib/pdf-server", () => ({ extractPdfTextPages: pdfTextMock, extractImagesFromPdf: async () => [] }));

// The household's rows as this person may see them (tool-data applies the privacy rule).
let rows: Record<string, Record<string, unknown>[]> = {};
vi.mock("@/lib/mcp/tool-data", () => ({
  toolData: () => ({
    rows: async (table: string) => rows[table] ?? [],
    row: async (table: string, id: string) => (rows[table] ?? []).find((r) => r.id === id) ?? null,
  }),
}));

const policy = {
  id: "11111111-1111-4111-8111-111111111111",
  filename: "AAMI Home New Policy Details.pdf",
  mime_type: "application/pdf",
  size_bytes: 1000,
  storage_path: "g1/d1/x.pdf",
  source: "capture",
  uploaded_by: "u1",
  doc_type: "insurance",
  folder_id: null,
  tags: [],
  private: false,
  created_at: "2026-12-22T01:00:00Z",
};
const folders = [
  { id: "f-ins", name: "Insurance" },
  { id: "f-home", name: "Home" },
];
const policyText = "Your home insurance. Period of insurance: 27/10/2026 to 27/10/2027. Premium $1,204.";

function post(body: unknown) {
  return new Request("https://example.com/api/documents/read", { method: "POST", body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  getSessionUserMock.mockResolvedValue({ id: "u1" });
  rows = { documents: [policy], document_folders: folders };
  readFileMock.mockResolvedValue(new ArrayBuffer(8));
  pdfTextMock.mockResolvedValue({ text: policyText, pagesRead: 1, totalPages: 1 });
  resolveAiKeyMock.mockResolvedValue({ provider: "gemini", apiKey: "k", source: "server", groupId: "g1" });
});

describe("POST /api/documents/read", () => {
  it("401s without a session user", async () => {
    getSessionUserMock.mockResolvedValue(null);
    const { POST } = await import("./route");
    expect((await POST(post({ id: "11111111-1111-4111-8111-111111111111" }))).status).toBe(401);
  });

  it("400s for an id that is not a uuid", async () => {
    const { POST } = await import("./route");
    expect((await POST(post({ id: "d1" }))).status).toBe(400);
  });

  it("sends no HEIC picture to the model", async () => {
    rows.documents = [{ ...policy, filename: "IMG_1.heic", mime_type: "image/heic" }];
    const { POST } = await import("./route");
    expect((await (await POST(post({ id: "11111111-1111-4111-8111-111111111111" }))).json()).by).toBe("rules");
    expect(readWithModelMock).not.toHaveBeenCalled();
  });

  it("404s for a file someone else added, and reads nothing", async () => {
    rows.documents = [{ ...policy, uploaded_by: "u2" }];
    const { POST } = await import("./route");
    expect((await POST(post({ id: "11111111-1111-4111-8111-111111111111" }))).status).toBe(404);
    expect(readFileMock).not.toHaveBeenCalled();
  });

  it("404s for a file this person may not see (another person's Just me file)", async () => {
    rows.documents = [];
    const { POST } = await import("./route");
    expect((await POST(post({ id: "11111111-1111-4111-8111-111111111111" }))).status).toBe(404);
  });

  it("lays the model's reading over the rules and counts the read", async () => {
    readWithModelMock.mockResolvedValue({
      title: "AAMI home insurance policy",
      docType: "insurance",
      folderId: "f-ins",
      expiryDate: "2027-10-27",
      tags: ["aami"],
      summary: "Home insurance policy.",
      suggestions: [{ kind: "reminder", label: "Remind me before it renews", date: "2027-09-27", amount: null, target: null }],
    });
    const { POST } = await import("./route");
    const res = await POST(post({ id: "11111111-1111-4111-8111-111111111111" }));
    const out = await res.json();
    expect(out.by).toBe("model");
    expect(out.fields).toMatchObject({ title: "AAMI home insurance policy", folderId: "f-ins", expiryDate: "2027-10-27" });
    expect(out.suggestions).toHaveLength(1);
    expect(readWithModelMock.mock.calls[0][0]).toMatchObject({ text: policyText, folders });
    expect(recordAiReadMock).toHaveBeenCalledTimes(1);
  });

  it("with no model for the household, the rules answer with the PDF's text", async () => {
    const { AiBlockedError } = await import("@/lib/ai/access");
    resolveAiKeyMock.mockRejectedValue(new AiBlockedError("ai_not_configured"));
    const { POST } = await import("./route");
    const out = await (await POST(post({ id: "11111111-1111-4111-8111-111111111111" }))).json();
    expect(out.by).toBe("rules");
    expect(out.fields).toMatchObject({ docType: "insurance", folderId: "f-ins", expiryDate: "2027-10-27" });
    expect(readWithModelMock).not.toHaveBeenCalled();
    expect(recordAiReadMock).not.toHaveBeenCalled();
  });

  it("a model that fails falls back to the rules, never an error", async () => {
    readWithModelMock.mockRejectedValue(new Error("model down"));
    const { POST } = await import("./route");
    const res = await POST(post({ id: "11111111-1111-4111-8111-111111111111" }));
    expect(res.status).toBe(200);
    expect((await res.json()).by).toBe("rules");
  });

  it("keeps the folder the file was dropped in, and ignores one from another household", async () => {
    readWithModelMock.mockResolvedValue({ title: null, docType: null, folderId: "f-ins", expiryDate: null, tags: [], summary: null, suggestions: [] });
    const { POST } = await import("./route");
    expect((await (await POST(post({ id: "11111111-1111-4111-8111-111111111111", folderId: "f-home" }))).json()).fields.folderId).toBe("f-home");
    expect((await (await POST(post({ id: "11111111-1111-4111-8111-111111111111", folderId: "f-elsewhere" }))).json()).fields.folderId).toBe("f-ins");
  });

  it("a Just me file never learns from a shared file, and a shared file never from a Just me one", async () => {
    resolveAiKeyMock.mockRejectedValue(new Error("no key"));
    pdfTextMock.mockResolvedValue({ text: "", pagesRead: 1, totalPages: 1 });
    rows.documents = [
      { ...policy, id: "11111111-1111-4111-8111-111111111111", filename: "Medibank letter.pdf", doc_type: "other" },
      { ...policy, id: "old", filename: "Medibank claim.pdf", folder_id: "f-home", tags: ["secret"], private: true, uploaded_by: "u1" },
    ];
    const { POST } = await import("./route");
    const out = await (await POST(post({ id: "11111111-1111-4111-8111-111111111111" }))).json();
    expect(out.fields.folderId).toBeNull();
    expect(out.fields.tags).not.toContain("secret");
  });
});
