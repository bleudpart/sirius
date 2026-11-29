import { act } from "react";
import { createRoot } from "react-dom/client";
import FilesPanel from "./FilesPanel";

jest.mock("./DropZone", () => ({
  __esModule: true,
  default: ({ memoryModule }) => <div data-testid="dropzone-memory-module">{memoryModule}</div>,
  autoAnalyze: jest.fn(),
}));
jest.mock("./FileViewer", () => ({ __esModule: true, default: () => null }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function renderPanel(files) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => files });
  await act(async () => root.render(<FilesPanel onClose={() => {}} />));
  return { host, root };
}

test("file creation dates display as JJ/MM/AAAA", async () => {
  const originalFetch = global.fetch;
  const { host, root } = await renderPanel([{
    id: "demo",
    original_filename: "Document fictif.txt",
    content_type: "text/plain",
    size: 100,
    created_at: "2026-10-04T23:30:00Z",
    dossier: "Documents",
  }]);
  try {
    expect(host.querySelector(".file-info").textContent).toContain("04/10/2026");
    expect(host.querySelector(".file-info").textContent).not.toContain("2026-10-04");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    global.fetch = originalFetch;
  }
});

test("structured extraction displays tables and lets the user choose its memory module", async () => {
  const originalFetch = global.fetch;
  const { host, root } = await renderPanel([{
    id: "invoice",
    original_filename: "facture.xlsx",
    content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    size: 100,
    created_at: "2026-10-04T23:30:00Z",
    dossier: "Documents",
    analyse: {
      description: "Facture fournisseur.",
      ingestion: {
        format: "xlsx",
        extractor: "openpyxl",
        metadata: { sheet_count: 1 },
        warnings: [],
        tables: [{ name: "Facture", headers: ["Produit", "Lot"], rows: [["Saumon", "LOT-42"]] }],
      },
    },
  }]);
  try {
    await act(async () => host.querySelector('[data-testid="file-ana-toggle-invoice"]').click());
    expect(host.querySelector('[data-testid="files-memory-module"]').value).toBe("voix");
    expect(host.querySelector('[data-testid="dropzone-memory-module"]').textContent).toBe("voix");
    expect(host.querySelector(".file-table-scroll tbody").textContent).toContain("LOT-42");
    expect(host.querySelector('[data-testid="files-memory-module"] option[value="haccp"]')).not.toBeNull();
    await act(async () => {
      host.querySelector('[data-testid="files-memory-module"]').value = "haccp";
      host.querySelector('[data-testid="files-memory-module"]').dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host.querySelector('[data-testid="dropzone-memory-module"]').textContent).toBe("haccp");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    global.fetch = originalFetch;
  }
});
