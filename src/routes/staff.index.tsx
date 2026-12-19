import { createFileRoute,Link } from '@tanstack/react-router';
import { ArrowLeft,ArrowRight,ShieldCheck,Stethoscope,HeartPulse } from 'lucide-react';
import { Button } from '@/components/ui/button';
import logo from '@/assets/nayuva-logo.png.asset.json';
import { useSessionJump } from '@/components/security/session';
export const Route=createFileRoute('/staff/')({head:()=>({meta:[{title:'Hospital Staff — Choose Your Role — Nayuva AI'},{name:'description',content:'Choose whether you are a doctor, a nurse or the hospital admin to open your Nayuva AI demo dashboard.'},{property:'og:title',content:'Hospital Staff — Nayuva AI'},{property:'og:description',content:'Choose doctor, nurse or hospital admin.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),component:StaffRoles});
const roles=[
 {role:'nurse',name:'Nurse',Icon:HeartPulse,text:'See every home check-in first, mark it safe or escalate it to the doctor, and create Care Plans.'},
 {role:'doctor',name:'Doctor',Icon:Stethoscope,text:'See only the babies assigned to you, review escalated check-ins and run appointments.'},
 {role:'admin',name:'Hospital Admin',Icon:ShieldCheck,text:'Add doctors and nurses, follow their activity and read the staff audit logs.'},
] as const;
function StaffRoles(){
 // Someone already signed in goes straight to their own dashboard; a parent gets the 403 notice.
 useSessionJump('staff');
 return <main className="caregiver-entry staff-entry page-shell">
  <Button asChild variant="ghost" className="entry-back"><Link to="/"><ArrowLeft/>Back to Nayuva AI</Link></Button>
  <section className="staff-roles-card" aria-label="Hospital staff roles">
   <Link to="/" className="entry-logo-square brand-spin" aria-label="Nayuva AI home"><img src={logo.url} alt="Nayuva AI logo"/></Link>
   <div className="entry-intro"><p className="eyebrow">Hospital staff</p><h1>What is your role?</h1><p>Choose your role to continue. Each role opens its own dashboard.</p></div>
   <div className="staff-roles">{roles.map(r=><Link key={r.role} to="/staff/$role" params={{role:r.role}} className="staff-role"><span className="staff-role-icon"><r.Icon aria-hidden="true"/></span><strong>{r.name}</strong><p>{r.text}</p><span className="staff-role-go">Continue as {r.name}<ArrowRight aria-hidden="true"/></span></Link>)}</div>
   <p className="entry-access-note">Each role signs in with its own email and password</p>
  </section>
 </main>;
}
