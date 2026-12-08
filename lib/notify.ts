// Envoi des notifications (rappels patients, vigilance).
//
// Transports :
// - "console" : développement uniquement (journal serveur, adresse masquée) ;
// - "brevo" : API HTTP, prestataire établi dans l'UE ;
// - "resend" : API HTTP, prestataire établi aux États-Unis (transfert hors UE).
// Avant tout envoi à de vrais patients : contrat de sous-traitance RGPD signé
// et choix du prestataire validé avec le DPO. Aucune dépendance
// supplémentaire : les API sont appelées avec fetch.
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
  if (transport === "resend") {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new NotifyError("RESEND_API_KEY manquante.");
    const from = sender();
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: `${from.name} <${from.email}>`,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
    });
    if (!response.ok) throw new NotifyError(`Envoi refusé (HTTP ${response.status}).`);
    return;
  }
  throw new NotifyError(`Transport de notification inconnu : ${transport}`);
}
