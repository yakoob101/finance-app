import { useMemo } from "react";
import { effectiveRules, isStale, RULES_CHECKED } from "../core/rules";
import type { Data } from "../data";
import { Intro, today } from "./common";
import { RuleList } from "./RuleList";
import { TaxChecks } from "./TaxChecks";

export function Rules({ pid, data, reload }: { pid: string; data: Data; reload: () => void }) {
  const rules = useMemo(() => effectiveRules(data.rules), [data.rules]), t = today();
  const n = (s: string) => rules.filter(r => r.status === s).length, stale = rules.filter(r => isStale(r, t)).length;
  return <section><h2>Tax rules</h2>
    <Intro>The South African rules for TFSAs, retirement annuities, pension funds, savings and income tax, each with its source, the date it applies from, and the date it was last checked. You can change any rule if it changes or you know better. The checks use your own details and give estimates only.</Intro>
    <p className="rules-summary"><span className="badge st-verified">{n("verified")} verified</span> <span className="badge st-unverified">{n("unverified")} not verified</span> <span className="badge st-user">{n("user")} your own</span> <small className="muted">Built-in rules last checked {RULES_CHECKED} against SARS and National Treasury documents.</small></p>
    {stale > 0 && <p className="callout" role="alert">{stale} rule{stale === 1 ? " was" : "s were"} last checked more than 90 days ago. Tax rules change, often in February. Check the sources before relying on them.</p>}
    <TaxChecks key={pid} pid={pid} data={data} rules={rules} reload={reload} />
    <h3>All rules</h3>
    <RuleList pid={pid} rules={rules} reload={reload} />
  </section>;
}
