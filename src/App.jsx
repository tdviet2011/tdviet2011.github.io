import { useEffect, useRef, useState } from 'react';
import { usePortfolio } from './hooks/usePortfolio';
import { projects } from './data/projects';
import { Header } from './components/Header';
import { ProjectDialog } from './components/ProjectDialog';
import { Hero } from './sections/Hero';
import { About } from './sections/About';
import { Skills } from './sections/Skills';
import { Projects } from './sections/Projects';
import { Research } from './sections/Research';
import { Education } from './sections/Education';
import { Contact } from './sections/Contact';
import { BootIntro } from './components/BootIntro';
import { LayoutCursor } from './components/LayoutCursor';
import { circuitTransition, jumpTo } from './components/circuitTransition';

function projectFromHash() {
  const prefix = '#project/';
  return window.location.hash.startsWith(prefix) ? projects.find(p=>p.id===window.location.hash.slice(prefix.length)) || null : null;
}
export default function App() {
  const { t, text } = usePortfolio();
  const [activeProject,setActiveProject] = useState(projectFromHash);
  const opener = useRef(null);
  useEffect(()=>{
    const sync = () => setActiveProject(projectFromHash());
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[]);
  // Every link to a section of the page changes view through the circuit transition.
  useEffect(()=>{
    const follow = event => {
      const link = event.target.closest?.('a[href^="#"]:not(.skip-link)');
      if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const id = link.getAttribute('href').slice(1), section = document.getElementById(id);
      if (!section) return;
      event.preventDefault();
      const index = ['about','skills','projects','research','education','contact'].indexOf(id);
      circuitTransition(()=>{ window.history.replaceState(null,'',`#${id}`); if (id==='home') window.scrollTo({top:0,behavior:'instant'}); else jumpTo(section); }, {label:index<0?'TV / RTL':`0${index+1} / ${t.nav[index]}`});
    };
    document.addEventListener('click',follow);
    return ()=>document.removeEventListener('click',follow);
  },[t]);
  function openProject(id) {
    const project=projects.find(p=>p.id===id);
    if (!project) return;
    opener.current=document.activeElement;
    circuitTransition(()=>{
      window.history.pushState({tvDialog:true},'',`#project/${id}`);
      setActiveProject(project);
    },{label:`${project.number} / ${text(project.title)}`});
  }
  function closeProject() {
    if (window.history.state?.tvDialog) {
      // Going back can make the browser scroll to the old hash; keep the reader where they were.
      const top=window.scrollY;
      window.addEventListener('popstate',()=>requestAnimationFrame(()=>window.scrollTo({top,behavior:'instant'})),{once:true});
      window.history.back();
    }
    else window.history.replaceState(null,'','#projects');
    setActiveProject(null);
    requestAnimationFrame(()=>opener.current?.focus({preventScroll:true}));
  }
  return <><a className="skip-link" href="#main">{t.skip}</a><Header/><main id="main" tabIndex={-1}><Hero onOpen={openProject}/><About/><Skills onOpen={openProject}/><Projects onOpen={openProject}/><Research onOpen={openProject}/><Education onOpen={openProject}/><Contact/></main><ProjectDialog project={activeProject} onClose={()=>circuitTransition(closeProject,{quick:true})}/><LayoutCursor/><BootIntro/></>;
}
