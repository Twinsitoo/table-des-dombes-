import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * Rédaction de textes courts par Claude (emails fournisseurs, relances, réponses aux avis).
 * Sans clé ANTHROPIC_API_KEY, ou en cas d'erreur, le modèle de texte fourni est utilisé :
 * l'application reste utilisable et la démonstration fonctionne hors ligne.
 */

const MODEL = "claude-opus-5-5";

export interface Draft {
  subject: string;
  body: string;
  /** "ia" : rédigé par Claude ; "modele" : modèle de texte intégré. */
  source: "ia" | "modele";
}

let client: Anthropic | null = null;
function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client ??= new Anthropic();
  return client;
}

const SYSTEM = `Tu rédiges des emails professionnels en français pour le gérant d'un restaurant bistronomique (La Table des Dombes, Ain).
Ton : cordial, direct, concret, sans formules creuses. Vouvoiement. Pas d'emoji, pas de markdown.
Réponds uniquement par l'email, au format :
Objet : <objet>

<corps de l'email, signé « Laurent Mercier — La Table des Dombes »>`;

/** Demande un email à Claude ; repli sur `fallback` si l'IA n'est pas disponible. */
export async function draftEmail(instruction: string, fallback: Omit<Draft, "source">): Promise<Draft> {
  const c = getClient();
  if (!c) return { ...fallback, source: "modele" };
  try {
    const response = await c.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [{ role: "user", content: instruction }],
    });
    if (response.stop_reason === "refusal") return { ...fallback, source: "modele" };
    const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    const m = text.match(/^Objet\s*:\s*(.+)\n+([\s\S]+)$/i);
    if (!m) return { ...fallback, source: "modele" };
    return { subject: m[1].trim(), body: m[2].trim(), source: "ia" };
  } catch (e) {
    if (e instanceof Anthropic.APIError) console.error(`[ia] ${e.status}`, e.message);
    else console.error("[ia]", e);
    return { ...fallback, source: "modele" };
  }
}

export const aiEnabled = () => !!process.env.ANTHROPIC_API_KEY;
