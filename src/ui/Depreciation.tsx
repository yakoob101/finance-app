import { useState } from "react";
import { formatRand } from "../core/money";
import { addMonths, dayNumber } from "../core/dates";
import { valueAfter, schedule, type Method } from "../core/depreciation";
import { today, tryRand } from "./common";
import { LineChart } from "./LineChart";

export function Depreciation({ currentValue, onRecord }: { currentValue: number; onRecord: (v: number) => void }) {
  const [price, setPrice] = useState(currentValue ? (currentValue / 100).toFixed(2) : ""), [date, setDate] = useState(today()), [rate, setRate] = useState("15"), [method, setMethod] = useState<Method>("reducing"), [years, setYears] = useState("5");
  const p = tryRand(price), r = Number(rate) / 100, y = Math.floor(Number(years));
  const ok = p !== null && p > 0 && r > 0 && r < 1 && /^\d{4}-\d{2}-\d{2}$/.test(date) && y >= 1 && y <= 30;
  const elapsed = ok ? Math.max(0, (dayNumber(today()) - dayNumber(date)) / 365.25) : 0;
  const nowVal = ok ? valueAfter(p!, r, elapsed, method) : 0;
  const rows = ok ? schedule(p!, r, y, method) : [];
  return <div className="depr">
    <p className="hint">Estimates only. The rate is your assumption. Real values depend on make, mileage, condition and the market.</p>
    <div className="form">
      <label>Purchase price (R)<input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /></label>
      <label>Purchase date<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <label>Loss per year (%)<input inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} /></label>
      <label>Method<select value={method} onChange={e => setMethod(e.target.value as Method)}><option value="reducing">Reducing balance (% of current value)</option><option value="straight">Straight line (% of purchase price)</option></select></label>
      <label>Years to show<input inputMode="numeric" value={years} onChange={e => setYears(e.target.value)} /></label></div>
    {!ok ? <p className="err">Enter a price above 0, a yearly loss between 0 and 100%, a date, and 1 to 30 years.</p> : <>
      <p>Estimated value today: <b>{formatRand(nowVal)}</b> <button className="ghost" onClick={() => onRecord(nowVal)}>Record this as today's value</button></p>
      <LineChart label="Estimated value over time" format={formatRand} lines={[{ name: "Estimated value", color: "#c28a00", dashed: true, points: rows.map(x => ({ x: dayNumber(addMonths(date, x.year * 12)), label: String(x.year), y: x.value })) }]} />
      <table><thead><tr><th>After</th><th>Estimated value</th><th>Lost so far</th></tr></thead><tbody>{rows.map(x => <tr key={x.year}><td>{x.year} yr</td><td>{formatRand(x.value)}</td><td>{formatRand(p! - x.value)}</td></tr>)}</tbody></table></>}
  </div>;
}
