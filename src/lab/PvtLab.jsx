import { useMemo, useState } from 'react';
import { sweep } from './pvtData';
import './PvtLab.css';

const CORNERS = ['NN', 'FF', 'SS', 'FS', 'SF'], VDDS = ['1.08', '1.20', '1.32'], TEMPS = ['−40', '27', '125'];
const MEASURES = ['T_C-Q', 'T_setup', 'T_hold'];
const fmt = value => value.toFixed(2).replace('-', '−');

// The 90 measured points as a heat table, plus the forbidden window of the selected point.
export function PvtLab({ lang }) {
  const vi = lang === 'vi';
  const [measure, setMeasure] = useState(0), [dir, setDir] = useState('fall'), [picked, setPicked] = useState(null);
  const { low, high, worst } = useMemo(() => {
    const points = CORNERS.flatMap(corner => sweep[dir][corner].map((values, i) => ({ corner, i, value: values[measure] })));
    const sorted = [...points].sort((a, b) => a.value - b.value);
    return { low: sorted[0].value, high: sorted.at(-1).value, worst: sorted.at(-1) };
  }, [measure, dir]);
  const { corner, i } = picked || worst;
  const [tcq, setup, hold] = sweep[dir][corner][i];
  const x = ps => 60 + (ps + 30) * 6;
  const left = x(-setup), right = x(hold), open = right > left;
  const directions = { rise: vi ? 'Q lên (D 0→1)' : 'Q rising (D 0→1)', fall: vi ? 'Q xuống (D 1→0)' : 'Q falling (D 1→0)' };
  const condition = `${corner} · ${VDDS[Math.floor(i / 3)]} V · ${TEMPS[i % 3]} °C`;
  const choose = setter => value => { setter(value); setPicked(null); };
  const Choice = ({ options, value, onChange, label }) => <div className="pvt-choice" role="group" aria-label={label}>{options.map(([key, name]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{name}</button>)}</div>;
  return <div className="pvt-lab">
    <div className="pvt-controls">
      <Choice label={vi ? 'Thông số' : 'Parameter'} options={MEASURES.map((name, k) => [k, name])} value={measure} onChange={choose(setMeasure)}/>
      <Choice label={vi ? 'Chiều dữ liệu' : 'Data direction'} options={Object.entries(directions)} value={dir} onChange={choose(setDir)}/>
    </div>
    <div className="pvt-scroll"><table className="pvt-table">
      <caption>{MEASURES[measure]} (ps) · {directions[dir]} · {vi ? 'đậm hơn = lớn hơn, viền = xấu nhất' : 'stronger fill = larger, outline = worst case'}</caption>
      <thead>
        <tr><th rowSpan="2" scope="col">Corner</th>{VDDS.map(v => <th key={v} colSpan="3" scope="colgroup">{v} V</th>)}</tr>
        <tr>{VDDS.flatMap(v => TEMPS.map(t => <th key={v + t} scope="col">{t} °C</th>))}</tr>
      </thead>
      <tbody>{CORNERS.map(c => <tr key={c}><th scope="row">{c}</th>{sweep[dir][c].map((values, k) => {
        const value = values[measure], share = (value - low) / (high - low);
        return <td key={k}><button type="button" aria-pressed={c === corner && k === i} className={c === worst.corner && k === worst.i ? 'is-worst' : ''} style={{ '--heat': `${(4 + share * 46).toFixed(0)}%` }}
          aria-label={`${c}, ${VDDS[Math.floor(k / 3)]} V, ${TEMPS[k % 3]} °C: ${fmt(value)} ps`} onClick={() => setPicked({ corner: c, i: k })}>{fmt(value)}</button></td>;
      })}</tr>)}</tbody>
    </table></div>
    <div className="pvt-detail">
      <dl><div><dt>{vi ? 'Điều kiện' : 'Condition'}</dt><dd>{condition}</dd></div>{[tcq, setup, hold].map((value, k) => <div key={k}><dt>{MEASURES[k]}</dt><dd>{fmt(value)} ps</dd></div>)}</dl>
      <div className="pvt-scroll"><svg viewBox="0 0 640 150" role="img" aria-label={vi ? `D phải ổn định từ ${fmt(-setup)} đến ${fmt(hold)} ps quanh sườn CLK` : `D must be stable from ${fmt(-setup)} to ${fmt(hold)} ps around the CLK edge`}>
        {open && <rect className="pvt-window" x={left} y="16" width={right - left} height="100"/>}
        <text x="8" y="45">CLK</text><text x="8" y="97">D</text>
        <path className="pvt-clk" d={`M60 52H${x(0) - 9}L${x(0) + 9} 28H630`}/>
        {open ? <path className="pvt-data" d={`M60 80H${left - 8}L${left} 104H${right}L${right + 8} 80H630M60 104H${left - 8}L${left} 80H${right}L${right + 8} 104H630`}/> : <path className="pvt-data" d="M60 80H630M60 104H630"/>}
        <path className="pvt-edge" d={`M${x(0)} 12V120`}/>
        {[-20, 0, 20, 40, 60].map(ps => <g key={ps}><path className="pvt-tick" d={`M${x(ps)} 118v5`}/><text className="pvt-ps" x={x(ps)} y="138" textAnchor="middle">{ps ? fmt(ps).replace('.00', '') : (vi ? 'sườn CLK' : 'CLK edge')}</text></g>)}
      </svg></div>
      <p>{open
        ? (vi ? 'Vùng tô là khoảng D không được đổi. T_setup âm nghĩa là D được phép đến sau sườn CLK một chút.' : 'The shaded span is where D must not change. A negative T_setup means D may arrive slightly after the CLK edge.')
        : (vi ? 'T_setup + T_hold < 0 ở điểm này: hai biên được đo trên hai sườn D ngược chiều, không có nghĩa là D không cần ổn định.' : 'T_setup + T_hold < 0 here: the two limits were measured on opposite D edges. It does not mean D needs no stable time.')}</p>
    </div>
    <p className="lab-foot">{vi ? 'Số liệu thật từ script OCEAN của tôi: 90 điểm đo bằng Spectre, mô phỏng schematic trên gpdk090, tải 20 fF, sườn 100 ps, biên tại T_C-Q tăng 10%.' : 'Real data from my OCEAN script: 90 points simulated in Spectre, gpdk090 schematic, 20 fF load, 100 ps edges, limit at +10% T_C-Q.'}</p>
  </div>;
}
