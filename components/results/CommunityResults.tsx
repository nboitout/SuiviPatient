import type { NetworkMetrics } from "@/lib/aggregate";
import { MIN_CELL_SIZE } from "@/lib/aggregate";
import { FORM_KIND_LABELS } from "@/lib/episodes";
import OutcomeBars from "./OutcomeBars";

// Résultats de la communauté ROP : agrégés, descriptifs, sans intervalle de
// confiance ni comparaison. Cellules < MIN_CELL_SIZE masquées (8.3).

const pct = (v: number | null) =>
  v === null ? `— (moins de ${MIN_CELL_SIZE})` : `${Math.round(v * 100)} %`;
const hidden = `Masqué : moins de ${MIN_CELL_SIZE} réponses`;

export default function CommunityResults({ metrics: m, demo }: { metrics: NetworkMetrics; demo: boolean }) {
  return (
    <>
      {demo ? (
        <div className="notice notice-warning">
          <strong>Des patients fictifs sont comptés ici.</strong> Ces chiffres montrent l’écran, pas
          un effet de la ROP.
        </div>
      ) : null}
      <p className="muted results-intro">
        Ces chiffres décrivent l’évolution <strong>ressentie et rapportée par les patients</strong>.
        Ils aident la communauté à voir où la ROP semble la mieux perçue. Ils ne prouvent pas
        d’efficacité : pas de groupe de comparaison, et les patients qui répondent ne représentent
        pas forcément les autres. Les patients de l’étude scientifique n’y sont pas comptés.
      </p>

      <div className="overview-metrics">
        <div className="overview-metric">
          <span>Suivis avec accord du patient</span>
          <strong>{m.episodeCount}</strong>
          <small>
            {m.contributingPractitioners} praticien{m.contributingPractitioners > 1 ? "s" : ""}
          </small>
        </div>
        <div className="overview-metric">
          <span>Vont mieux à 3 semaines</span>
          <strong>{m.d21ImprovementRate === null ? "—" : pct(m.d21ImprovementRate)}</strong>
          <small>« Mieux » ou « beaucoup mieux »</small>
        </div>
        <div className="overview-metric">
          <span>Baisse moyenne du symptôme</span>
          <strong>{m.meanSymptomChange === null ? "—" : m.meanSymptomChange.toFixed(1).replace(".", ",")}</strong>
          <small>Points sur 10, du départ à 3 semaines</small>
        </div>
        <div className="overview-metric">
          <span>Réactions de plus de 72 h</span>
          <strong>{m.reactionOver72hRate === null ? "—" : pct(m.reactionOver72hRate)}</strong>
          <small>Parmi les réponses à 48 h</small>
        </div>
      </div>

      <section className="card">
        <h2>Comment vont les patients ?</h2>
        <OutcomeBars rows={m.outcomes} hidden={hidden} />
      </section>

      <section className="card">
        <h2>Par motif de consultation, à 3 semaines</h2>
        {m.outcomeByIndication.length > 0 ? (
          <OutcomeBars
            rows={m.outcomeByIndication.map((o) => ({ label: o.indication, tally: o.tally }))}
            hidden={hidden}
          />
        ) : (
          <p className="empty-state">Aucune donnée pour le moment.</p>
        )}
      </section>

      <div className="dashboard-columns">
        <section className="card">
          <h2>Questionnaires remplis</h2>
          <div className="completion-list">
            {m.completion.map((c) => (
              <div className="completion-item" key={c.kind}>
                <div>
                  <span>{FORM_KIND_LABELS[c.kind]}</span>
                  <strong>{c.expected ? `${Math.round((c.completed / c.expected) * 100)} %` : "—"}</strong>
                </div>
                <progress
                  value={c.completed}
                  max={c.expected || 1}
                  aria-label={`${FORM_KIND_LABELS[c.kind]} : ${c.completed} sur ${c.expected}`}
                />
                <small>
                  {c.completed} remplis sur {c.expected} prévus
                </small>
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>Tolérance</h2>
          <div className="table-wrap">
            <table>
              <tbody>
                <tr>
                  <td>Au moins une réaction dans les 48 h</td>
                  <td><strong>{pct(m.reactionRate)}</strong></td>
                </tr>
                <tr>
                  <td>Réaction de plus de 72 h</td>
                  <td><strong>{pct(m.reactionOver72hRate)}</strong></td>
                </tr>
                <tr>
                  <td>Signe d’alerte au questionnaire initial</td>
                  <td><strong>{pct(m.redFlagRate)}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
