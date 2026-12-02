/**
 * Fond animé : dégradé anthracite → bleu-vert profond et trois « blobs »
 * lumineux flous (turquoise, ambre, cyan) qui dérivent lentement.
 * CSS pur (pas de JS) pour rester fluide sur les tablettes.
 */
export function AnimatedBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        className="blob absolute -top-[15%] -left-[10%] size-[55vmax] rounded-full blur-[110px]"
        style={{ background: "var(--blob-1)", animation: "blob-drift-1 38s ease-in-out infinite" }}
      />
      <div
        className="blob absolute top-[35%] -right-[15%] size-[45vmax] rounded-full blur-[120px]"
        style={{ background: "var(--blob-2)", animation: "blob-drift-2 46s ease-in-out infinite" }}
      />
      <div
        className="blob absolute -bottom-[20%] left-[20%] size-[40vmax] rounded-full blur-[120px]"
        style={{ background: "var(--blob-3)", animation: "blob-drift-3 52s ease-in-out infinite" }}
      />
      {/* Grain très léger pour éviter le banding du dégradé */}
      <div
        className="absolute inset-0 opacity-[0.035] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
