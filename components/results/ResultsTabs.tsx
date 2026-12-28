import Link from "next/link";

// Deux lectures à ne pas confondre : ce que rapporte la communauté, et ce que
// mesure l'étude.
export default function ResultsTabs({
  base,
  current,
}: {
  base: "/admin/observatoire" | "/donnees/observatoire";
  current: "community" | "study";
}) {
  const tabs = [
    ["community", base, "Communauté ROP", "Ce que disent les patients du suivi courant. Descriptif."],
    ["study", `${base}/etude`, "Étude scientifique", "Critère fixé à l’avance, tous les patients inclus comptés."],
  ] as const;
  return (
    <nav className="results-tabs" aria-label="Type de résultats">
      {tabs.map(([key, href, title, text]) => (
        <Link key={key} href={href} aria-current={key === current ? "page" : undefined}>
          <strong>{title}</strong>
          <small>{text}</small>
        </Link>
      ))}
    </nav>
  );
}
