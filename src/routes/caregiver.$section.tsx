import { createFileRoute,notFound } from '@tanstack/react-router';
import { Dashboard,type Section } from '@/components/care/dashboard';
import { AreaGuard } from '@/components/security/session';
const sections=['home','svara','milan','sutra','emergency','settings'];
export const Route=createFileRoute('/caregiver/$section')({beforeLoad:({params})=>{if(!sections.includes(params.section))throw notFound();},head:({params})=>({meta:[{title:`${params.section} — Nayuva AI Caregiver`},{name:'description',content:params.section==='sutra'?'Explore reviewed care records with Sutra, your source-grounded care-journey companion.':'Your connected newborn care journey.'},{property:'og:title',content:`${params.section} — Nayuva AI Caregiver`},{property:'og:description',content:'Home check-ins, appointments and your newborn’s care journey.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),component:CaregiverPage});
function CaregiverPage(){const {section}=Route.useParams();return <AreaGuard area="parent"><Dashboard role="caregiver" section={section as Section}/></AreaGuard>;}
