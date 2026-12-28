import { MIN_CELL_SIZE } from "@/lib/aggregate";
import type { Interval } from "@/lib/stats";
import { PELVIS_ROP, STUDY_STATUS_LABELS } from "@/lib/studies/pelvis-rop";
import type { Proportion, Rate, StudyResults as Results } from "@/lib/studies/results";

// Résultats scientifiques : avancement, qualité et sécurité à tout moment ;
// efficacité seulement après le verrouillage (ou sur des patients fictifs).

const pct = (v: number) => `${Math.round(v * 100)} %`;
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1).replace(".", ",")}`;
const small = `moins de ${MIN_CELL_SIZE} patients`;

function describe(p: Proportion | null) {
  if (!p) return "Sans objet";
  if (!p.interval) return `— (${small})`;
  return `${p.successes}/${p.n} · ${pct(p.interval.value)} [${pct(p.interval.low)} à ${pct(p.interval.high)}]`;
}

function IntervalPlot({ interval }: { interval: Interval }) {
  const at = (v: number) => `${v * 100}%`;
  return (
    <div className="interval" aria-hidden="true">
      <span
        className="interval-range"
        style={{ left: at(interval.low), width: at(interval.high - interval.low) }}
        title={`Intervalle à 95 % : ${pct(interval.low)} à ${pct(interval.high)}`}
      />
      <span className="interval-dot" style={{ left: at(interval.value) }} title={pct(interval.value)} />
    </div>
  );
}

function Quality({ label, rate }: { label: string; rate: Rate }) {
  return (
    <div className="completion-item">
      <div>
        <span>{label}</span>
        <strong>{rate.total ? pct(rate.done / rate.total) : "—"}</strong>
      </div>
      <progress value={rate.done} max={rate.total || 1} aria-label={`${label} : ${rate.done} sur ${rate.total}`} />
      <small>
        {rate.done} sur {rate.total}
      </small>
    </div>
  );
}

export default function StudyResults({ study: s }: { study: Results }) {
  const { flow, safety } = s;
  const threshold = Math.round(PELVIS_ROP.responderMinReduction * 100);
  return (
    <>
      {s.access === "demo" ? (
        <div className="notice notice-warning">
          <strong>Patients fictifs.</strong> Ces chiffres montrent ce que l’équipe verra, pas un
          effet de la ROP. Avec de vrais patients, les résultats resteront masqués jusqu’au
          verrouillage de l’étude.
        </div>
      ) : null}
      <p className="muted results-intro">
        Protocole {s.protocolVersion} · {STUDY_STATUS_LABELS[s.status] ?? s.status}. Le registre
        mesure un changement avec sa marge d’incertitude. Sans groupe de comparaison, il ne peut
        pas dire que la ROP en est la cause.
      </p>

      <div className="overview-metrics">
        <div className="overview-metric">
          <span>Patients inclus</span>
          <strong>{flow.enrolled}</strong>
          <small>{s.targetN ? `Effectif prévu : ${s.targetN}` : "Effectif prévu : à fixer"}</small>
        </div>
        <div className="overview-metric">
          <span>Points J3-J4 remplis</span>
          <strong>{s.quality.posts.total ? pct(s.quality.posts.done / s.quality.posts.total) : "—"}</strong>
          <small>
            {s.quality.posts.done} sur {s.quality.posts.total}
          </small>
        </div>
        <div className="overview-metric">
          <span>Séances conformes</span>
          <strong>{s.quality.sessions.total ? pct(s.quality.sessions.done / s.quality.sessions.total) : "—"}</strong>
          <small>Selon la liste remplie par le praticien</small>
        </div>
        <div className={`overview-metric ${safety.serious > 0 ? "metric-attention" : ""}`}>
          <span>Événements graves</span>
          <strong>{safety.serious}</strong>
          <small>
            Sur {safety.events} événement{safety.events > 1 ? "s" : ""} déclaré{safety.events > 1 ? "s" : ""}
          </small>
        </div>
      </div>

      <section className="card">
        <h2>Critère principal : part de répondeurs</h2>
        {s.results ? (
          <>
            <p className="muted">
              Un répondeur a une gêne en baisse d’au moins {threshold} % <strong>et</strong> a
              retrouvé son fonctionnement habituel. Une réponse manquante compte comme une
              non-réponse. Le seuil de {threshold} % est une proposition, à fixer avant la première
              inclusion.
            </p>
            <div className="interval-list">
              {s.results.indications.map((r) => (
                <div className="interval-row" key={r.indication}>
                  <div>
                    <strong>{r.label}</strong>
                    <small>{r.measure}</small>
                  </div>
                  {r.primary.interval ? (
                    <IntervalPlot interval={r.primary.interval} />
                  ) : (
                    <span className="muted">Masqué : {small}</span>
                  )}
                  <div className="interval-value">
                    {r.primary.interval ? (
                      <>
                        <strong>{pct(r.primary.interval.value)}</strong>
                        <small>
                          {r.primary.successes}/{r.primary.n} · {pct(r.primary.interval.low)} à{" "}
                          {pct(r.primary.interval.high)}
                        </small>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
              <div className="interval-row interval-axis" aria-hidden="true">
                <span />
                <div>
                  <span>0 %</span>
                  <span>50 %</span>
                  <span>100 %</span>
                </div>
                <span />
              </div>
            </div>
            <p className="muted">
              Le point donne la part observée, le trait l’intervalle à 95 % (Wilson). Il ne tient pas
              compte du regroupement des patients par praticien, qui l’élargirait. Les indications
              ne sont jamais additionnées.
            </p>
          </>
        ) : (
          <div className="sealed">
            <strong>Résultats masqués jusqu’au verrouillage de l’étude</strong>
            <p>
              Le protocole interdit de consulter l’efficacité avant l’effectif prévu : regarder en
              cours de route pousserait à s’arrêter au bon moment. L’avancement, la qualité et la
              sécurité restent visibles ci-dessous.
            </p>
          </div>
        )}
      </section>

      {s.results ? (
        <section className="card">
          <h2>Analyses secondaires</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Indication</th>
                  <th>Changement moyen (sur 10)</th>
                  <th>Répondeurs après la séance 1</th>
                  <th>Répondeurs, séances toutes conformes</th>
                  <th>Résultats manquants</th>
                </tr>
              </thead>
              <tbody>
                {s.results.indications.map((r) => (
                  <tr key={r.indication}>
                    <td>{r.label}</td>
                    <td>
                      {r.change.interval
                        ? `${signed(r.change.interval.value)} [${signed(r.change.interval.low)} à ${signed(r.change.interval.high)}], n = ${r.change.n}`
                        : `— (${small})`}
                    </td>
                    <td>{describe(r.firstSession)}</td>
                    <td>{describe(r.conforming)}</td>
                    <td>
                      {r.missing}/{r.primary.n}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Un changement négatif est une amélioration. Il porte sur les seuls patients mesurés
            avant et après. Entre crochets : intervalle à 95 %.
          </p>
          <div className="dashboard-columns">
            <div>
              <h3>Séances reçues</h3>
              <table>
                <tbody>
                  {s.results.sessions.map((r) => (
                    <tr key={r.count}>
                      <td>
                        {r.count === 0 ? "Aucune" : r.count === 3 ? "3 ou plus" : r.count}
                      </td>
                      <td>{r.subjects}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h3>Fin de cure</h3>
              <table>
                <tbody>
                  {s.results.courseEnds.map((r) => (
                    <tr key={r.label}>
                      <td>{r.label}</td>
                      <td className="count">{r.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      <section className="card">
        <h2>Parcours des patients</h2>
        <ol className="flow">
          <li>
            <strong>{flow.screened}</strong> pré-sélectionnés
            <small>
              {flow.notEnrolled.map((r) => `${r.label} : ${r.count}`).join(" · ")}
            </small>
          </li>
          <li>
            <strong>{flow.enrolled}</strong> inclus
            <small>
              {flow.excluded} exclu{flow.excluded > 1 ? "s" : ""} des données (accord absent ou retiré,
              opposition) · {flow.ongoing} en cours de suivi
            </small>
          </li>
          <li>
            <strong>{flow.analysed}</strong> comptés dans l’analyse
            <small>
              dont {flow.withdrawn} sorti{flow.withdrawn > 1 ? "s" : ""} de l’étude et {flow.lost} perdu
              {flow.lost > 1 ? "s" : ""} de vue
            </small>
          </li>
        </ol>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Indication</th>
                <th>Inclus, données utilisables</th>
                <th>Dont en cours</th>
              </tr>
            </thead>
            <tbody>
              {s.byIndication.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td>{r.enrolled}</td>
                  <td>{r.ongoing}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="dashboard-columns">
        <section className="card">
          <h2>Qualité des données et de la technique</h2>
          <div className="completion-list">
            <Quality label="Questionnaire initial (patients traités)" rate={s.quality.baseline} />
            <Quality label="Points J3-J4" rate={s.quality.posts} />
            <Quality label="Carnets" rate={s.quality.diaries} />
            <Quality label="Patients dont toutes les séances sont conformes" rate={s.quality.subjects} />
          </div>
          <h3 style={{ marginTop: 28 }}>Écarts au protocole</h3>
          {s.deviations.length > 0 ? (
            <table>
              <tbody>
                {s.deviations.map((d) => (
                  <tr key={d.label}>
                    <td>{d.label}</td>
                    <td>{d.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">Aucun écart enregistré.</p>
          )}
        </section>
        <section className="card">
          <h2>Sécurité</h2>
          <table>
            <tbody>
              <tr>
                <td>Patients avec au moins un événement indésirable</td>
                <td>
                  {safety.subjects}/{safety.treated}
                </td>
              </tr>
              <tr>
                <td>Événements déclarés</td>
                <td>{safety.events}</td>
              </tr>
              <tr>
                <td>Dont graves</td>
                <td>{safety.serious}</td>
              </tr>
              <tr>
                <td>Dont lien possible, probable ou certain avec la séance</td>
                <td>{safety.related}</td>
              </tr>
              <tr>
                <td>Réactions de plus de 72 h, aux points J3-J4</td>
                <td>
                  {safety.reactionsOver72h}/{safety.posts}
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
