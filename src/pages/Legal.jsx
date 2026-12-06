import { useParams } from 'react-router-dom';
import { useContent } from '../context/ContentContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';
const labels = { termos: ['Termos de uso','termsText'], privacidade: ['Política de privacidade','privacyText'], regras: ['Regras da comunidade','rulesText'] };
export default function Legal() { const { kind } = useParams(); const { content } = useContent(); const [title,key] = labels[kind] || labels.termos; usePageTitle(title); const value = content.settings[key] || 'Este documento ainda não foi configurado pela administração da UPZONE.'; return <section className="container-page min-h-[65vh] py-12 sm:py-16"><p className="text-xs font-bold uppercase tracking-[.2em] text-brand-300">UPZONE · Informações</p><h1 className="mt-3 text-3xl font-bold">{title}</h1><article className="panel mt-7 max-w-4xl whitespace-pre-wrap p-6 text-sm leading-7 text-silver-300">{value}</article></section>; }
