import { assertSecureKeyTransport } from "@/apiKeyStorage";

export function requireThemisSmtp(defaultName) {
  let settings;
  try {
    settings = JSON.parse(localStorage.getItem("themis_keys") || "{}");
  } catch (error) {
    throw new Error("Impossible de lire les réglages SMTP. Vérifiez-les dans THÉMIS, onglet CLÉS API.");
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new Error("Réglages SMTP invalides. Vérifiez-les dans THÉMIS, onglet CLÉS API.");
  }
  const { smtp_host: host = "", smtp_port: port = "", smtp_user: user = "",
    smtp_pass: password = "", smtp_from: fromEmail = "", smtp_name: fromName = "" } = settings;
  if ([host, user, password, fromEmail, fromName].some((value) => typeof value !== "string")
    || !["string", "number"].includes(typeof port)) {
    throw new Error("Réglages SMTP invalides. Vérifiez-les dans THÉMIS, onglet CLÉS API.");
  }
  if (!host.trim()) {
    throw new Error("Serveur SMTP non configuré. Renseignez-le dans THÉMIS, onglet CLÉS API.");
  }
  const portNumber = Number(port || 587);
  if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
    throw new Error("Port SMTP invalide. Vérifiez-le dans THÉMIS, onglet CLÉS API.");
  }
  assertSecureKeyTransport();
  return {
    host: host.trim(), port: portNumber, user, password,
    from_email: fromEmail, from_name: fromName || defaultName,
  };
}
