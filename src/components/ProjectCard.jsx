import { usePortfolio } from '../hooks/usePortfolio';
import { Icon } from './Icon';
import { fireBeam, chipFocus } from './dataBeam';
import { hasLab, openLabTab } from '../lab/ProjectLab';
import { MiniSchematic } from './MiniSchematic';

function cardLinks(id, vi) {
  if (id === 'dff-timing') return [['demo', vi ? 'Xem cả 90 điểm đo' : 'Browse all 90 points', 'signal']];
  const links = [['wave', vi ? 'Waveform mô phỏng' : 'Simulation waveform', 'signal'], ['code', vi ? 'Mã Verilog' : 'Verilog source', 'terminal']];
  if (id === 'aes-256' || id === 'floating-point-alu') links.push(['demo', vi ? 'Thử demo' : 'Try the demo', 'chip']);
  return links;
}

export function ProjectCard({ project, onOpen, wide = false, flip = false }) {
  const { t, text, lang } = usePortfolio();
  const vi = lang === 'vi', measured = project.id === 'dff-timing';
  return <article data-project={project.id} className={`project-card ${wide ? 'project-wide' : ''} ${flip ? 'project-flip' : ''}`} onMouseEnter={() => chipFocus(project.id)} onMouseLeave={() => chipFocus(null)} onClick={e => { if (e.target.closest('a')) return; fireBeam(e.currentTarget, () => onOpen(project.id), { from: project.id }); }}>
    <div className={`project-visual visual-${project.id}`}>
      <img className="card-render" src={`${import.meta.env.BASE_URL}cards/${project.id}.webp`} width="1400" height="1000" loading="lazy" decoding="async" alt={measured ? (vi ? 'Biểu đồ cột 3D của 45 giá trị clock-to-Q mô phỏng bằng Spectre theo corner, điện áp và nhiệt độ' : '3D bar chart of 45 simulated clock-to-Q values by corner, supply and temperature') : ''}/>
      {measured && <p className="visual-callout"><strong>319.32 ps</strong><span>{vi ? 'clock-to-Q xấu nhất' : 'worst clock-to-Q'}<br/>SS · 1.08 V · 125 °C</span></p>}
      <span className="visual-index">{project.number} / {project.category}</span><span className="visual-caption">{measured ? (vi ? 'T_C-Q TỪ SPECTRE, Q XUỐNG' : 'SPECTRE T_C-Q, Q FALLING') : t.renderCaption}</span>
    </div>
    <div className="project-copy">
      <MiniSchematic id={project.id}/>
      <p className="eyebrow">{text(project.eyebrow)}</p>
      <h3>{text(project.title)}</h3>
      {project.proof && <p className="proof-pill"><Icon name="tick" size={15}/>{text(project.proof)}</p>}
      {wide && <p className="project-hook">{text(project.summary)}</p>}
      <p className="project-description">{text(project.description)}</p>
      <div className="tag-list">{project.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
      {hasLab(project.id) && <div className="card-links">{cardLinks(project.id, vi).map(([tab, label, icon]) => <button key={tab} type="button" onClick={e => { e.stopPropagation(); openLabTab(tab); fireBeam(e.currentTarget.closest('.project-card'), () => onOpen(project.id), { from: project.id }); }}><Icon name={icon} size={15}/>{label}<Icon name="diagonal" size={13}/></button>)}</div>}
      <div className="project-card-bottom">
        <div className="project-metric"><strong>{project.metric.value}</strong><span>{text(project.metric.label)}</span><small>{text(project.metric.context)}</small></div>
        <button className="round-arrow" aria-label={`${t.caseStudy}: ${text(project.title)}`} onClick={e => { e.stopPropagation(); fireBeam(e.currentTarget.closest('.project-card'), () => onOpen(project.id), { from: project.id }); }}><Icon name="diagonal" size={22}/></button>
      </div>
    </div>
  </article>;
}
