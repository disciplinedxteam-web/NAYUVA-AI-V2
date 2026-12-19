import { createFileRoute,notFound } from '@tanstack/react-router';
import { Dashboard,type Section } from '@/components/care/dashboard';
import { AreaGuard } from '@/components/security/session';
// Care Plans belong to nurses, so there is no Care Plan page for doctors.
const sections=['home','updates','milan','lekha','sutra','taal','settings'];
export const Route=createFileRoute('/doctor/$section')({beforeLoad:({params})=>{if(!sections.includes(params.section))throw notFound();},head:({params})=>({meta:[{title:`${params.section} — Nayuva AI Doctor`},{name:'description',content:'Review escalated check-ins, run consultations and approve visit documents for the newborns assigned to you.'},{property:'og:title',content:`${params.section} — Nayuva AI Doctor`},{property:'og:description',content:'Escalations, consultations and care journeys for your assigned newborns.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),component:DoctorPage});
function DoctorPage(){const {section}=Route.useParams();return <AreaGuard area="doctor"><Dashboard role="care-team" staff="doctor" section={section as Section}/></AreaGuard>;}
