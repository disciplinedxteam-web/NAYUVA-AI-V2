import { createFileRoute,notFound } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { BackLink,LoginCard } from '@/components/security/login-card';
import { listStaffDemos } from '@/lib/care.functions';
import { staffRoleLabel,staffRoles,type StaffRole } from '@/lib/staff-domain';
const isRole=(v:string):v is StaffRole=>(staffRoles as readonly string[]).includes(v);
export const Route=createFileRoute('/staff/$role')({beforeLoad:({params})=>{if(!isRole(params.role))throw notFound();},head:({params})=>{const label=isRole(params.role)?staffRoleLabel[params.role]:'Staff';return {meta:[{title:`${label} Sign-in — Nayuva AI`},{name:'description',content:`Sign in with your ${label.toLowerCase()} email and password to open the Nayuva AI dashboard.`},{property:'og:title',content:`${label} Sign-in — Nayuva AI`},{property:'og:description',content:`Sign in as a ${label.toLowerCase()}.`},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]};},component:StaffLogin});
const story:Record<StaffRole,string>={doctor:'Doctors listed here are the ones the hospital admin has added. Each doctor sees only the babies a nurse assigned to them.',nurse:'Nurses listed here are the ones the hospital admin has added. Nurses receive every home check-in first.',admin:'The hospital admin looks after doctors and nurses only. Caregiver and baby records are never shown to the admin.'};
// Same card as the parent login, so every role signs in the same way.
function StaffLogin(){
 const {role:param}=Route.useParams();const role:StaffRole=isRole(param)?param:'nurse';const label=staffRoleLabel[role];
 const list=useServerFn(listStaffDemos);
 const query=useQuery({queryKey:['staff-demo-directory',role],queryFn:()=>list({data:{role}}),retry:false});
 return <LoginCard key={role} area={role} eyebrow={`${label} access`} title={`Sign in as ${role==='admin'?'the hospital admin':`a ${label.toLowerCase()}`}`} intro="Enter your email and password, or pick a demo profile below and the login fills in for you." profileLabel={`Demo ${label.toLowerCase()} profiles`} searchHint="Search by name"
  profiles={(query.data??[]).map(p=>({id:p.id,name:p.name,detail:p.title,email:p.email}))} loading={query.isPending} failed={query.isError}
  back={<BackLink to="/staff">Back to roles</BackLink>}
  story={<p><strong>Demo access:</strong> {story[role]}</p>}/>;
}
