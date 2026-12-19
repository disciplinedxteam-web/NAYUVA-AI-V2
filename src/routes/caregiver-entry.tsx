import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { BackLink,LoginCard } from '@/components/security/login-card';
import { listCaregiverDemos } from '@/lib/care.functions';
export const Route=createFileRoute('/caregiver-entry')({head:()=>({meta:[{title:'Parent Sign-in — Nayuva AI'},{name:'description',content:'Sign in with your email and password to open your baby’s care journey on Nayuva AI.'},{property:'og:title',content:'Parent Sign-in — Nayuva AI'},{property:'og:description',content:'Sign in to open your baby’s care journey.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),component:CaregiverEntry});
function CaregiverEntry(){
 const list=useServerFn(listCaregiverDemos);
 const query=useQuery({queryKey:['caregiver-demo-directory'],queryFn:list,retry:false});
 return <LoginCard area="parent" eyebrow="Parent access" title="Sign in to your care journey" intro="Enter your email and password, or pick a demo family below and the login fills in for you." profileLabel="Demo families" searchHint="Search caregiver or baby"
  profiles={(query.data??[]).map(p=>({id:p.id,name:p.caregiver_name,detail:p.baby_name,email:p.email,photo:p.photo||undefined}))} loading={query.isPending} failed={query.isError}
  back={<BackLink to="/">Back to Nayuva AI</BackLink>}
  story={<p><strong>Demo access:</strong> every family here is made up, so judges can sign in without creating an account. Each login opens only that family’s own baby.</p>}/>;
}
