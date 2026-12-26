import { assertSecureKeyTransport } from "./apiKeyStorage";
import { requireThemisSmtp } from "./themisSmtp";

jest.mock("./apiKeyStorage", () => ({ assertSecureKeyTransport: jest.fn() }));

beforeEach(() => {
  localStorage.clear();
  assertSecureKeyTransport.mockReset();
});

test("signale les réglages absents, corrompus ou invalides", () => {
  expect(() => requireThemisSmtp("Test")).toThrow("Serveur SMTP non configuré");
  localStorage.setItem("themis_keys", "{");
  expect(() => requireThemisSmtp("Test")).toThrow("Impossible de lire");
  localStorage.setItem("themis_keys", JSON.stringify({ smtp_host: "smtp.example.test", smtp_port: "70000" }));
  expect(() => requireThemisSmtp("Test")).toThrow("Port SMTP invalide");
});

test("ne transmet pas les réglages si le transport est refusé", () => {
  localStorage.setItem("themis_keys", JSON.stringify({ smtp_host: "smtp.example.test" }));
  assertSecureKeyTransport.mockImplementation(() => { throw new Error("Transport non sécurisé"); });
  expect(() => requireThemisSmtp("Test")).toThrow("Transport non sécurisé");
});
