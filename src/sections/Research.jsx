import { usePortfolio } from '../hooks/usePortfolio';
import { SectionHeading } from '../components/SectionHeading';
import { Reveal } from '../components/Reveal';
import { Icon } from '../components/Icon';

// AES-256 cost in clock cycles per block, from simulation.
const COSTS = [['cached key', 53], ['verify', 66], ['masked', 1032]];

export function Research({ onOpen }) {
  const { t, lang } = usePortfolio();
  return <section id="research" className="section research-section" aria-label={t.nav[3]}><div className="section-shell"><Reveal><SectionHeading number="04" label={t.researchLabel} title={t.researchTitle} description={t.researchDescription}/></Reveal><div className="research-grid"><Reveal><article className="research-primary"><div className="research-top"><Icon name="book" size={22}/><span className="eyebrow">{t.technicalStudy}</span></div><h3>{t.research1Title}</h3><p>{t.research1Body}</p><div className="tag-list">{t.research1Tags.map(tag=><span key={tag} className="tag">{tag}</span>)}</div><div className="proof-row">{t.research1Proof.map(([v,l])=><div key={l}><strong>{v}</strong><span>{l}</span></div>)}</div></article></Reveal><Reveal><article className="research-secondary"><dl className="cost-chart">{COSTS.map(([key,cycles],i)=><div key={key}><dt>{t.costLabels[i]}</dt><dd><i style={{width:`${cycles/1032*100}%`}}/><span>{i===2?'≈ ':''}{cycles.toLocaleString(lang==='vi'?'vi-VN':'en-US')}</span></dd></div>)}</dl><p className="cost-unit">{t.costUnit}</p><span className="eyebrow">{t.designThinking}</span><h3>{t.research2Title}</h3><p>{t.research2Body}</p><span className="research-foot">{t.research2Foot}</span></article></Reveal></div></div></section>;
}
