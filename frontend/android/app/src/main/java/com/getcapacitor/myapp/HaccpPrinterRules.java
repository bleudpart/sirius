package fr.sirius_assistant.app;

import java.io.IOException;
import java.net.NoRouteToHostException;
import java.net.SocketTimeoutException;
import java.util.UUID;

final class HaccpPrinterRules {
    private HaccpPrinterRules() {}

    static String privateIpv4(String value) {
        if (value == null || !value.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) {
            throw new IllegalArgumentException("Adresse IPv4 LAN requise, sans URL ni nom d'hote.");
        }
        String[] parts = value.split("\\.");
        int[] ip = new int[4];
        for (int i = 0; i < 4; i++) {
            ip[i] = Integer.parseInt(parts[i]);
            if (ip[i] > 255 || !Integer.toString(ip[i]).equals(parts[i])) {
                throw new IllegalArgumentException("Adresse IPv4 invalide.");
            }
        }
        if (!(ip[0] == 10 || (ip[0] == 172 && ip[1] >= 16 && ip[1] <= 31)
                || (ip[0] == 192 && ip[1] == 168)) || ip[3] == 0 || ip[3] == 255) {
            throw new IllegalArgumentException("Imprimante : adresse privee LAN uniquement (10/8, 172.16/12, 192.168/16).");
        }
        return value;
    }

    static String portProbeFailure(String ip, IOException error) {
        String detail = String.valueOf(error.getMessage());
        if (error instanceof SocketTimeoutException) {
            return "Brother hors ligne : " + ip + " ne repond pas sur le port 9100. Verifiez qu'elle est allumee, "
                + "sur le meme Wi-Fi que le telephone, et qu'aucun VPN ni isolement Wi-Fi ne bloque le reseau local.";
        }
        if (detail.contains("ECONNREFUSED") || detail.toLowerCase().contains("refused")) {
            return "Brother joignable mais port 9100 refuse : elle est occupee par un autre appareil "
                + "ou l'impression reseau est desactivee. Reessayez dans quelques secondes.";
        }
        if (error instanceof NoRouteToHostException || detail.contains("EHOSTUNREACH") || detail.contains("ENETUNREACH")) {
            return "Brother introuvable a l'adresse " + ip + " : verifiez son adresse IP et le Wi-Fi du telephone.";
        }
        return "Brother injoignable sur le port 9100 (" + error.getClass().getSimpleName() + ").";
    }

    static String jobId(String value) {
        if (value == null || !UUID.fromString(value).toString().equals(value)) {
            throw new IllegalArgumentException("Identifiant de demande invalide.");
        }
        return value;
    }

    static String text(String value, int max) {
        if (value == null || value.isEmpty() || value.length() > max
                || value.codePoints().anyMatch(c -> Character.isISOControl(c)
                    || c == 0x2028 || c == 0x2029 || (c >= 0x202a && c <= 0x202e)
                    || (c >= 0x2066 && c <= 0x2069))) {
            throw new IllegalArgumentException("Texte d'etiquette invalide ou trop long.");
        }
        return value;
    }

    static String labelBody(boolean preparation, String lot, String recorded, String deadline,
            String operator, String storage) {
        String body = "Lot : " + text(lot, 128)
            + (preparation ? "\nFabrication : " : "\nOuvert : ") + text(recorded, 40)
            + (preparation ? "\nDLC interne : " : "\nAu plus tard : ") + text(deadline, 40)
            + "\nOperateur : " + text(operator, 100);
        return preparation ? body + "\nConservation : " + text(storage, 500) : body;
    }
}
