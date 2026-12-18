import { createFileRoute,Link,notFound,useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ArrowLeft,ArrowRight,ChevronDown,Search,Check,UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem } from '@/components/ui/dropdown-menu';
import logo from '@/assets/nayuva-logo.png.asset.json';
import { BrandWordmark } from '@/components/brand-wordmark';
import { listStaffDemos,openStaffDemo } from '@/lib/care.functions';
import { staffRoleLabel,staffRoles,type StaffRole } from '@/lib/staff-domain';
const isRole=(v:string):v is StaffRole=>(staffRoles as readonly string[]).includes(v);
export const Route=createFileRoute('/staff/$role')({beforeLoad:({params})=>{if(!isRole(params.role))throw notFound();},head:({params})=>{const label=isRole(params.role)?staffRoleLabel[params.role]:'Staff';return {meta:[{title:`${label} Login — Nayuva AI`},{name:'description',content:`Choose a ${label.toLowerCase()} demo profile to open the Nayuva AI dashboard.`},{property:'og:title',content:`${label} Login — Nayuva AI`},{property:'og:description',content:`Choose your ${label.toLowerCase()} demo profile.`},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]};},component:StaffLogin});
const story:Record<StaffRole,string>={doctor:'Doctors listed here are the ones the hospital admin has added. Each doctor sees only the babies a nurse assigned to them.',nurse:'Nurses listed here are the ones the hospital admin has added. Nurses receive every home check-in first.',admin:'The hospital admin looks after doctors and nurses only. Caregiver and baby records are never shown to the admin.'};
// Same look as the caregiver login, so every role signs in the same way.
function StaffLogin(){
 const {role:param}=Route.useParams();const role:StaffRole=isRole(param)?param:'nurse';const label=staffRoleLabel[role];
 const list=useServerFn(listStaffDemos),enter=useServerFn(openStaffDemo),navigate=useNavigate(),queryClient=useQueryClient();
 const query=useQuery({queryKey:['staff-demo-directory',role],queryFn:()=>list({data:{role}})});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState(''),[search,setSearch]=useState('');
 const profile=query.data?.find(p=>p.id===selected);
 const profiles=query.data?.filter(p=>(p.name+' '+p.title).toLowerCase().includes(search.toLowerCase()))??[];
 async function proceed(){if(!profile||busy)return;setBusy(true);setError('');try{await enter({data:{staffId:profile.id}});
  // A new staff session must never show the previous person's cached records.
  queryClient.clear();
  if(role==='admin')await navigate({to:'/admin/$section',params:{section:'home'}});else await navigate({to:role==='doctor'?'/doctor/$section':'/nurse/$section',params:{section:'home'}});}catch{setError('Unable to open this profile. Please try again.');setBusy(false);}}
 return <main className="caregiver-entry page-shell">
  <Button asChild variant="ghost" className="entry-back"><Link to="/staff"><ArrowLeft/>Back to roles</Link></Button>
  <section className="entry-access-card" aria-label={`${label} demo access`}>
   <div className="entry-selection">
    <Link to="/" className="entry-logo-square brand-spin" aria-label="Nayuva AI home"><img src={logo.url} alt="Nayuva AI logo"/></Link>
    <div className="entry-intro"><p className="eyebrow">{label} access</p><h1>Choose your {label.toLowerCase()} profile</h1><p>Simply select a profile to open the {label.toLowerCase()} dashboard.</p></div>
    <div className="entry-profile-field"><label id="staff-profile-label">{label} profile</label>
     <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" className="entry-profile-trigger" aria-labelledby="staff-profile-label" disabled={busy||query.isPending}><UserRound/><span>{profile?<><strong>{profile.name}</strong><small>{profile.title}</small></>:query.isPending?'Loading profiles…':`Select a ${label.toLowerCase()} profile`}</span><ChevronDown/></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={8} className="entry-profile-menu">
       <div className="entry-profile-search" onKeyDown={e=>e.stopPropagation()}><Search aria-hidden="true"/><Input autoFocus aria-label={`Search ${label.toLowerCase()} profiles`} placeholder="Search by name" value={search} onChange={e=>setSearch(e.target.value)}/></div>
       <div className="entry-profile-results">{profiles.map(p=><DropdownMenuItem key={p.id} className="entry-profile-option" onSelect={()=>setSelected(p.id)}><span className="entry-profile-initial">{p.name.replace(/^Dr\.\s*/,'').charAt(0)}</span><span><strong>{p.name}</strong><small>{p.title}</small></span>{selected===p.id&&<Check/>}</DropdownMenuItem>)}{!profiles.length&&<p>No matching profiles.</p>}</div>
      </DropdownMenuContent></DropdownMenu>
    </div>
    {(error||query.isError)&&<p role="alert" className="entry-error">{error||'Profiles could not be loaded. Please try again.'}</p>}
    <Button className="entry-continue" disabled={!profile||busy} onClick={()=>void proceed()}>{busy?'Opening your dashboard…':`Continue to ${label.toLowerCase()} dashboard`}<ArrowRight/></Button>
    <p className="entry-access-note">Pre-configured demo access · No account creation</p>
   </div>
   <aside className="entry-story"><span className="entry-story-label">Connected care. Beyond discharge.</span><p><strong>Demo Access:</strong> {story[role]}</p><div className="entry-signature"><span className="entry-logo-square brand-spin"><img src={logo.url} alt=""/></span><span><strong><BrandWordmark/></strong><small>Developer</small></span></div></aside>
  </section>
 </main>;
}
