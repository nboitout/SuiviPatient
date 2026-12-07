// Envoi des notifications (rappels patients, vigilance).
//
// Transports : "console" (développement : journal serveur, adresse masquée)
// et "brevo" (API HTTP, prestataire établi dans l'UE ; contrat de
// sous-traitance RGPD à signer avant usage réel). Aucune dépendance
// supplémentaire : l'API est appelée avec fetch.
//
// Les messages ne contiennent jamais d'information de santé : ni indication,
// ni nom de questionnaire. Seulement un lien sécurisé.

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

export class NotifyError extends Error {}

function maskAddress(address: string) {
  const [user, domain] = address.split("@");
  return `${user.slice(0, 1)}***@${domain ?? "?"}`;
}

function sender() {
  const from = process.env.NOTIFY_FROM ?? "Suivi ROP <no-reply@localhost>";
  const match = /^(.*)<([^>]+)>\s*$/.exec(from);
  return match
    ? { name: match[1].trim() || "Suivi ROP", email: match[2].trim() }
    : { name: "Suivi ROP", email: from.trim() };
}

export async function sendEmail(message: OutgoingEmail): Promise<void> {
  const transport = process.env.NOTIFY_TRANSPORT ?? "console";
  if (transport === "console") {
    if (process.env.NODE_ENV === "production")
      throw new NotifyError("Le transport « console » est réservé au développement.");
    console.info(
      `[notify] à ${maskAddress(message.to)} — ${message.subject}\n${message.text}`,
    );
    return;
  }
  if (transport === "brevo") {
    const key = process.env.BREVO_API_KEY;
    if (!key) throw new NotifyError("BREVO_API_KEY manquante.");
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: sender(),
        to: [{ email: message.to }],
        subject: message.subject,
        textContent: message.text,
      }),
    });
    if (!response.ok) throw new NotifyError(`Envoi refusé (HTTP ${response.status}).`);
    return;
  }
  throw new NotifyError(`Transport de notification inconnu : ${transport}`);
}
