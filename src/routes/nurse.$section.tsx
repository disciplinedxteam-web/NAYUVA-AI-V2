import { createFileRoute,notFound } from '@tanstack/react-router';
import { Dashboard,type Section } from '@/components/care/dashboard';
import { AreaGuard } from '@/components/security/session';
const sections=['home','updates','milan','lekha','sutra','care-plan','taal','reports','settings'];
const name=(s:string)=>s.replace('-',' ');
export const Route=createFileRoute('/nurse/$section')({beforeLoad:({params})=>{if(!sections.includes(params.section))throw notFound();},head:({params})=>({meta:[{title:`${name(params.section)} — Nayuva AI Nurse`},{name:'description',content:'Triage home check-ins, manage Care Plans, appointments and visit documents for every newborn in care.'},{property:'og:title',content:`${name(params.section)} — Nayuva AI Nurse`},{property:'og:description',content:'Check-in triage, Care Plans, appointments and care journeys for nurses.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),component:NursePage});
function NursePage(){const {section}=Route.useParams();return <AreaGuard area="nurse"><Dashboard role="care-team" staff="nurse" section={section as Section}/></AreaGuard>;}
