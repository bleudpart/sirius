import { act } from "react";
import { createRoot } from "react-dom/client";
import HaccpSupplierPrices from "./HaccpSupplierPrices";

global.IS_REACT_ACT_ENVIRONMENT = true;
let host, root, oldFetch, oldCreateObjectURL, oldRevokeObjectURL;
const reply = (value, ok = true, status = ok ? 200 : 500) => ({
  ok, status, json: async () => value,
  headers: { get: () => "image/jpeg" },
  blob: async () => new Blob(["invoice"], { type: "image/jpeg" }),
});
const documentRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  type_document: "facture",
  restaurant_name: "Le Papillon",
  fournisseur: "Ferme Test",
  reference: "F-1",
  lignes: [{
    produit: "Crème", reference_fournisseur: "C-1",
    quantite: "2", unite: "carton", prix_unitaire: "4.25",
    unite_prix: "carton", base_prix: "HT",
  }, {
    produit: "Lait", quantite: "1", unite: "carton",
  }],
  incertitudes: [],
};
const historyEntry = {
  id: "22222222-2222-4222-8222-222222222222",
  source_document_id: documentRecord.id,
  source_line_index: 0,
  restaurant_name: "Le Papillon",
  supplier_name: "Ferme Test",
  supplier_reference: null,
  product_name: "Crème",
  product_reference: "C-1",
  quantity: "2",
  quantity_unit: "carton",
  unit_price: "4.25",
  price_unit: "carton",
  price_basis: "HT",
  document_date: "2026-11-15",
  confirmed_at: "2026-11-15T12:00:00Z",
  previous_unit_price: "4.00",
  change_percent: "6.25",
};

beforeEach(() => {
  oldFetch = global.fetch;
  oldCreateObjectURL = URL.createObjectURL;
  oldRevokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => "blob:invoice");
  URL.revokeObjectURL = jest.fn();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  global.fetch = oldFetch;
  URL.createObjectURL = oldCreateObjectURL;
  URL.revokeObjectURL = oldRevokeObjectURL;
});

test("price history is written only after human confirmation and shows comparable variation", async () => {
  const post = jest.fn(async () => reply([historyEntry]));
  global.fetch = jest.fn(async (url, options = {}) => {
    if (options.method === "POST") return post(url, options);
    if (String(url).includes("/prices?")) return reply([]);
    return reply([documentRecord]);
  });
  await act(async () => root.render(
    <HaccpSupplierPrices establishmentName="Le Papillon" onBack={jest.fn()} onPhoto={jest.fn()} />,
  ));
  await act(async () => {
    const select = host.querySelector("select");
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, documentRecord.id);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(host.querySelector(".haccp-supplier-price-line").querySelectorAll("input")[3].value).toBe("4.25");
  expect(host.querySelector('img[alt^="Photo originale"]')).not.toBeNull();
  const secondLineInputs = host.querySelectorAll(".haccp-supplier-price-line")[1].querySelectorAll("input");
  expect(secondLineInputs[3].required).toBe(false);
  expect(secondLineInputs[4].value).toBe("");
  expect(host.textContent).toContain("Aucune commande n’est envoyée.");

  const submit = [...host.querySelectorAll("button")]
    .find((button) => button.textContent.includes("Confirmer les prix sélectionnés"));
  await act(async () => submit.click());
  expect(post).not.toHaveBeenCalled();
  expect(host.textContent).toContain("coche la confirmation");

  const checkboxes = host.querySelectorAll('input[type="checkbox"]');
  await act(async () => checkboxes[checkboxes.length - 1].click());
  await act(async () => submit.click());
  expect(post).toHaveBeenCalledTimes(1);
  const payload = JSON.parse(post.mock.calls[0][1].body);
  expect(payload.lines).toEqual([expect.objectContaining({
    source_line_index: 0, supplier_name: "Ferme Test", product_name: "Crème",
    unit_price: "4.25", price_unit: "carton", price_basis: "HT",
  })]);
  expect(payload.lines[0]).not.toHaveProperty("selected");
  expect(host.textContent).toContain("Variation : +6,25 %");
});
