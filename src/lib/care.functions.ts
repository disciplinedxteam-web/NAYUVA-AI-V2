import { createServerFn } from '@tanstack/react-start';
import { deleteCookie, getCookie, setCookie } from '@tanstack/react-start/server';
import { z } from 'zod';
import { planSchema,roleSchema,workflowPriority,permittedCategory,indiaTimestamp,nextCheckin,appointmentInputSchema } from './care-domain';
import { canStartLekhaMode, lekhaEligible } from './lekha-domain';
import { canAccessBaby, canManageCarePlan, cardAwaiting, sessionRoleFor, staffRoles, summarizeStaff, triagePatch, type StaffRole } from './staff-domain';
import { careCardSchema, cardText } from './care-card';
import { SPEECH_LANGUAGES, needsTranslation } from './read-aloud';
import { URGENT, answerTopics, emergencyFlag, storedEmergency, urgentReasons } from './emergency';
import { hospitalQuery, nearestHospitals, placeSearchHospitals, validPoint, type Hospital } from './nearest-hospital';
import type { CareCard } from './care-card';
import type { Json } from '@/integrations/supabase/types';
import { authorized,clinician,audit,auditVisitor,currentSession,deny,forbid,hash,limit,signedIn,tooMany,visitorKey,waitSeconds,workspace,SESSION_COOKIE,SESSION_SECONDS,type Db,type SessionStaff } from './care-session.server';
import { ensureAccount } from './accounts.server';
import { DECOY_HASH, verifyPassword } from './passwords';
import { LIMITS, allowedIn, areaLabel, areas, kindLabel, securityActions, signInSchema, type AccountKind } from './security';
const FOLLOW_UP_CALL='Follow-up call';
function check(error:{message:string}|null){if(error)throw new Error('Your changes could not be saved. Please try again.');}
const sessionCookie=()=>({httpOnly:true,sameSite:'lax' as const,secure:process.env['NODE_ENV']==='production',path:'/',maxAge:SESSION_SECONDS});
/** Email and password sign-in. The session it opens belongs to the profile the account is linked to; the browser never chooses a role or a profile. */
export const signIn=createServerFn({method:'POST'}).inputValidator(signInSchema).handler(async({data})=>{const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const key=`login:${await visitorKey()}`;const paused=await waitSeconds(key,LIMITS.loginFailures,0);if(paused>0)tooMany(paused,'wrong sign-in attempts');
 const {data:acc}=await db.from('login_accounts').select('password_hash,caregiver_profile_id,staff_id').eq('workspace',workspace).eq('email',data.email).maybeSingle();
 // An unknown email is checked against a decoy, so it takes as long as a real one and reveals nothing.
 const matches=await verifyPassword(data.password,acc?.password_hash??DECOY_HASH);
 const {data:member}=acc?.staff_id?await db.from('clinical_staff').select('id,name,role,title,active').eq('id',acc.staff_id).eq('workspace',workspace).maybeSingle():{data:null};
 const staff:SessionStaff|null=member?{id:member.id,name:member.name,role:member.role as StaffRole,title:member.title}:null;
 const usable=!!acc&&matches&&(acc.staff_id?!!member?.active:!!acc.caregiver_profile_id);
 if(!acc||!usable){const wait=await waitSeconds(key,LIMITS.loginFailures);if(staff)await audit(db,staff,'Failed sign-in',matches?'Sign-in refused: this staff profile is not active':'A wrong password was entered');
  if(wait>0){await auditVisitor(db,'Sign-in paused',`Too many wrong sign-in attempts; sign-in paused for ${wait} seconds`);tooMany(wait,'wrong sign-in attempts');}
  return deny({status:401,reason:'Wrong email or password.'});}
 const old=getCookie(SESSION_COOKIE);if(old)await db.from('demo_sessions').delete().eq('token_hash',await hash(old));
 const token=crypto.randomUUID()+crypto.randomUUID();check((await db.from('demo_sessions').insert({token_hash:await hash(token),role:staff?'care-team':'caregiver',caregiver_profile_id:staff?null:acc.caregiver_profile_id,staff_id:staff?.id??null,expires_at:new Date(Date.now()+SESSION_SECONDS*1000).toISOString()})).error);
 setCookie(SESSION_COOKIE,token,sessionCookie());await audit(db,staff,'Signed in','Signed in with email and password');
 const kind:AccountKind=staff?staff.role:'parent';return {kind};});
/** Ends the session on the server as well as in the browser, so a copied cookie stops working. */
export const signOut=createServerFn({method:'POST'}).handler(async()=>{const s=await currentSession();if(s){await s.db.from('demo_sessions').delete().eq('token_hash',s.tokenHash);await audit(s.db,s.staff,'Signed out','Signed out');}deleteCookie(SESSION_COOKIE,{path:'/'});return {ok:true};});
/** Who is signed in on this device, if anyone. Used to reopen the same account instead of asking again. */
export const getSession=createServerFn({method:'GET'}).handler(async()=>{const s=await currentSession();return s?{signedIn:true as const,kind:s.kind}:{signedIn:false as const};});
/** The page guard: 401 when nobody is signed in, 403 when the signed-in role does not belong in this area. */
export const requireArea=createServerFn({method:'POST'}).inputValidator(z.object({area:z.enum(areas)})).handler(async({data})=>{const s=await signedIn();
 if(!allowedIn(s.kind,data.area))await forbid(s,`This is the ${areaLabel[data.area]} area. You are signed in as ${s.kind==='admin'?'the hospital admin':`a ${kindLabel[s.kind].toLowerCase()}`}.`,`Blocked from the ${areaLabel[data.area]} area`);
 return {kind:s.kind};});
/** Lets anyone see the request limit work: the sixth call inside 30 seconds is refused with a 429. */
export const securityProbe=createServerFn({method:'POST'}).handler(async()=>{await limit(`probe:${await visitorKey()}`,LIMITS.probe);return {ok:true};});
export const getCareData=createServerFn({method:'GET'}).handler(async()=>{const {db,role,caregiverProfileId,staff}=await authorized();let q=db.from('care_profiles').select('*').eq('workspace',workspace).order('created_at',{ascending:false});if(role==='caregiver')q=q.eq('id',caregiverProfileId??'00000000-0000-0000-0000-000000000000');if(staff?.role==='doctor')q=q.eq('assigned_doctor_id',staff.id);const {data:babies,error}=await q;check(error);const ids=(babies??[]).map(b=>b.id);const [a,h,n,e,f]=await Promise.all([db.from('care_appointments').select('*').in('baby_id',ids).order('starts_at'),db.from('health_cards').select('*').in('baby_id',ids).order('created_at',{ascending:false}),db.from('clinical_notes').select('*').in('baby_id',ids).order('created_at',{ascending:false}),db.from('care_events').select('*').in('baby_id',ids).order('created_at',{ascending:false}),db.from('care_facility').select('*').eq('workspace',workspace).single()]);[a,h,n,e,f].forEach(r=>check(r.error));const viewer=role==='caregiver'?'caregiver' as const:staff?.role==='doctor'?'doctor' as const:'nurse' as const;const {data:allDoctors}=await db.from('clinical_staff').select('id,name,title').eq('workspace',workspace).eq('role','doctor').eq('active',true).order('created_at');const assigned=new Set((babies??[]).map(b=>b.assigned_doctor_id));
 return {staff:staff?{id:staff.id,name:staff.name,role:staff.role,title:staff.title}:null,doctors:(allDoctors??[]).filter(d=>viewer==='nurse'||assigned.has(d.id)),demoProfiles:role==='care-team'?(babies??[]).map(b=>({id:b.id,baby_name:b.baby_name,caregiver_name:b.caregiver_name})).reverse():[],babies:babies??[],appointments:a.data??[],cards:(h.data??[]).map(c=>({...c,awaiting:cardAwaiting(c,viewer),...(role==='caregiver'?{review_note:''}:{})})),notes:(n.data??[]).map(x=>role==='caregiver'?{...x,additional_note:''}:x),events:(e.data??[]).filter(x=>role==='care-team'||x.caregiver_visible),settings:(()=>{const st={...((f.data?.settings??{}) as Record<string,Json>)};const ph=(st['caregiverPhotos']??{}) as Record<string,string>;delete st['caregiverPhotos'];const keep=Object.fromEntries(Object.entries(ph).filter(([k])=>role==='care-team'?ids.includes(k):k===caregiverProfileId));return {...st,caregiverPhotos:keep} as Record<string,Json>;})()};});
async function babyAccess(db:Db,id:string,_role?:string){const {data,error}=await db.from('care_profiles').select('*').eq('id',id).eq('workspace',workspace).single();if(error||!data)throw new Error('Baby profile unavailable');const session=await authorized();if(!canAccessBaby({role:session.role,staffRole:session.staff?.role,staffId:session.staff?.id,caregiverProfileId:session.caregiverProfileId},{id:data.id,assignedDoctorId:data.assigned_doctor_id}))await forbid(session,'This baby is not in your care, so the record stays closed.','Blocked from a record outside their care');return data;}
export const savePlan=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid().optional(),plan:planSchema,assignedDoctorId:z.string().uuid().optional()})).handler(async({data})=>{const nurse=await clinician('nurse');const {db,staff}=nurse;if(!canManageCarePlan(staff.role))await forbid(nurse,'Only nurses can do this.','Blocked from a nurse-only action');const current=data.id?await babyAccess(db,data.id):null;
 // Every baby has one assigned doctor: required when the plan is created, kept when an edit does not change it.
 const doctorId=data.assignedDoctorId??current?.assigned_doctor_id;if(!doctorId)throw new Error('Choose the doctor assigned to this baby.');
 const {data:doctor}=await db.from('clinical_staff').select('id,name').eq('id',doctorId).eq('workspace',workspace).eq('role','doctor').eq('active',true).maybeSingle();if(!doctor)throw new Error('Choose an active doctor for this baby.');
 const clean={...data.plan,weightLog:((current?.plan??{}) as {weightLog?:import('./care-domain').CarePlan['weightLog']}).weightLog??[],specialReasons:data.plan.specialCare==='Yes'?data.plan.specialReasons:[],medications:data.plan.takingMedication==='Yes'?data.plan.medications:[]};const {data:b,error}=await db.from('care_profiles').upsert({id:data.id??crypto.randomUUID(),workspace,baby_name:clean.babyName,caregiver_name:clean.caregiverName,plan:clean as NonNullable<Json>,assigned_doctor_id:doctor.id}).select().single();check(error);if(!b)throw new Error('Unable to create care plan');if(!data.id)await ensureAccount(db,{caregiverProfileId:b.id},clean.caregiverName);if(!data.id&&clean.followupDate){const {data:f}=await db.from('care_facility').select('settings').eq('workspace',workspace).single();check((await db.from('care_appointments').insert({baby_id:b.id,starts_at:indiaTimestamp(clean.followupDate,clean.followupTime),reason:clean.followupReason,location:f?.settings??{}})).error);}check((await db.from('care_events').insert({baby_id:b.id,kind:'Care Plan',summary:data.id?`Care plan updated by ${staff.name}`:`Care plan created by ${staff.name} · Doctor: ${doctor.name}`})).error);
 if(current&&current.assigned_doctor_id!==doctor.id)check((await db.from('health_cards').update({escalated_to:doctor.id}).eq('baby_id',b.id).eq('triage_status','escalated').eq('reviewed',false)).error);
 await audit(db,staff,data.id?'Updated a Care Plan':'Created a Care Plan',data.id?(current?.assigned_doctor_id!==doctor.id?`Updated a Care Plan and reassigned it to ${doctor.name}`:'Updated a Care Plan'):`Created a Care Plan and assigned it to ${doctor.name}`);return b.id;});
export const submitCard=createServerFn({method:'POST'}).inputValidator(z.object({babyId:z.string().uuid(),category:z.string().max(100),quote:z.string().trim().min(1).max(3000),observation:z.enum(['Caregiver reported','Reduced','Not recorded','Clinician attention requested'])})).handler(async({data})=>{const {db,role}=await authorized('caregiver');const b=await babyAccess(db,data.babyId,role);const plan=b.plan as unknown as import('./care-domain').CarePlan;const {data:latest,error:latestError}=await db.from('health_cards').select('created_at').eq('baby_id',b.id).order('created_at',{ascending:false}).limit(1);check(latestError);const slot=nextCheckin(plan,b.created_at,latest?.[0]?.created_at);if(!slot.due)throw new Error('Your next scheduled check-in is not due yet.');if(!permittedCategory(plan.categories??[],data.category))throw new Error('This observation is not approved in the care plan.');check((await db.from('health_cards').insert({baby_id:b.id,category:data.category,quote:data.quote,observation:data.observation,priority:workflowPriority(data.observation),plan_snapshot:b.plan,caregiver_name:b.caregiver_name,scheduled_for:slot.scheduledFor})).error);check((await db.from('care_events').insert({baby_id:b.id,kind:'Home Update',summary:`${data.category}: ${data.observation}`})).error);return {ok:true};});
// Every check-in reaches nurses first. "Safe" closes it; "escalate" sends it to the baby's assigned doctor only.
export const triageCard=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid(),decision:z.enum(['safe','escalate']),note:z.string().max(3000).default('')})).handler(async({data})=>{const {db,staff}=await clinician('nurse');const {data:c}=await db.from('health_cards').select('*').eq('id',data.id).single();if(!c)throw new Error('Update unavailable');const baby=await babyAccess(db,c.baby_id);if(c.triage_status!=='pending')throw new Error('This check-in has already been triaged.');
 const patch=triagePatch(data.decision,staff.id,baby.assigned_doctor_id,new Date().toISOString(),data.note);
 const saved=await db.from('health_cards').update(patch).eq('id',c.id).eq('triage_status','pending').select('id');check(saved.error);if(!saved.data?.length)throw new Error('This check-in has already been triaged.');
 const {data:doctor}=patch.escalated_to?await db.from('clinical_staff').select('name').eq('id',patch.escalated_to).maybeSingle():{data:null};
 check((await db.from('care_events').insert({baby_id:c.baby_id,kind:'Review',summary:data.decision==='safe'?'A nurse reviewed your home update':`A nurse shared your home update with ${doctor?.name??'the doctor'}`,caregiver_visible:true})).error);
 await audit(db,staff,data.decision==='safe'?'Marked a check-in safe':'Escalated a check-in',data.decision==='safe'?'Closed a Svara check-in with no concern':`Sent a Svara check-in to ${doctor?.name??'the assigned doctor'}`);return {ok:true,escalatedTo:doctor?.name??null};});
export const reviewCard=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid(),note:z.string().max(3000)})).handler(async({data})=>{const {db,staff}=await clinician('doctor');const {data:c}=await db.from('health_cards').select('*').eq('id',data.id).single();if(!c)throw new Error('Update unavailable');await babyAccess(db,c.baby_id);if(c.triage_status!=='escalated')throw new Error('Only escalated check-ins reach the doctor.');check((await db.from('health_cards').update({reviewed:true,review_note:data.note,reviewed_by:staff.id}).eq('id',data.id)).error);check((await db.from('care_events').insert({baby_id:c.baby_id,kind:'Review',summary:`${staff.name} reviewed your home update`,caregiver_visible:true})).error);await audit(db,staff,'Reviewed an escalation','Reviewed a Svara check-in escalated by a nurse');return {ok:true};});
export const createAppointment=createServerFn({method:'POST'}).inputValidator(appointmentInputSchema).handler(async({data})=>{
 const {db,staff}=await authorized('care-team');await babyAccess(db,data.babyId,'care-team');const booked=await bookAppointment(db,data);await audit(db,staff,'Scheduled an appointment',`Scheduled ${data.mode==='online'?'a video':'an in-person'} appointment`);return booked;
});
async function bookAppointment(db:Db,data:z.infer<typeof appointmentInputSchema>){
 const {data:f}=await db.from('care_facility').select('settings').eq('workspace',workspace).single();const base=(f?.settings??{}) as Record<string,Json>;
 const location=data.location?{...base,...data.location,mapsLink:data.location.mapsLink.startsWith('https://')?data.location.mapsLink:''}:base;
 const id=crypto.randomUUID();const starts=indiaTimestamp(data.date,data.time),ends=data.endTime?indiaTimestamp(data.date,data.endTime):null;
 check((await db.from('care_appointments').insert({id,baby_id:data.babyId,starts_at:starts,ends_at:ends,reason:data.reason,location:{...location,mode:data.mode}})).error);
 if(data.mode==='online'){
   // Native 1-on-1 WebRTC room: room_url stores an unguessable signaling channel issued only to authorized participants.
   check((await db.from('online_appointments').insert({appointment_id:id,room_name:`nv-${id}`,room_url:`rtc:${crypto.randomUUID()}`,status:'ready'})).error);
 }
 check((await db.from('care_events').insert({baby_id:data.babyId,kind:'Appointment',summary:`${data.mode==='online'?'Online':'In-person'} ${data.reason} scheduled for ${data.date} at ${data.time}`})).error);
 return {ok:true,id};
}
export const updateAppointment=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid(),status:z.enum(['Confirmed','Reschedule requested','Reschedule approved','Reschedule declined','Completed','Cancelled']),preferredDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),preferredTime:z.string().regex(/^\d{2}:\d{2}$/).optional(),note:z.string().max(300).optional()})).handler(async({data})=>{const {db,role,staff}=await authorized();const {data:a}=await db.from('care_appointments').select('*').eq('id',data.id).single();if(!a)throw new Error('Appointment unavailable');await babyAccess(db,a.baby_id,role);if(role==='caregiver'&&!['Confirmed','Reschedule requested'].includes(data.status))throw new Error('Action unavailable');if(role==='care-team'&&data.status==='Reschedule requested')throw new Error('Action unavailable');if(['Completed','Cancelled'].includes(a.status))throw new Error('This appointment is already closed');
 if(data.status==='Reschedule approved'||data.status==='Reschedule declined'){
  const req=a.reschedule as {date?:string;time?:string}|null;if(a.status!=='Reschedule requested'||!req?.date||!req.time)throw new Error('There is no pending reschedule request');
  const patch:{status:string;reschedule:null;starts_at?:string;ends_at?:string}={status:'Scheduled',reschedule:null};
  if(data.status==='Reschedule approved'){const starts=indiaTimestamp(req.date,req.time);if(new Date(starts).getTime()<Date.now())throw new Error('The requested time has already passed');patch['starts_at']=starts;if(a.ends_at)patch['ends_at']=new Date(new Date(starts).getTime()+(new Date(a.ends_at).getTime()-new Date(a.starts_at).getTime())).toISOString();}
  check((await db.from('care_appointments').update(patch).eq('id',a.id)).error);check((await db.from('care_events').insert({baby_id:a.baby_id,kind:'Appointment',summary:data.status==='Reschedule approved'?`Reschedule approved for ${req.date} at ${req.time}`:'Reschedule request declined; original time kept'})).error);await audit(db,staff,'Updated an appointment',`Appointment marked: ${data.status}`);return {ok:true};
 }
 if(data.status==='Reschedule requested'){if(!data.preferredDate||!data.preferredTime)throw new Error('Choose your preferred date and time');if(new Date(indiaTimestamp(data.preferredDate,data.preferredTime)).getTime()<Date.now())throw new Error('Choose a future date and time');}
 check((await db.from('care_appointments').update({status:data.status,reschedule:data.status==='Reschedule requested'?{date:data.preferredDate,time:data.preferredTime,note:data.note?.trim()||''}:null}).eq('id',a.id)).error);check((await db.from('care_events').insert({baby_id:a.baby_id,kind:'Appointment',summary:`Appointment ${data.status.toLowerCase()}`})).error);await audit(db,staff,'Updated an appointment',`Appointment marked: ${data.status}`);return {ok:true};});
export const saveClinicalNote=createServerFn({method:'POST'}).inputValidator(z.object({appointmentId:z.string().uuid(),observations:z.string().min(1).max(5000),decision:z.string().min(1).max(5000),followUp:z.string().max(3000),additionalNote:z.string().max(3000)})).handler(async({data})=>{const {db}=await authorized('care-team');const {data:a}=await db.from('care_appointments').select('*').eq('id',data.appointmentId).single();if(!a||a.status!=='Completed')throw new Error('Complete the appointment before recording it');await babyAccess(db,a.baby_id,'care-team');check((await db.from('clinical_notes').insert({baby_id:a.baby_id,appointment_id:a.id,observations:data.observations,decision:data.decision,follow_up:data.followUp,additional_note:data.additionalNote})).error);check((await db.from('care_events').insert({baby_id:a.baby_id,kind:'Clinical Note',summary:'Clinical documentation saved to the care journey',caregiver_visible:false})).error);if(data.followUp)check((await db.from('care_events').insert({baby_id:a.baby_id,kind:'Follow-up',summary:data.followUp})).error);return {ok:true};});
export const saveSettings=createServerFn({method:'POST'}).inputValidator(z.object({facilityName:z.string().max(200),address:z.string().max(500),mapsLink:z.string().max(1000).refine(v=>!v||/^https:\/\//.test(v),'Use an https location link'),careTeamContact:z.string().max(30),emergencyContact:z.string().max(30),ambulanceNumber:z.string().max(30),afterHoursContact:z.string().max(30)})).handler(async({data})=>{const {db}=await authorized('care-team');const {data:cur}=await db.from('care_facility').select('settings').eq('workspace',workspace).maybeSingle();const prev=(cur?.settings??{}) as Record<string,Json>;check((await db.from('care_facility').upsert({workspace,settings:{...prev,...data}})).error);return {ok:true};});
// Profile photos are shared presentation only (care team photo + one per caregiver profile), stored in facility settings.
export const saveProfilePhoto=createServerFn({method:'POST'}).inputValidator(z.object({photo:z.string().max(120000).refine(v=>!v||v.startsWith('data:image/jpeg;base64,'),'Invalid photo')})).handler(async({data})=>{const {db,role,caregiverProfileId}=await authorized();const {data:cur}=await db.from('care_facility').select('settings').eq('workspace',workspace).maybeSingle();const prev=(cur?.settings??{}) as Record<string,Json>;const next={...prev};if(role==='care-team')next['teamPhoto']=data.photo;else{if(!caregiverProfileId)throw new Error('No caregiver profile');next['caregiverPhotos']={...((prev['caregiverPhotos']??{}) as Record<string,Json>),[caregiverProfileId]:data.photo};}check((await db.from('care_facility').upsert({workspace,settings:next})).error);return {ok:true};});

/** Public synthetic demo directory exposes names and chosen profile photos only, never care plans or contacts. */
export const listCaregiverDemos=createServerFn({method:'GET'}).handler(async()=>{await limit(`visitor:${await visitorKey()}`,LIMITS.visitor);const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const [{data,error},f,acc]=await Promise.all([db.from('care_profiles').select('id,baby_name,caregiver_name').eq('workspace',workspace).order('created_at'),db.from('care_facility').select('settings').eq('workspace',workspace).maybeSingle(),db.from('login_accounts').select('caregiver_profile_id,email').eq('workspace',workspace).eq('demo',true).not('caregiver_profile_id','is',null)]);check(error);const emails=new Map((acc.data??[]).map(a=>[a.caregiver_profile_id,a.email]));const photos=(((f.data?.settings??{}) as Record<string,Json>)['caregiverPhotos']??{}) as Record<string,unknown>;// Only demo logins are listed; the email shown is the made-up demo address, never a real contact.
 return (data??[]).filter(p=>emails.has(p.id)).map(p=>({...p,email:emails.get(p.id)??'',photo:typeof photos[p.id]==='string'?photos[p.id] as string:''}));});

// Sutra reads and writes only within an authorized baby/audience scope.
export const getSutraHistory=createServerFn({method:'POST'}).inputValidator(z.object({babyId:z.string().uuid(),conversationId:z.string().uuid().optional()})).handler(async({data})=>{
 const session=await authorized(); await babyAccess(session.db,data.babyId,session.role);
 const {data:conversations,error}=await session.db.from('sutra_conversations').select('*').eq('baby_id',data.babyId).eq('workspace',workspace).eq('audience',session.role).order('updated_at',{ascending:false}).limit(100);check(error);
 const ids=(conversations??[]).map(c=>c.id);
 const previews=ids.length?await session.db.from('sutra_messages').select('conversation_id,content').in('conversation_id',ids).eq('role','assistant').order('created_at',{ascending:false}).limit(1000):{data:[],error:null};check(previews.error);
 const listed=(conversations??[]).map(c=>({...c,preview:previews.data?.find(m=>m.conversation_id===c.id)?.content.slice(0,180)??''}));
 if(!data.conversationId)return {conversations:listed,messages:[]};
 const conversation=conversations?.find(c=>c.id===data.conversationId); const {canReadSutraConversation}=await import('./sutra-domain');
 if(!conversation||!canReadSutraConversation(conversation,data.babyId,session.role))throw new Error('Conversation unavailable for this profile.');
 const result=await session.db.from('sutra_messages').select('*').eq('conversation_id',conversation.id).order('created_at').order('id');check(result.error);
 return {conversations:listed,messages:result.data??[]};
});
export const askSutra=createServerFn({method:'POST'}).inputValidator(z.object({babyId:z.string().uuid(),question:z.string().min(1).max(1500),conversationId:z.string().uuid().optional(),focus:z.array(z.string().max(100)).max(12),attachments:z.array(z.object({name:z.string().max(200),text:z.string().max(12000)})).max(4).default([])})).handler(async({data})=>{
 const session=await authorized(); await limit(`sutra:${session.tokenHash.slice(0,32)}`,LIMITS.assistant,'questions to Sutra'); const baby=await babyAccess(session.db,data.babyId,session.role); const db=session.db;
 let conversationId=data.conversationId; let history:{role:'user'|'assistant';content:string}[]=[];
 if(conversationId){const {data:c,error}=await db.from('sutra_conversations').select('*').eq('id',conversationId).single();check(error);const {canReadSutraConversation}=await import('./sutra-domain');if(!c||!canReadSutraConversation(c,baby.id,session.role))throw new Error('Conversation unavailable for this profile.'); const h=await db.from('sutra_messages').select('role,content').eq('conversation_id',conversationId).order('created_at',{ascending:false}).limit(12);check(h.error);history=(h.data??[]).reverse().map(m=>({role:m.role as 'user'|'assistant',content:m.content}));}
 const [e,c,n,a]=await Promise.all([db.from('care_events').select('*').eq('baby_id',baby.id).order('created_at'),db.from('health_cards').select('*').eq('baby_id',baby.id).order('created_at'),session.role==='care-team'?db.from('clinical_notes').select('*').eq('baby_id',baby.id):Promise.resolve({data:[],error:null}),db.from('care_appointments').select('*').eq('baby_id',baby.id).order('starts_at')]);[e,c,n,a].forEach(r=>check(r.error));
 const events=(e.data??[]).filter(x=>session.role==='care-team'||x.caregiver_visible);
 const refs:string[]=['p'+baby.id];const ref=(id:string)=>{refs.push(id);return 'R'+(refs.length-1);};
 const record=JSON.stringify({carePlan:{ref:'R0',baby:baby.baby_name,caregiver:baby.caregiver_name,plan:baby.plan},events:events.map(x=>({ref:ref('e'+x.id),when:x.created_at,kind:x.kind,summary:x.summary})),healthCards:(c.data??[]).map(x=>({ref:ref('c'+x.id),document:'Svara check-in',when:x.created_at,topic:x.category,observation:x.observation,structuredSummary:x.summary_text,reviewed:x.reviewed,...(session.role==='care-team'?{reviewNote:x.review_note}:{})})),appointments:(a.data??[]).map(x=>({ref:ref('a'+x.id),when:x.starts_at,reason:x.reason,status:x.status})),clinicalNotes:(n.data??[]).map((x:Record<string,unknown>)=>({ref:ref('n'+String(x['id'])),document:((a.data??[]).find(y=>y.id===x['appointment_id'])?.location as Record<string,unknown>|null)?.['mode']==='online'?'Online appointment summary':'In-person appointment summary',when:x['created_at'],observations:x['observations'],decision:x['decision'],followUp:x['follow_up']}))}).slice(0,24000);
 const {sutraGuidance,sutraReplyLanguage,sutraLanguageInstruction,splitSutraSources,formatSutraBody}=await import('./sutra-domain');
 const language=sutraReplyLanguage(data.question);const langRule=sutraLanguageInstruction(language);
 const {sutraScheduleIntent}=await import('./sutra-domain');const wantsSchedule=session.role==='care-team'&&sutraScheduleIntent(data.question);
 const focusRefs=data.focus.map(f=>refs.indexOf(f)).filter(i=>i>=0).map(i=>'R'+i);
 const system=`You are Sutra, Nayuva AI's care-journey assistant for ${session.role==='care-team'?'a clinician':'a caregiver'}. Answer ONLY from the authorized care record below. ${sutraGuidance}\n\n${langRule}\nCurrent time: ${new Date().toISOString()}. Do not assume a scheduled appointment happened.${wantsSchedule?' The clinician wants to schedule an appointment and you CAN help: an interactive scheduling card is attached below your reply, pre-filled with any date and time they mentioned. Reply in one or two warm sentences confirming you have prepared it and that they only need to check the details and press Approve. Never say you cannot schedule or lack permission, and never say it is already booked.':''}${focusRefs.length?` The person selected these records: ${focusRefs.join(', ')}.`:''}\nRECORD: ${record}`;
 const userContent=data.question+(data.attachments.length?'\nUnreviewed user-provided attachments (not verified records):\n'+data.attachments.map(f=>`${f.name}: ${f.text}`).join('\n'):'');
 const modelHistory=history.map(m=>({role:m.role,content:(m.role==='assistant'?splitSutraSources(m.content).body:m.content).replace(/\[\[(schedule|booked):[^\]]*\]\]/g,'')}));
 const {sarvamChat,SarvamError}=await import('./sarvam.server');let answer:string;
 try{answer=await sarvamChat([{role:'system',content:system},...modelHistory,{role:'user',content:`${userContent}\n\n(${langRule} Use short paragraphs and bullet points where helpful. End with the SOURCES line if you used the record.)`}],{temperature:0.3});}catch(e){throw new Error(e instanceof SarvamError?e.message:'Sutra could not answer right now.');}
 if(!conversationId){const created=await db.from('sutra_conversations').insert({baby_id:baby.id,workspace,audience:session.role,title:data.question.slice(0,100)}).select('id').single();check(created.error);if(!created.data)throw new Error('Conversation could not be saved.');conversationId=created.data.id;}
 {const p=splitSutraSources(answer.replace(/<think>[\s\S]*?<\/think>/g,''));const used=p.sources.map(x=>{const m=/^R(\d+)$/.exec(x);return m?refs[Number(m[1])]:refs.find(v=>v===x||v.startsWith(x));}).filter((x):x is string=>!!x&&/^[cn]/.test(x));answer=formatSutraBody(p.body)+(used.length?`\n\n[[sources:${[...new Set(used)].join(',')}]]`:'');}
 if(wantsSchedule)answer+=`\n\n[[schedule:${baby.id}]]`;
 const now=Date.now();check((await db.from('sutra_messages').insert([{conversation_id:conversationId,role:'user',content:userContent,created_at:new Date(now).toISOString()},{conversation_id:conversationId,role:'assistant',content:answer,created_at:new Date(now+1).toISOString()}])).error);
 check((await db.from('sutra_conversations').update({updated_at:new Date(now+1).toISOString()}).eq('id',conversationId)).error);
 return {answer,conversationId};
});

export const prepareSvaraSession=createServerFn({method:'POST'}).inputValidator(z.object({channel:z.enum(['website_voice','phone']),language:z.string().max(40).optional()})).handler(async({data})=>{
 const session=await authorized('caregiver'); if(!session.caregiverProfileId)throw new Error('Choose your caregiver profile first.');
 const baby=await babyAccess(session.db,session.caregiverProfileId,'caregiver'); const db=session.db; const plan=baby.plan as unknown as import('./care-domain').CarePlan;
 const {data:cards,error:cardError}=await db.from('health_cards').select('created_at,category,quote,reviewed').eq('baby_id',baby.id).order('created_at',{ascending:false}).limit(12);check(cardError);
 // Svara is always available: a due slot reuses its scheduled time, otherwise the check-in is ad-hoc.
 const slot=nextCheckin(plan,baby.created_at,cards?.[0]?.created_at);const scheduledFor=slot.due?slot.scheduledFor:new Date().toISOString();
 const {data:questions,error:qError}=await db.from('question_bank').select('id,topic,first_wording,returning_wording,response_type,validation,version').eq('active',true).eq('approval_status','approved').in('topic',[...plan.categories,'Caregiver concerns']);check(qError);
 const {data:instructions,error:iError}=await db.from('followup_instructions').select('instruction,topic,expires_on').eq('baby_id',baby.id).eq('plan_version',baby.plan_version).eq('status','active');check(iError);
 const {data:existing,error:xError}=await db.from('checkin_sessions').select('*').eq('baby_id',baby.id).eq('scheduled_for',scheduledFor).maybeSingle();check(xError);
 let checkin=existing;
 // The caregiver's chosen language travels with this check-in so both channels and the agent's tools start in it.
 const {languageName}=await import('./svara-languages');const language=languageName(data.language)?data.language!:undefined;const snapshot=(language?{...(baby.plan as Record<string,unknown>),language}:baby.plan) as NonNullable<Json>;
 if(!checkin){const {data:created,error}=await db.from('checkin_sessions').insert({baby_id:baby.id,caregiver_name:baby.caregiver_name,plan_version:baby.plan_version,plan_snapshot:snapshot,scheduled_for:scheduledFor,channel:data.channel,status:'in_progress',started_at:new Date().toISOString(),question_ids:(questions??[]).map(q=>q.id),agent_version:'1'}).select().single();check(error);checkin=created;}
 if(!checkin)throw new Error('Check-in could not be created.');
 if(checkin.status==='submitted')throw new Error('This check-in has already been submitted.');
 if(language&&((checkin.plan_snapshot??{}) as Record<string,unknown>)['language']!==language){const next={...((checkin.plan_snapshot??{}) as Record<string,unknown>),language} as NonNullable<Json>;check((await db.from('checkin_sessions').update({plan_snapshot:next}).eq('id',checkin.id)).error);checkin={...checkin,plan_snapshot:next};}
 if(['incomplete','scheduled','failed'].includes(checkin.status)){check((await db.from('checkin_sessions').update({status:'in_progress',channel:data.channel}).eq('id',checkin.id)).error);checkin={...checkin,status:'in_progress'};}
 const {buildSvaraVariables}=await import('./svara-context.server');const spoken=((checkin.plan_snapshot??{}) as Record<string,unknown>)['language']??plan.language;const vars=await buildSvaraVariables(db as never,baby.id,checkin.id,{...(baby.plan as Record<string,unknown>),language:spoken,babyName:baby.baby_name});
 return {sessionId:checkin.id,profileId:baby.id,babyName:baby.baby_name,language:String(spoken??''),phone:checkin.destination_phone||plan.mobile,transcript:checkin.transcript,summary:checkin.summary,questions:questions??[],context:{language_name:languageName(spoken),baby_name:baby.baby_name,caregiver_name:baby.caregiver_name,check_in_id:checkin.id,check_in_status:checkin.status,gender:plan.sex,...vars},phoneAvailable:true,callStatus:checkin.call_status,phoneBlocker:''};
});
export const saveSvaraTranscript=createServerFn({method:'POST'}).inputValidator(z.object({sessionId:z.string().uuid(),lines:z.array(z.object({role:z.enum(['user','bot']),content:z.string().min(1).max(6000)})).max(200),interrupted:z.boolean().default(false)})).handler(async({data})=>{
 const auth=await authorized('caregiver');const {data:s,error}=await auth.db.from('checkin_sessions').select('*').eq('id',data.sessionId).eq('baby_id',auth.caregiverProfileId??'').single();check(error);if(!s||s.status==='submitted')throw new Error('Check-in unavailable.');
 check((await auth.db.from('checkin_sessions').update({transcript:data.lines as NonNullable<Json>,status:data.interrupted?'incomplete':'in_progress'}).eq('id',s.id)).error);return {ok:true};
});
export const saveSvaraPhone=createServerFn({method:'POST'}).inputValidator(z.object({sessionId:z.string().uuid(),phone:z.string().trim().regex(/^\+91[6-9]\d{9}$/,'Enter an Indian mobile number as +91XXXXXXXXXX'),consent:z.literal(true)})).handler(async({data})=>{
 const auth=await authorized('caregiver');await limit(`call:${auth.tokenHash.slice(0,32)}`,LIMITS.calls,'call requests');const {data:s,error}=await auth.db.from('checkin_sessions').select('*').eq('id',data.sessionId).eq('baby_id',auth.caregiverProfileId??'').single();check(error);if(!s||s.status==='submitted')throw new Error('Check-in unavailable.');
 const active=['initiating','call_placed','in_progress'];
 // Only a near-simultaneous double tap is ignored; any later request is an explicit retry and always places a fresh call.
 if(s.call_status&&active.includes(s.call_status)&&s.started_at&&Date.now()-new Date(s.started_at).getTime()<20*1000)return {status:s.call_status,message:'A call is already on its way. Please wait for it.'};
 const key=process.env['SARVAM_API_KEY'];if(!key)throw new Error('Phone calling is not configured.');
 const {data:baby}=await auth.db.from('care_profiles').select('baby_name,caregiver_name,plan').eq('id',s.baby_id).single();const bp=(baby?.plan??{}) as Record<string,unknown>;
 const now=new Date().toISOString();
 const {data:locked}=await auth.db.from('checkin_sessions').update({destination_phone:data.phone,consent_at:now,channel:'phone',call_status:'initiating',failure_code:null,started_at:now,attempt_id:null,transcript:[],status:'in_progress'}).eq('id',s.id).or(`call_status.is.null,call_status.not.in.(initiating,call_placed,in_progress),started_at.lt.${new Date(Date.now()-20*1000).toISOString()}`).select('id');
 if(!locked?.length)return {status:'initiating',message:'A call is already on its way. Please wait for it.'};
 const {registeredSvaraVariables}=await import('./svara-agent-contract');const {buildSvaraVariables}=await import('./svara-context.server');const dayVars=await buildSvaraVariables(auth.db as never,s.baby_id,s.id,{...bp,language:((s.plan_snapshot??{}) as Record<string,unknown>)['language']??bp['language'],babyName:baby?.baby_name});
 const {webhookToken}=await import('./svara-webhook-auth');const token=await webhookToken(s.id,key);
 const {languageName:agentLanguage}=await import('./svara-languages');const startLanguage=agentLanguage(((s.plan_snapshot??{}) as Record<string,unknown>)['language']??bp['language']);
 // The call starts in the caregiver's chosen language: Sarvam is told the starting language and the greeting already written in it.
 const overrides=startLanguage?{app_overrides:{initial_language_name:startLanguage,initial_bot_message:dayVars.opening_line}}:{};
 const body={app_config:{app_id:process.env['SARVAM_APP_ID']||'Conversatio-1e149739-300e',app_version:1,app_type:'agent',...overrides,connection_config:{connection_id:'669e55c1-5a-9e2d7690-851d',agent_phone_number:'+918064268877'},agent_variables:registeredSvaraVariables({baby_name:baby?.baby_name??'',caregiver_name:baby?.caregiver_name??s.caregiver_name,check_in_id:s.id,check_in_status:'in_progress',gender:String(bp['sex']??''),session_type:dayVars.session_type})},user_config:{user_phone_number:data.phone},webhook_config:{url:`https://health.nayuva.dev/api/public/sarvam-webhook?token=${token}`,metadata:{check_in_id:s.id}}};
 const place=(b:unknown)=>fetch('https://apps.sarvam.ai/api/outbounds/v1/orgs/01a06c4c-1ad9-769a-9b30-14878bafef8a/workspaces/01a06c4c-1ae1-7d6f-a195-f7c92c3f2058/outbounds',{method:'POST',headers:{'X-API-Key':key,'Content-Type':'application/json'},body:JSON.stringify(b)});
 let res:Response;try{res=await place(body);
  // If Sarvam rejects the language settings, the call is still placed; the language rule in the brief then applies.
  if((res.status===400||res.status===422)&&startLanguage){console.error('Sarvam rejected the starting language settings',res.status,(await res.text()).slice(0,300));const {app_overrides:_dropped,...plain}=body.app_config as typeof body.app_config&{app_overrides?:unknown};void _dropped;res=await place({...body,app_config:plain});}
 }catch{await auth.db.from('checkin_sessions').update({call_status:'failed',failure_code:'network_error'}).eq('id',s.id);throw new Error('Could not reach the calling service. Please try again.');}
 const text=await res.text();let json:Record<string,unknown>={};try{json=JSON.parse(text);}catch{/* non-json */}
 const attempt=typeof json['attempt_id']==='string'?json['attempt_id']:null;
 if(!res.ok||!attempt){const code=res.status===401||res.status===403?'auth_error':res.status===400||res.status===422?'invalid_request':res.status===402?'telephony_balance':res.status>=500?'provider_error':`http_${res.status}`;console.error('Sarvam outbound failed',res.status,text.slice(0,500));await auth.db.from('checkin_sessions').update({call_status:'failed',failure_code:code}).eq('id',s.id);throw new Error(code==='invalid_request'?'Sarvam rejected the call configuration. No call was placed.':code==='auth_error'?'Sarvam has not authorized phone calling for this configuration.':code==='telephony_balance'?'Phone calling is paused because the calling balance is insufficient.':'The call could not be placed right now. Please try again shortly.');}
 check((await auth.db.from('checkin_sessions').update({attempt_id:attempt,call_status:'call_placed'}).eq('id',s.id)).error);
 return {status:'call_placed',message:'Svara is calling your phone now. Answer to complete your check-in.'};
});
export const getSvaraCallStatus=createServerFn({method:'POST'}).inputValidator(z.object({sessionId:z.string().uuid()})).handler(async({data})=>{
 const auth=await authorized('caregiver');const {data:s,error}=await auth.db.from('checkin_sessions').select('call_status,status,failure_code,summary,transcript').eq('id',data.sessionId).eq('baby_id',auth.caregiverProfileId??'').single();check(error);const sm=(s?.summary??{}) as Record<string,unknown>;return {emergency:storedEmergency(s?.summary),callStatus:s?.call_status??null,status:s?.status??null,failure:s?.failure_code??null,draft:s?.status==='awaiting_confirmation'&&typeof sm['summary']==='string'?sm['summary']:null,transcript:(s?.status==='awaiting_confirmation'?s.transcript:[]) as {role:'user'|'bot';content:string}[]};
});
export const summarizeSvaraSession=createServerFn({method:'POST'}).inputValidator(z.object({sessionId:z.string().uuid()})).handler(async({data})=>{
 const auth=await authorized('caregiver');const {data:s,error}=await auth.db.from('checkin_sessions').select('*').eq('id',data.sessionId).eq('baby_id',auth.caregiverProfileId??'').single();check(error);if(!s||(s.status==='submitted'&&!storedEmergency(s.summary).length))throw new Error('Check-in unavailable.');
 const {transcriptSchema}=await import('./svara-session-domain');const transcript=transcriptSchema.parse(s.transcript);if(!transcript.some(l=>l.role==='user')&&!storedEmergency(s.summary).length)throw new Error('No caregiver responses were recorded.');
 // An emergency the server already found on this check-in is sent however the conversation ended.
 const flagged=storedEmergency(s.summary);if(flagged.length){const sent=await sendEmergencyCard(auth.db,s,transcript,flagged);return {summary:sent.summary,emergency:true as const,reasons:flagged};}
 // Interrupted or abandoned conversations never become a card; the check-in starts again.
 const {isConversationComplete}=await import('./svara-agent-contract');if(s.status==='incomplete'||!isConversationComplete(transcript))throw new Error('This conversation ended before it was complete. Please start the check-in again.');
 const summary=await draftSvaraSummary(transcript,s.plan_snapshot);
 // A Priority finding never waits for the caregiver's approval: the card goes straight to the nurse.
 if(summary.card.priority===URGENT){const reasons=summary.card.rules?.length?summary.card.rules:[summary.card.priorityReason||'Urgent danger sign reported'];await sendEmergencyCard(auth.db,s,transcript,reasons,summary.card);return {...summary,emergency:true as const,reasons};}
 const scoring={priority:summary.card.priority,reason:summary.card.priorityReason,source:'triage_rules',rules:summary.card.rules??[],note:'Category set by fixed triage rules; the nurse confirms.'};check((await auth.db.from('checkin_sessions').update({summary:{...summary,scoring} as Json,status:'awaiting_confirmation'}).eq('id',s.id)).error);return {...summary,emergency:false as const,reasons:[] as string[]};
});
export const confirmSvaraSession=createServerFn({method:'POST'}).inputValidator(z.object({sessionId:z.string().uuid(),summary:z.string().trim().min(1).max(5000)})).handler(async({data})=>{
 const auth=await authorized('caregiver');const {data:s,error}=await auth.db.from('checkin_sessions').select('*').eq('id',data.sessionId).eq('baby_id',auth.caregiverProfileId??'').single();check(error);if(!s)throw new Error('Check-in unavailable.');
 if(s.status==='submitted'){const {data:existing,error:existingError}=await auth.db.from('health_cards').select('id').eq('session_id',s.id).single();check(existingError);return {ok:true,cardId:existing?.id};}
 if(s.status!=='awaiting_confirmation')throw new Error('Prepare and review your Health Card before sending.');
 const stored=((s.summary??{}) as Record<string,unknown>)['summary'];const {reviewedSvaraSummary}=await import('./svara-session-domain');const text=reviewedSvaraSummary(stored,data.summary);
 const {parseCard,cardText}=await import('./care-card');const card=parseCard(text);
 const {data:cardId,error:saveError}=await auth.db.rpc('confirm_svara_card',{p_session:s.id,p_baby:s.baby_id,p_summary:text});check(saveError);
 if(card&&cardId){const category=card.topics.filter(t=>t.status!=='Not discussed').map(t=>t.title).join(', ').slice(0,100)||'Check-in';check((await auth.db.from('health_cards').update({priority:card.priority,category,observation:card.topics.some(t=>t.status==='Concern')?'Clinician attention requested':'Caregiver reported',scoring_result:{source:'triage_rules',priority:card.priority,reason:card.priorityReason,rules:card.rules??[],note:'Category set by fixed triage rules; the nurse confirms.'} as Json}).eq('id',cardId as unknown as string)).error);await auth.db.from('care_events').update({summary:cardText(card).slice(0,2000)}).eq('baby_id',s.baby_id).eq('summary',text);}
 return {ok:true,cardId};
});

/** Shared Svara draft (browser + phone). The model only writes the topic summary and extracts what the caregiver said;
 * the Priority / Review / Routine category is decided by the fixed rules in triage-rules, never by the model. */
export async function draftSvaraSummary(transcript:{role:string;content:string}[],plan:unknown){
 const {sarvamChat,parseJsonObject}=await import('./sarvam.server');const {normalizeCard}=await import('./care-card');const {FACTS_PROMPT,factsWithSpoken,triageCard}=await import('./triage-rules');const {babyDay}=await import('./day-protocol');const {vaccinesDue}=await import('./vaccination');const {ageInDays,indiaDate}=await import('./growth-data');
 const p=((plan??{}) as Record<string,unknown>);const topics=p['categories']??[];
 const out=await sarvamChat([{role:'system',content:'You turn a newborn home check-in transcript into a structured Health Card. Use ONLY what the caregiver (role user) said; never invent answers, diagnose or recommend treatment. Make one topic ONLY for each care topic that was actually asked about and answered in this transcript (use the care topic name as title, max 4 words); never add a topic that was not talked about, and add "Caregiver concerns" only if the caregiver raised one. finding = a compact, specific topic-wise summary retaining reported amounts, frequencies, dates and changes (up to 200 characters); never a general paragraph. status = "Normal" when the caregiver reported nothing unusual, "Concern" when they reported a problem, change or worry. Never output a topic with status "Not discussed"; omit it instead. quote = the caregiver\'s own short words. Do NOT decide a priority or category; fixed rules do that. summary = a 2-4 sentence concluding paragraph that synthesises the stated facts only (no new findings, diagnoses or advice). '+FACTS_PROMPT+' Reply JSON only: {"topics":[{"title":string,"finding":string,"status":string,"quote":string}],"summary":string,"facts":{"temperatureC":number|null,"feeds24h":number|null,"wetDiapers24h":number|null,"weightKg":number|null,"weightDate":string|null,"signs":{[key]:"yes"|"no"|"unknown"},"vaccination":{"birth":string,"sixWeek":string}}}.'},{role:'user',content:JSON.stringify({today:indiaDate(Date.now()),careTopics:topics,transcript}).slice(0,20000)}],{maxTokens:2200});
 const raw=parseJsonObject(out) as Record<string,unknown>|null;
 // The model's own category is ignored: start from Routine and let the rules and reported concerns raise it.
 const base=normalizeCard({...(raw??{}),priority:'Routine'});
 // Without a date of birth the day-specific rules (first 24 hours, after day 14) cannot apply.
 const day=typeof p['dob']==='string'&&p['dob']?babyDay(p['dob']):2;const selected=Array.isArray(p['vaccinations'])?(p['vaccinations'] as string[]):undefined;const due=vaccinesDue(selected,day);
 const facts=factsWithSpoken(raw?.['facts'],transcript);
 if(facts){
  // A weight is dated only when the caregiver said when it was measured, and never before birth or in the future.
  const age=facts.weightDate&&typeof p['dob']==='string'?ageInDays(p['dob'],facts.weightDate):NaN;if(!Number.isFinite(age)||age<0||(facts.weightDate??'')>indiaDate(Date.now()))facts.weightDate=null;
  // A yes to the Day 41 reminder is not a confirmation that the six-week doses were given.
  if(day<42)facts.vaccination.sixWeek='unknown';
 }
 const weightAge=facts?.weightDate&&typeof p['dob']==='string'?ageInDays(p['dob'],facts.weightDate):undefined;
 const card=triageCard(base,facts,{day,birthWeight:typeof p['birthWeight']==='number'?p['birthWeight']:undefined,weightAgeDays:weightAge,vaccinesDue:{birth:due.birth,sixWeek:due.sixWeek}});
 return {summary:JSON.stringify(card),card,observations:[] as string[],missingInformation:[] as string[]};
}
const sttLangs=['unknown','en-IN','hi-IN','bn-IN','gu-IN','kn-IN','ml-IN','mr-IN','od-IN','pa-IN','ta-IN','te-IN'] as const;
export const transcribeSpeech=createServerFn({method:'POST'}).inputValidator(z.object({audio:z.string().min(100).max(7_000_000),mime:z.string().max(80),language:z.enum(sttLangs).default('unknown')})).handler(async({data})=>{
 await authorized();const {sarvamTranscribe,SarvamError}=await import('./sarvam.server');
 const bin=Uint8Array.from(atob(data.audio),c=>c.charCodeAt(0));const type=data.mime.split(';')[0]||'audio/webm';
 try{const r=await sarvamTranscribe(new Blob([bin],{type}),type.includes('wav')?'audio.wav':'audio.webm',data.language);if(!r.transcript)throw new SarvamError('No speech was recognised. Please try again or type.','empty');return r;}catch(e){throw new Error(e instanceof SarvamError?e.message:'Speech could not be recognised.');}
});
export const speakText=createServerFn({method:'POST'}).inputValidator(z.object({text:z.string().trim().min(1).max(1500),language:z.enum(['en-IN','hi-IN','bn-IN','gu-IN','kn-IN','ml-IN','mr-IN','od-IN','pa-IN','ta-IN','te-IN']).default('en-IN')})).handler(async({data})=>{
 await authorized();const {sarvamSpeak,SarvamError}=await import('./sarvam.server');
 try{return {audio:await sarvamSpeak(data.text.replace(/\[[^\]]*\]/g,''),data.language)};}catch(e){throw new Error(e instanceof SarvamError?e.message:'Audio could not be generated.');}
});
// Reads one short piece of a document aloud in the website's language; wording in another language is translated first.
export const readAloud=createServerFn({method:'POST'}).inputValidator(z.object({text:z.string().trim().min(1).max(600),language:z.enum(SPEECH_LANGUAGES)})).handler(async({data})=>{
 const session=await authorized();await limit(`speech:${session.tokenHash.slice(0,32)}`,LIMITS.speech,'read-aloud requests');const {sarvamSpeak,sarvamTranslate,SarvamError}=await import('./sarvam.server');
 try{const text=needsTranslation(data.text,data.language)?await sarvamTranslate(data.text,data.language):data.text;return {audio:await sarvamSpeak(text,data.language)};}catch(e){throw new Error(e instanceof SarvamError?e.message:'The document could not be read aloud.');}
});
export const structureLekhaNote=createServerFn({method:'POST'}).inputValidator(z.object({appointmentId:z.string().uuid(),note:z.string().trim().min(1).max(12000),checklist:z.array(z.object({key:z.string().max(40),title:z.string().max(120)})).max(30)})).handler(async({data})=>{
 const {db}=await authorized('care-team');const {data:a}=await db.from('care_appointments').select('*').eq('id',data.appointmentId).single();if(!a)throw new Error('Appointment unavailable');const b=await babyAccess(db,a.baby_id,'care-team');
 const {sarvamChat,parseJsonObject,SarvamError}=await import('./sarvam.server');const {normalizeCard}=await import('./care-card');
 try{const out=await sarvamChat([{role:'system',content:'You are Lekha. Turn a clinician\'s own appointment note into a structured documentation card. Use ONLY facts stated in the note; never add findings, diagnoses, treatments or medication changes. One topic per checklist topic the note actually covers (title = that checklist topic, max 4 words), plus "Decision" and "Follow-up" topics if stated. finding = one concise clinical phrase (up to 200 characters). status "Normal" for unremarkable findings, "Concern" for any abnormal finding or action needed. quote = short excerpt from the note. priority for the care journey: "Priority Review" if the note states urgent action or warning signs, "Review Needed" if follow-up or monitoring is stated, else "Routine". priorityReason max 10 words. summary = a 2-4 sentence concluding paragraph that synthesises the stated facts only (no new findings, diagnoses or advice). Reply JSON only: {"topics":[{"title":string,"finding":string,"status":string,"quote":string}],"priority":string,"priorityReason":string,"summary":string}.'},{role:'user',content:JSON.stringify({appointmentReason:a.reason,carePlanTopics:(b.plan as Record<string,unknown>)['categories']??[],checklist:data.checklist.map(c=>c.title),note:data.note})}],{maxTokens:1500});
  return normalizeCard(parseJsonObject(out));}
 catch(e){throw new Error(e instanceof SarvamError?e.message:'Lekha could not organise this note. Please try again.');}
});

/** Recorded weights for one baby's growth chart. Families see their own baby; doctors only their assigned babies. */
export const getGrowth=createServerFn({method:'POST'}).inputValidator(z.object({babyId:z.string().uuid()})).handler(async({data})=>{
 const {db,role}=await authorized();const b=await babyAccess(db,data.babyId);const p=b.plan as unknown as import('./care-domain').CarePlan;
 const {data:cards,error}=await db.from('health_cards').select('summary_text,created_at').eq('baby_id',b.id).order('created_at',{ascending:false}).limit(200);check(error);
 const {parseCard}=await import('./care-card');const {weightPoints,indiaDate}=await import('./growth-data');
 // A weight the caregiver stated without saying when it was measured is not plotted: its age would be a guess.
 const checkins=(cards??[]).flatMap(c=>{const k=parseCard(c.summary_text);return k?.weightKg&&k.weightDate?[{date:k.weightDate,kg:k.weightKg}]:[];});
 return {babyName:b.baby_name,sex:p.sex,dob:p.dob,canRecord:role==='care-team',today:indiaDate(Date.now()),points:weightPoints({dob:p.dob,birthWeight:Number(p.birthWeight),checkins,log:(p.weightLog??[]).map(w=>({date:w.date,kg:w.kg}))})};
});
/** Doctors and nurses can add a measured weight; it is stored with the baby's Care Plan and never replaces earlier entries. */
export const addWeight=createServerFn({method:'POST'}).inputValidator(z.object({babyId:z.string().uuid(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),kg:z.number().min(0.5).max(10)})).handler(async({data})=>{
 const {db,staff}=await authorized('care-team');const b=await babyAccess(db,data.babyId);const p=b.plan as unknown as import('./care-domain').CarePlan;
 const {ageInDays,indiaDate}=await import('./growth-data');const age=ageInDays(p.dob,data.date);
 if(!Number.isFinite(age)||age<0)throw new Error('The measurement date cannot be before the date of birth.');
 if(data.date>indiaDate(Date.now()))throw new Error('The measurement date cannot be in the future.');
 const log=[...(p.weightLog??[]).filter(w=>w.date!==data.date),{date:data.date,kg:Math.round(data.kg*100)/100,by:staff?.name??'Care team'}].sort((a,b)=>a.date.localeCompare(b.date)).slice(-60);
 check((await db.from('care_profiles').update({plan:{...(b.plan as Record<string,unknown>),weightLog:log} as NonNullable<Json>}).eq('id',b.id)).error);
 await audit(db,staff,'Recorded a weight measurement','Recorded a weight measurement');return {ok:true};
});

export const getTaalRoster=createServerFn({method:'GET'}).handler(async()=>{
 const {db,staff}=await authorized('care-team');const now=Date.now(),start=new Date(now-14*86400000).toISOString();
 let bq=db.from('care_profiles').select('*').eq('workspace',workspace);if(staff?.role==='doctor')bq=bq.eq('assigned_doctor_id',staff.id);const b=await bq;check(b.error);const babies=b.data??[],ids=babies.map(x=>x.id);
 if(!ids.length)return {now:new Date(now).toISOString(),rows:[]};
 const [a,s,h,n]=await Promise.all([db.from('care_appointments').select('*').in('baby_id',ids),db.from('checkin_sessions').select('id,baby_id,scheduled_for,status,channel,completed_at,started_at').in('baby_id',ids),db.from('health_cards').select('baby_id,scheduled_for,priority,reviewed,created_at,category,session_id').in('baby_id',ids),db.from('clinical_notes').select('baby_id,appointment_id').in('baby_id',ids)]);[a,s,h,n].forEach(r=>check(r.error));
 const {scheduledWindow,summarizeActivity}=await import('./taal-domain');
 return {now:new Date(now).toISOString(),rows:babies.map(b=>{const p=b.plan as unknown as import('./care-domain').CarePlan;const effective=b.updated_at;
 const appointments=(a.data??[]).filter(x=>x.baby_id===b.id),sessions=(s.data??[]).filter(x=>x.baby_id===b.id),cards=(h.data??[]).filter(x=>x.baby_id===b.id);
 const build=(days:number)=>{const from=new Date(now-days*86400000).toISOString();const list:import('./taal-domain').TaalEvent[]=scheduledWindow(p,effective,now,days).map(t=>{const when=new Date(t).toISOString();const done=sessions.some(x=>!!x.scheduled_for&&Date.parse(x.scheduled_for)===t&&x.status==='submitted')||cards.some(x=>!!x.scheduled_for&&Date.parse(x.scheduled_for)===t);return {id:when,when,kind:'Svara' as const,complete:done,detail:done?'Submitted check-in':'Scheduled check-in overdue'};});
 for(const x of appointments)if(x.starts_at>=from&&Date.parse(x.starts_at)<=now&&x.status!=='Cancelled')list.push({id:x.id,when:x.starts_at,kind:'Appointment',complete:x.status==='Completed',detail:`${x.reason} · ${x.status}`});
 return list.sort((a,b)=>a.when.localeCompare(b.when));};
 const events=build(14),history=build(42);const checkins=events.filter(x=>x.kind==='Svara'),visits=events.filter(x=>x.kind==='Appointment'),recentCards=cards.filter(x=>x.created_at>=start);
 const submitted=sessions.filter(x=>x.status==='submitted'),linked=new Set(submitted.map(x=>x.id));
 const last=submitted.map(x=>x.completed_at??x.scheduled_for??x.started_at).filter((x):x is string=>!!x).sort().at(-1)??null;
 const next=appointments.filter(x=>!['Cancelled','Completed'].includes(x.status)&&Date.parse(x.starts_at)>now).sort((x,y)=>x.starts_at.localeCompare(y.starts_at))[0];
 return {id:b.id,baby:b.baby_name,caregiver:b.caregiver_name,mobile:p.mobile??'',language:p.language??'',relationship:p.relationship??'',effectiveAt:effective,...summarizeActivity(events),events,history,
 metrics:{checkinsCompleted:checkins.filter(x=>x.complete).length,checkinsDue:checkins.length,appointmentsCompleted:visits.filter(x=>x.complete).length,appointmentsDue:visits.length,lifetimeCheckins:submitted.length+cards.filter(x=>!x.session_id||!linked.has(x.session_id)).length,lifetimeAppointments:appointments.filter(x=>x.status==='Completed').length,cards:recentCards.length,pendingReview:recentCards.filter(x=>!x.reviewed).length,documented:(n.data??[]).filter(x=>x.baby_id===b.id).length,web:submitted.filter(x=>x.channel==='website_voice').length,phone:submitted.filter(x=>x.channel==='phone').length,lastCheckin:last,latestCard:cards.sort((x,y)=>y.created_at.localeCompare(x.created_at))[0]??null,nextAppointment:next?{when:next.starts_at,reason:next.reason}:null,priority:recentCards.filter(x=>x.priority==='Priority Review').length,review:recentCards.filter(x=>x.priority==='Review Needed').length,routine:recentCards.filter(x=>x.priority==='Routine').length}};})};
});

/** Reads every row of a query in pages, because one request returns at most a fixed number of rows. */
async function allRows<T>(page:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>){const size=1000,rows:T[]=[];for(let from=0;;from+=size){const r=await page(from,from+size-1);check(r.error);rows.push(...(r.data??[]));if((r.data??[]).length<size)return rows;}}
/** Monthly outcome reports for nurses: clinic-wide counts only, worked out from the records nurses already manage. */
export const getOutcomeReports=createServerFn({method:'GET'}).handler(async()=>{
 const {db,staff}=await clinician('nurse');const now=Date.now();
 const b=await db.from('care_profiles').select('id,created_at,plan').eq('workspace',workspace);check(b.error);const babies=b.data??[],ids=babies.map(x=>x.id);
 const {buildReport,reportMonths,monthBounds}=await import('./report-domain');
 // Only the months the report covers are read, a page at a time, so the database's row cap can never quietly shorten a count.
 const months=reportMonths(babies,now),since=new Date(monthBounds(months.at(-1)??months[0]!).start).toISOString();
 const [cards,sessions,visits,calls,f]=await Promise.all([
  allRows((from,to)=>db.from('health_cards').select('baby_id,created_at,scheduled_for,priority,triage_status,reviewed,triaged_at,summary_text').in('baby_id',ids).gte('created_at',since).order('id').range(from,to)),
  allRows((from,to)=>db.from('checkin_sessions').select('baby_id,scheduled_for,status,channel').in('baby_id',ids).gte('scheduled_for',since).order('id').range(from,to)),
  allRows((from,to)=>db.from('care_appointments').select('baby_id,starts_at,status,location').in('baby_id',ids).gte('starts_at',since).order('id').range(from,to)),
  allRows((from,to)=>db.from('care_events').select('created_at').in('baby_id',ids).eq('kind',FOLLOW_UP_CALL).gte('created_at',since).order('id').range(from,to)),
  db.from('care_facility').select('settings').eq('workspace',workspace).maybeSingle()]);check(f.error);
 const input={now,babies,cards,sessions,appointments:visits.map(x=>({baby_id:x.baby_id,starts_at:x.starts_at,status:x.status,mode:String((x.location as Record<string,Json>|null)?.['mode']??'offline')})),calls};
 const facility=(f.data?.settings??{}) as Record<string,Json>;
 return {generatedAt:new Date(now).toISOString(),preparedBy:staff.name,facility:String(facility['facilityName']??'Nayuva'),months:months.map(key=>buildReport(input,key))};
});
/** Records that a nurse or doctor phoned a family to follow up, so the call is documented and counted in the monthly report. */
export const logFollowUpCall=createServerFn({method:'POST'}).inputValidator(z.object({babyId:z.string().uuid()})).handler(async({data})=>{
 const {db,staff}=await authorized('care-team');await babyAccess(db,data.babyId);
 check((await db.from('care_events').insert({baby_id:data.babyId,kind:FOLLOW_UP_CALL,summary:`Follow-up call to the caregiver by ${staff?.name??'the care team'}`,caregiver_visible:false})).error);
 await audit(db,staff,'Made a follow-up call','Phoned a family after a missed check-in or visit');return {ok:true};
});

async function onlineAccess(id:string){const auth=await authorized();const {data:a,error}=await auth.db.from('care_appointments').select('*').eq('id',id).single();check(error);if(!a)throw new Error('Appointment unavailable.');const baby=await babyAccess(auth.db,a.baby_id,auth.role);const {data:online}=await auth.db.from('online_appointments').select('*').eq('appointment_id',id).single();if(!online)throw new Error('This is not an online appointment.');return {...auth,appointment:a,baby,online};}
export const getOnlineAppointments=createServerFn({method:'GET'}).handler(async()=>{const auth=await authorized();let q=auth.db.from('care_profiles').select('id').eq('workspace',workspace);if(auth.role==='caregiver')q=q.eq('id',auth.caregiverProfileId??'');if(auth.staff?.role==='doctor')q=q.eq('assigned_doctor_id',auth.staff.id);const {data:b}=await q;const {data:a,error}=await auth.db.from('care_appointments').select('id').in('baby_id',(b??[]).map(x=>x.id));check(error);const {data:o,error:err}=await auth.db.from('online_appointments').select('appointment_id,status,failure_message').in('appointment_id',(a??[]).map(x=>x.id));check(err);return o??[];});
export const joinOnlineAppointment=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid(),consent:z.literal(true)})).handler(async({data})=>{
 const s=await onlineAccess(data.id);const a=s.appointment;
 if(['Completed','Cancelled'].includes(a.status))throw new Error('This appointment is closed.');
 let channel=s.online.room_url;
 if(!channel.startsWith('rtc:')){channel=`rtc:${crypto.randomUUID()}`;check((await s.db.from('online_appointments').update({room_url:channel,status:'ready',failure_message:null}).eq('appointment_id',a.id)).error);}
 check((await s.db.from('online_participation').upsert({appointment_id:a.id,role:s.role,profile_id:s.role==='caregiver'?s.baby.id:null,consent_at:new Date().toISOString()},{onConflict:'appointment_id,role'})).error);
 const caregiver=`${s.baby.caregiver_name||'Caregiver'} (caregiver)`;
 const {data:doc}=s.baby.assigned_doctor_id?await s.db.from('clinical_staff').select('name').eq('id',s.baby.assigned_doctor_id).maybeSingle():{data:null};const team=s.staff?.name??doc?.name??'Care Team';
 return {channel:`nayuva-${channel.slice(4)}`,role:s.role,selfName:s.role==='care-team'?team:caregiver,peerName:s.role==='care-team'?caregiver:team,clinician:s.staff?.name??doc?.name??'Care Team',babyName:s.baby.baby_name,reason:a.reason,babyId:s.baby.id,caregiverName:caregiver,startsAt:a.starts_at,dob:(s.baby.plan as {dob?:string}|null)?.dob,gestation:(s.baby.plan as {gestationalAge?:string}|null)?.gestationalAge};
});
function speakerFor(s:{role:string;baby:{caregiver_name:string|null}}){return s.role==='care-team'?'Care Team':`${s.baby.caregiver_name||'Caregiver'} (caregiver)`;}
export const onlineConsentStatus=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid()})).handler(async({data})=>{const s=await onlineAccess(data.id);const {data:c,error}=await s.db.from('online_participation').select('role').eq('appointment_id',data.id);check(error);return {bothConsented:(c??[]).some(x=>x.role==='care-team')&&(c??[]).some(x=>x.role==='caregiver')};});
// Each participant transcribes only its own microphone, so the speaker label comes from the server-verified role, never AI guessing.
export const transcribeOnlineSegment=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid(),key:z.string().uuid(),audio:z.string().min(100).max(3_000_000),when:z.string().datetime()})).handler(async({data})=>{
 const s=await onlineAccess(data.id);if(['Completed','Cancelled'].includes(s.appointment.status))throw new Error('This appointment is closed.');
 const {data:c}=await s.db.from('online_participation').select('role').eq('appointment_id',data.id);if(!c?.some(x=>x.role==='caregiver')||!c.some(x=>x.role==='care-team'))throw new Error('Both participants must consent first.');
 const {sarvamTranscribe}=await import('./sarvam.server');const bytes=Uint8Array.from(atob(data.audio),ch=>ch.charCodeAt(0));
 const r=await sarvamTranscribe(new Blob([bytes],{type:'audio/wav'}),'consultation.wav','unknown');const text=r.transcript.trim();if(!text)return null;
 check((await s.db.from('appointment_transcripts').upsert({appointment_id:data.id,event_key:data.key,speaker:speakerFor(s),content:text.slice(0,6000),spoken_at:data.when},{onConflict:'appointment_id,event_key',ignoreDuplicates:true})).error);return {ok:true};
});
export const getOnlineTranscript=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid()})).handler(async({data})=>{const s=await onlineAccess(data.id);if(s.role!=='care-team')return [];const {data:t,error}=await s.db.from('appointment_transcripts').select('event_key,speaker,content,spoken_at').eq('appointment_id',data.id).order('spoken_at');check(error);return t??[];});
// Ends the visit and hands the attributed transcript to Lekha; the draft card still requires clinician approval.
export const finishOnlineConsultation=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid()})).handler(async({data})=>{
 const s=await onlineAccess(data.id);if(s.role!=='care-team')return deny({status:403,reason:'Only the care team can end and document the consultation.',kind:s.kind});
 const {data:t,error}=await s.db.from('appointment_transcripts').select('speaker,content').eq('appointment_id',data.id).order('spoken_at');check(error);
 const notes=(t??[]).map(x=>`${x.speaker}: ${x.content}`).join('\n').slice(0,12000);if(!notes)throw new Error('No conversation was transcribed yet, so there is nothing to summarise.');
 const n=await s.db.from('clinical_notes').select('id').eq('appointment_id',data.id);check(n.error);if(n.data?.length)throw new Error('This appointment is already documented.');
 const ex=await s.db.from('lekha_captures').select('*').eq('appointment_id',data.id).maybeSingle();check(ex.error);
 if(ex.data&&['review','approved'].includes(ex.data.status))return {ok:true};
 if(ex.data)check((await s.db.from('lekha_captures').update({edited_notes:notes,status:'ended',revision:ex.data.revision+1,ended_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',ex.data.id)).error);
 else check((await s.db.from('lekha_captures').insert({appointment_id:data.id,baby_id:s.baby.id,mode:'live',consent_at:new Date().toISOString(),plan_snapshot:s.baby.plan,edited_notes:notes,status:'ended',ended_at:new Date().toISOString()})).error);
 if(s.appointment.status!=='Completed')check((await s.db.from('care_appointments').update({status:'Completed'}).eq('id',data.id).neq('status','Cancelled')).error);
 await audit(s.db,s.staff,'Completed a video consultation','Ended a video consultation and sent it to Lekha');
 return {ok:true};
});
export const getAppointmentTranscript=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid()})).handler(async({data})=>{const s=await onlineAccess(data.id);if(s.role!=='care-team')return deny({status:403,reason:'Only the care team can access the original appointment transcript.',kind:s.kind});const {data:t,error}=await s.db.from('appointment_transcripts').select('speaker,content,spoken_at').eq('appointment_id',data.id).order('spoken_at');check(error);return (t??[]).map(x=>`${x.speaker}: ${x.content}`).join('\n');});


async function lekhaAccess(appointmentId:string) {
 const auth=await authorized('care-team');
 const a=await auth.db.from('care_appointments').select('*').eq('id',appointmentId).single();check(a.error);
 if(!a.data)throw new Error('Appointment unavailable.');
 const baby=await babyAccess(auth.db,a.data.baby_id,'care-team');return {...auth,appointment:a.data,baby};
}
export const getLekhaCapture=createServerFn({method:'POST'}).inputValidator(z.object({appointmentId:z.string().uuid()})).handler(async({data})=>{
 const s=await lekhaAccess(data.appointmentId);const r=await s.db.from('lekha_captures').select('*').eq('appointment_id',data.appointmentId).maybeSingle();check(r.error);
 if(!r.data)return {capture:null,segments:[]};
 // Online visits supply speaker-labelled segments from each participant's own microphone after two-party consent.
 const capture=r.data;
 if(capture.mode==='live'&&capture.status==='capturing'&&capture.consent_at&&(s.appointment.location as Record<string,unknown>)?.['mode']==='online'){
  const t=await s.db.from('appointment_transcripts').select('*').eq('appointment_id',data.appointmentId);check(t.error);
  if(t.data?.length)check((await s.db.from('lekha_segments').upsert(t.data.map(x=>({capture_id:capture.id,event_key:x.id,speaker:x.speaker,content:x.content,spoken_at:x.spoken_at})),{onConflict:'capture_id,event_key',ignoreDuplicates:true})).error);
 }
 const lines=await s.db.from('lekha_segments').select('event_key,speaker,content,spoken_at').eq('capture_id',r.data.id).order('spoken_at');check(lines.error);
 return {capture:r.data,segments:lines.data??[]};
});
export const startLekhaCapture=createServerFn({method:'POST'}).inputValidator(z.object({appointmentId:z.string().uuid(),mode:z.enum(['live','after']),consent:z.literal(true)})).handler(async({data})=>{
 const s=await lekhaAccess(data.appointmentId);
 const existing=await s.db.from('lekha_captures').select('*').eq('appointment_id',data.appointmentId).maybeSingle();check(existing.error);
 if(existing.data){if(existing.data.status==='approved')throw new Error('This appointment is already documented.');
  // An opened capture with nothing saved may switch mode, so the clinician keeps the choice until a draft exists.
  if(existing.data.mode!==data.mode&&!existing.data.edited_notes.trim()&&['capturing','paused'].includes(existing.data.status)){
   if(!canStartLekhaMode(s.appointment,data.mode))throw new Error(data.mode==='after'?'Mark the appointment done in Milan before documenting after the visit.':'Live capture is available for today’s open appointments.');
   const u=await s.db.from('lekha_captures').update({mode:data.mode,consent_at:new Date().toISOString(),revision:existing.data.revision+1,updated_at:new Date().toISOString()}).eq('id',existing.data.id).eq('revision',existing.data.revision).select().single();
   if(u.error||!u.data)throw new Error('This appointment changed in another window. Reopen it to continue safely.');return u.data;}
  return existing.data;}
 if(!canStartLekhaMode(s.appointment,data.mode))throw new Error(data.mode==='after'?'Mark the appointment done in Milan before documenting after the visit.':'Live capture is available for today’s open appointments.');
 const n=await s.db.from('clinical_notes').select('id').eq('appointment_id',data.appointmentId);check(n.error);if(n.data?.length)throw new Error('This appointment is already documented.');
 const r=await s.db.from('lekha_captures').upsert({appointment_id:data.appointmentId,baby_id:s.baby.id,mode:data.mode,consent_at:new Date().toISOString(),plan_snapshot:s.baby.plan},{onConflict:'appointment_id',ignoreDuplicates:true}).select().single();check(r.error);
 if(!r.data)throw new Error('Capture already opened. Please reopen this appointment.');return r.data;
});
export const saveLekhaProgress=createServerFn({method:'POST'}).inputValidator(z.object({appointmentId:z.string().uuid(),notes:z.string().max(12000),revision:z.number().int().min(0),status:z.enum(['capturing','paused','ended'])})).handler(async({data})=>{
 const s=await lekhaAccess(data.appointmentId);const r=await s.db.from('lekha_captures').select('*').eq('appointment_id',data.appointmentId).single();check(r.error);
 if(!r.data||['approved','review'].includes(r.data.status))throw new Error('This capture is already awaiting review or approved.');
 if(data.status==='ended'&&!data.notes.trim())throw new Error('Add notes or capture a conversation before ending.');
 if(s.appointment.status==='Cancelled')throw new Error('The appointment was cancelled.');
 const saved=await s.db.from('lekha_captures').update({edited_notes:data.notes,status:data.status,revision:data.revision+1,updated_at:new Date().toISOString(),...(data.status==='ended'?{ended_at:new Date().toISOString()}:{})}).eq('id',r.data.id).eq('revision',data.revision).select().single();
 if(saved.error||!saved.data)throw new Error('This appointment changed in another window. Reopen it to continue safely.');
 if(data.status==='ended'&&s.appointment.status!=='Completed')check((await s.db.from('care_appointments').update({status:'Completed'}).eq('id',data.appointmentId).neq('status','Cancelled')).error);
 return saved.data;
});
export const transcribeLekhaSegment=createServerFn({method:'POST'}).inputValidator(z.object({appointmentId:z.string().uuid(),key:z.string().uuid(),audio:z.string().min(100).max(3_000_000),language:z.enum(sttLangs).default('unknown')})).handler(async({data})=>{
 const s=await lekhaAccess(data.appointmentId);const r=await s.db.from('lekha_captures').select('*').eq('appointment_id',data.appointmentId).single();check(r.error);
 if(!r.data?.consent_at||!['capturing','paused'].includes(r.data.status))throw new Error('Start a consented capture first.');
 const existing=await s.db.from('lekha_segments').select('*').eq('capture_id',r.data.id).eq('event_key',data.key).maybeSingle();check(existing.error);if(existing.data)return existing.data;
 const {sarvamTranscribe}=await import('./sarvam.server');const bytes=Uint8Array.from(atob(data.audio),c=>c.charCodeAt(0));
 const recognized=await sarvamTranscribe(new Blob([bytes],{type:'audio/wav'}),'conversation.wav',data.language);
 if(!recognized.transcript.trim())return null;
 const saved=await s.db.from('lekha_segments').upsert({capture_id:r.data.id,event_key:data.key,speaker:r.data.mode==='after'?'Clinician':'Conversation',content:recognized.transcript},{onConflict:'capture_id,event_key',ignoreDuplicates:true}).select().single();check(saved.error);return saved.data;
});
export const generateLekhaDraft=createServerFn({method:'POST'}).inputValidator(z.object({appointmentId:z.string().uuid()})).handler(async({data})=>{
 const s=await lekhaAccess(data.appointmentId);const r=await s.db.from('lekha_captures').select('*').eq('appointment_id',data.appointmentId).single();check(r.error);
 if(!r.data||!['ended','review'].includes(r.data.status)||!r.data.edited_notes.trim())throw new Error('End the appointment and save the notes first.');
 if(r.data.status==='review'&&r.data.draft_card)return careCardSchema.parse(r.data.draft_card);
 const {sarvamChat,parseJsonObject}=await import('./sarvam.server');const {normalizeCard}=await import('./care-card');
 const out=await sarvamChat([{role:'system',content:'You are Lekha, a silent documentation assistant. Summarize only the supplied appointment notes. Separate caregiver-reported statements from clinician observations and decisions. Lines may be labelled by speaker; when labelled only as Conversation, work out who is speaking from context (the clinician examines, measures and decides; the caregiver reports what happens at home) and attribute each fact correctly, but write the document as clinical sections, not as a dialogue. Notes may be in any language: write the document in clear English while keeping quotes in the original words. Never invent speaker roles that context does not support, diagnoses, advice, treatment or normal findings from absence. Preserve measurements and clinician decisions exactly. Make concise, specific topic findings up to 200 characters. Include only discussed topics. Status is Normal only if explicitly described as normal; Concern only for an explicitly stated concern; otherwise Not discussed. Missing category must be Review Needed. Never assess clinical risk or invent care decisions. Output JSON: {"topics":[{"title":"topic","finding":"summary","status":"Normal|Concern|Not discussed","quote":"exact evidence"}],"priority":"Priority Review|Review Needed|Routine","priorityReason":"brief reason","summary":"concluding paragraph"}. summary = a 2-4 sentence concluding paragraph that synthesises the stated facts only (no new findings, diagnoses or advice). Category is for human review; Routine only for explicitly unremarkable, complete documentation.'},{role:'user',content:JSON.stringify({appointmentReason:s.appointment.reason,plan:r.data.plan_snapshot,notes:r.data.edited_notes}).slice(0,24000)}],{maxTokens:1500});
 const card=normalizeCard(parseJsonObject(out));check((await s.db.from('lekha_captures').update({draft_card:card as Json,status:'review',updated_at:new Date().toISOString()}).eq('id',r.data.id).eq('status','ended')).error);return card;
});
export const approveLekhaDraft=createServerFn({method:'POST'}).inputValidator(z.object({appointmentId:z.string().uuid(),card:careCardSchema,approved:z.literal(true)})).handler(async({data})=>{
 const s=await lekhaAccess(data.appointmentId);const r=await s.db.from('lekha_captures').select('id').eq('appointment_id',data.appointmentId).single();check(r.error);if(!r.data)throw new Error('Draft unavailable.');
 const result=await s.db.rpc('approve_lekha_capture',{p_capture:r.data.id,p_card:data.card as Json,p_decision:cardText(data.card),p_followup:data.card.topics.find(t=>/follow/i.test(t.title))?.finding??''});check(result.error);
 await audit(s.db,s.staff,'Approved a visit document','Approved a Lekha visit document');
 return {noteId:result.data};
});

/** Care team only: removes a Care Plan and every record linked to that baby (cards, check-ins, visits, Lekha, Sutra, Taal). Children are deleted before parents. */
export const deleteCarePlan=createServerFn({method:'POST'}).inputValidator(z.object({id:z.string().uuid()})).handler(async({data})=>{
 const {db:typed,staff}=await clinician('nurse');await babyAccess(typed,data.id,'care-team');const db=typed as unknown as {from:(t:string)=>any};// eslint-disable-line @typescript-eslint/no-explicit-any

 const ids=async(t:string,col:string,val:string|string[],pick='id')=>{const q=db.from(t).select(pick);const r=Array.isArray(val)?await q.in(col,val.length?val:['00000000-0000-0000-0000-000000000000']):await q.eq(col,val);check(r.error);return ((r.data??[]) as unknown as Record<string,string>[]).map(x=>x[pick]!);};
 const del=async(t:string,col:string,val:string|string[])=>{if(Array.isArray(val)&&!val.length)return;const q=db.from(t).delete();const r=Array.isArray(val)?await q.in(col,val):await q.eq(col,val);if(r.error){console.error('deleteCarePlan',t,r.error.message);throw new Error('The Care Plan could not be fully deleted. Please try again.');}};
 const appts=await ids('care_appointments','baby_id',data.id);const caps=await ids('lekha_captures','baby_id',data.id);const convs=await ids('sutra_conversations','baby_id',data.id);
 await del('appointment_transcripts','appointment_id',appts);await del('online_participation','appointment_id',appts);await del('online_appointments','appointment_id',appts);
 await del('lekha_segments','capture_id',caps);await del('lekha_captures','baby_id',data.id);await del('clinical_notes','baby_id',data.id);
 await del('sutra_messages','conversation_id',convs);await del('sutra_conversations','baby_id',data.id);
 await del('caregiver_responses','baby_id',data.id);await del('health_cards','baby_id',data.id);await del('checkin_sessions','baby_id',data.id);
 await del('followup_instructions','baby_id',data.id);await del('care_events','baby_id',data.id);
 await del('care_appointments','baby_id',data.id);await del('demo_sessions','caregiver_profile_id',data.id);await del('care_profiles','id',data.id);
 await audit(typed,staff,'Deleted a Care Plan','Deleted a Care Plan and its linked records');
 return {ok:true};
});

export const sutraSchedule=createServerFn({method:'POST'}).inputValidator(z.object({babyId:z.string().uuid(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),reason:z.string().min(1).max(100),mode:z.enum(['offline','online']),conversationId:z.string().uuid().optional(),label:z.string().max(300)})).handler(async({data})=>{
 const s=await authorized('care-team');const baby=await babyAccess(s.db,data.babyId,'care-team');
 if(new Date(indiaTimestamp(data.date,data.time)).getTime()<Date.now())throw new Error('Choose a future date and time.');
 if(data.endTime&&data.endTime<=data.time)throw new Error('End time must be after start time.');
 const booked=await bookAppointment(s.db,{babyId:data.babyId,date:data.date,time:data.time,...(data.endTime?{endTime:data.endTime}:{}),reason:data.reason,mode:data.mode});await audit(s.db,s.staff,'Scheduled an appointment',`Scheduled ${data.mode==='online'?'a video':'an in-person'} appointment through Sutra`);
 let conversationId=data.conversationId;
 if(conversationId){const {data:c}=await s.db.from('sutra_conversations').select('*').eq('id',conversationId).single();if(!c||c.baby_id!==baby.id||c.audience!=='care-team')conversationId=undefined;}
 if(!conversationId){const created=await s.db.from('sutra_conversations').insert({baby_id:baby.id,workspace,audience:'care-team',title:`Schedule for ${baby.baby_name}`}).select('id').single();check(created.error);conversationId=created.data!.id;}
 const answer=`Done. ${baby.baby_name}'s ${data.mode==='online'?'online':'in-person'} appointment for **${data.reason}** is booked on ${data.date} at ${data.time}${data.endTime?`–${data.endTime}`:''} IST. I have shared it with ${baby.caregiver_name} and pinned it in your conversation.\n\n[[booked:${booked.id}]]`;
 const now=Date.now();check((await s.db.from('sutra_messages').insert([{conversation_id:conversationId,role:'user',content:data.label,created_at:new Date(now).toISOString()},{conversation_id:conversationId,role:'assistant',content:answer,created_at:new Date(now+1).toISOString()}])).error);
 await s.db.from('sutra_conversations').update({updated_at:new Date(now+1).toISOString()}).eq('id',conversationId);
 return {answer,conversationId,appointmentId:booked.id};
});

/** Public synthetic staff directory for the demo login: names and titles only. */
export const listStaffDemos=createServerFn({method:'POST'}).inputValidator(z.object({role:z.enum(staffRoles)})).handler(async({data})=>{await limit(`visitor:${await visitorKey()}`,LIMITS.visitor);const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const [{data:rows,error},acc]=await Promise.all([db.from('clinical_staff').select('id,name,title,role').eq('workspace',workspace).eq('role',data.role).eq('active',true).order('created_at'),db.from('login_accounts').select('staff_id,email').eq('workspace',workspace).eq('demo',true).not('staff_id','is',null)]);check(error);const emails=new Map((acc.data??[]).map(a=>[a.staff_id,a.email]));return (rows??[]).filter(r=>emails.has(r.id)).map(r=>({...r,email:emails.get(r.id)??''}));});
/** Admin only: staff, their workload counts and the staff audit log. No baby or caregiver record is returned. */
export const getAdminData=createServerFn({method:'GET'}).handler(async()=>{const {db,staff:me}=await authorized('admin');
 const [st,au,c,b,a,n]=await Promise.all([db.from('clinical_staff').select('id,name,role,title,phone,active,created_at').eq('workspace',workspace).order('created_at'),db.from('staff_audit_log').select('id,staff_id,staff_name,staff_role,action,detail,created_at').eq('workspace',workspace).order('created_at',{ascending:false}).limit(1000),db.from('health_cards').select('triage_status,triaged_by,escalated_to,reviewed'),db.from('care_profiles').select('id,assigned_doctor_id').eq('workspace',workspace),db.from('care_appointments').select('baby_id,status'),db.from('clinical_notes').select('baby_id')]);[st,au,c,b,a,n].forEach(r=>check(r.error));
 const now=Date.now();const log=(au.data??[]).filter(x=>x.staff_role!=='admin');const summary=summarizeStaff({staff:(st.data??[]).filter(s=>s.role!=='admin'),audit:log,cards:c.data??[],babies:b.data??[],appointments:a.data??[],notes:n.data??[],now});
 // Sign-ins, refusals and paused sign-ins are listed for every role, the admin included.
 return {now:new Date(now).toISOString(),me:me?{id:me.id,name:me.name,title:me.title}:null,...summary,audit:log,security:(au.data??[]).filter(x=>securityActions.includes(x.action))};});
export const createStaff=createServerFn({method:'POST'}).inputValidator(z.object({name:z.string().trim().min(2,'Enter the full name').max(100),role:z.enum(['doctor','nurse']),title:z.string().trim().min(2,'Enter the designation').max(100),phone:z.string().trim().max(30).default('')})).handler(async({data})=>{const {db,staff}=await authorized('admin');
 const name=data.role==='doctor'&&!/^dr\.?\s/i.test(data.name)?`Dr. ${data.name}`:data.name;
 const {data:dupe}=await db.from('clinical_staff').select('id').eq('workspace',workspace).eq('role',data.role).ilike('name',name).limit(1);if(dupe?.length)throw new Error(`A ${data.role} with this name already exists.`);
 const {data:row,error}=await db.from('clinical_staff').insert({workspace,name,role:data.role,title:data.title,phone:data.phone}).select('id').single();if(error||!row)throw new Error('The staff profile could not be created. Please try again.');
 const email=await ensureAccount(db,{staffId:row.id,doctor:data.role==='doctor'},name);
 await audit(db,staff,'Added a staff member',`Added ${name} (${data.role})`);return {id:row.id,name,email};});

// ---- Svara emergency: a Priority danger sign ends the check-in, alerts the nurse and points the family to a hospital ----

/** Checks what the caregiver has said so far against the fixed Priority rules. The model only extracts stated facts. */
export async function screenSvaraLines(transcript:{role:string;content:string}[],plan:unknown):Promise<string[]>{
 if(!transcript.some(l=>l.role==='user'&&l.content.trim()))return [];
 const {sarvamChat,parseJsonObject}=await import('./sarvam.server');const {FACTS_PROMPT,factsWithSpoken}=await import('./triage-rules');const {babyDay}=await import('./day-protocol');const {indiaDate}=await import('./growth-data');
 const p=((plan??{}) as Record<string,unknown>);const day=typeof p['dob']==='string'&&p['dob']?babyDay(p['dob']):2;
 // Words that are an emergency on their own ("not able to breathe", "I need urgent help") are answered at once, without waiting for the model.
 const spoken=urgentReasons(factsWithSpoken(null,transcript),day);if(spoken.length)return spoken;
 const out=await sarvamChat([{role:'system',content:'You read a newborn home check-in transcript that may still be in progress, in any Indian language. Use ONLY what the caregiver (role user) said; a question from the assistant is never a fact, and a plain "yes" counts only for the exact thing asked in the question just before it. Do not diagnose or judge urgency. '+FACTS_PROMPT+' Reply JSON only: {"facts":{"temperatureC":number|null,"feeds24h":number|null,"wetDiapers24h":number|null,"weightKg":number|null,"weightDate":string|null,"signs":{[key]:"yes"|"no"|"unknown"},"vaccination":{"birth":string,"sixWeek":string}}}.'},{role:'user',content:JSON.stringify({today:indiaDate(Date.now()),transcript}).slice(0,12000)}],{maxTokens:900});
 const raw=parseJsonObject(out) as Record<string,unknown>|null;
 return urgentReasons(factsWithSpoken(raw?.['facts']??raw,transcript),day);
}

/** Sends the Health Card to the nurse without the caregiver's approval. Callers must already hold a server-found
 * emergency (a saved flag or a Priority draft). `card` is a draft that is already written; `quick` skips the written
 * summary so the card goes out at once. The card is always Priority and says it was sent automatically. */
export async function sendEmergencyCard(db:Db,s:{id:string;baby_id:string;plan_snapshot:unknown;summary:unknown},transcript:{role:string;content:string}[],reasons:string[],card?:CareCard|null,quick=false){
 const {normalizeCard,cardText}=await import('./care-card');
 const {data:existing}=await db.from('health_cards').select('id').eq('session_id',s.id).maybeSingle();if(existing)return {cardId:existing.id as string,summary:''};
 let drafted=card??null;
 if(!drafted&&!quick){try{drafted=(await draftSvaraSummary(transcript,s.plan_snapshot)).card;}catch(e){console.error('emergency draft failed',e instanceof Error?e.message:'unknown');}}
 const why=reasons.map(r=>r.trim()).filter(Boolean);
 if(!drafted){const topics=answerTopics(transcript);drafted=normalizeCard({topics:topics.length?topics:[{title:'Urgent concern',finding:why.join('; ')||'Urgent danger sign reported',status:'Concern',quote:''}],priority:URGENT,summary:'Svara ended this check-in early because the caregiver reported a danger sign. The answers are shown as they were given.'});}
 const rules=[...new Set([...why,...(drafted.rules??[])])].slice(0,8).map(l=>l.slice(0,90));
 const final:CareCard={...drafted,priority:URGENT,priorityReason:(rules.join('; ')||'Urgent danger sign reported').slice(0,300),rules};
 const text=JSON.stringify(final).slice(0,5000);
 const prev=((s.summary??{}) as Record<string,Json>);const flag=(prev['emergency']??emergencyFlag(rules)) as Json;
 const scoring={source:'triage_rules',priority:URGENT,reason:final.priorityReason,rules,emergency:true,note:'Sent automatically without caregiver review because a Priority danger sign was reported. The family was told to go to a hospital; the nurse confirms.'};
 check((await db.from('checkin_sessions').update({transcript:transcript as NonNullable<Json>,summary:{...prev,summary:text,card:final,scoring,emergency:flag} as Json}).eq('id',s.id)).error);
 const {data:cardId,error}=await db.rpc('confirm_svara_card',{p_session:s.id,p_baby:s.baby_id,p_summary:text});check(error);
 if(cardId){
  const category=final.topics.filter(t=>t.status!=='Not discussed').map(t=>t.title).join(', ').slice(0,100)||'Check-in';
  check((await db.from('health_cards').update({priority:URGENT,category,observation:'Clinician attention requested',scoring_result:scoring as Json}).eq('id',cardId as unknown as string)).error);
  await db.from('care_events').update({summary:cardText(final).slice(0,2000)}).eq('baby_id',s.baby_id).eq('summary',text);
  // The stored approval marker must stay truthful: nobody approved this card.
  await db.from('checkin_sessions').update({summary:{...prev,summary:text,card:final,scoring,emergency:flag,caregiverConfirmed:false,autoSent:'emergency'} as Json}).eq('id',s.id);
 }
 return {cardId:(cardId??null) as string|null,summary:text};
}

const lineSchema=z.array(z.object({role:z.enum(['user','bot']),content:z.string().min(1).max(6000)})).max(200);
/** Runs after each answer during a website conversation. Saves what was said and reports the Priority rules that match. */
export const screenSvaraEmergency=createServerFn({method:'POST'}).inputValidator(z.object({sessionId:z.string().uuid(),lines:lineSchema})).handler(async({data})=>{
 const auth=await authorized('caregiver');await limit(`screen:${auth.tokenHash.slice(0,32)}`,LIMITS.screening,'safety checks');
 const {data:s,error}=await auth.db.from('checkin_sessions').select('*').eq('id',data.sessionId).eq('baby_id',auth.caregiverProfileId??'').single();check(error);if(!s)throw new Error('Check-in unavailable.');
 // The voice agent's own answer tool may already have found the emergency and sent the card.
 const saved=storedEmergency(s.summary);if(saved.length)return {reasons:saved};
 if(s.status==='submitted')throw new Error('Check-in unavailable.');
 check((await auth.db.from('checkin_sessions').update({transcript:data.lines as NonNullable<Json>}).eq('id',s.id)).error);
 let reasons:string[]=[];
 // A failed check never interrupts the conversation; the finished Health Card is checked against the same rules again.
 try{reasons=await screenSvaraLines(data.lines,s.plan_snapshot);}catch(e){console.error('emergency screening failed',e instanceof Error?e.message:'unknown');}
 if(reasons.length)check((await auth.db.from('checkin_sessions').update({summary:{...((s.summary??{}) as Record<string,Json>),emergency:emergencyFlag(reasons)} as Json}).eq('id',s.id)).error);
 return {reasons};
});
/** Sends the card to the nurse after an emergency. Refused unless the server itself found the emergency on this check-in. */
export const sendSvaraEmergency=createServerFn({method:'POST'}).inputValidator(z.object({sessionId:z.string().uuid()})).handler(async({data})=>{
 const auth=await authorized('caregiver');const {data:s,error}=await auth.db.from('checkin_sessions').select('*').eq('id',data.sessionId).eq('baby_id',auth.caregiverProfileId??'').single();check(error);if(!s)throw new Error('Check-in unavailable.');
 const reasons=storedEmergency(s.summary);if(!reasons.length)throw new Error('No urgent sign was found in this check-in.');
 const {transcriptSchema}=await import('./svara-session-domain');const transcript=transcriptSchema.parse(s.transcript);
 const sent=await sendEmergencyCard(auth.db,s,transcript,reasons);return {ok:true,cardId:sent.cardId,reasons};
});
/** Nearest hospitals to the caregiver, from OpenStreetMap. The location is used for this one search and never stored. */
export const findNearestHospital=createServerFn({method:'POST'}).inputValidator(z.object({lat:z.number().min(-90).max(90),lng:z.number().min(-180).max(180)})).handler(async({data}):Promise<{hospitals:Hospital[]}>=>{
 const auth=await authorized('caregiver');await limit(`places:${auth.tokenHash.slice(0,32)}`,LIMITS.places,'hospital searches');
 if(!validPoint(data))return {hospitals:[]};
 const started=Date.now(),agent={'User-Agent':'NayuvaHealth/1.0 (newborn care emergency lookup)'};
 // Public OpenStreetMap search servers come and go, so several are tried, each for a few seconds only.
 const servers=['https://overpass.openstreetmap.fr/api/interpreter','https://overpass.private.coffee/api/interpreter','https://overpass-api.de/api/interpreter','https://overpass.osm.jp/api/interpreter'];
 for(const metres of [8000,30000])for(const url of servers){
  if(Date.now()-started>9000)break;
  try{const res=await fetch(url,{method:'POST',headers:{...agent,'Content-Type':'application/x-www-form-urlencoded'},body:'data='+encodeURIComponent(hospitalQuery(data,metres)),signal:AbortSignal.timeout(4000)});
   if(!res.ok)continue;const hospitals=nearestHospitals(await res.json(),data);if(hospitals.length)return {hospitals};break;
  }catch{/* try the next server */}
 }
 // Second source: the same map data through a place search. It has no phone numbers, but it still gives a name and a route.
 try{const res=await fetch(`https://photon.komoot.io/api/?q=hospital&lat=${data.lat.toFixed(4)}&lon=${data.lng.toFixed(4)}&limit=30&osm_tag=amenity:hospital&location_bias_scale=0.1&zoom=14`,{headers:agent,signal:AbortSignal.timeout(4000)});
  if(res.ok){const hospitals=placeSearchHospitals(await res.json(),data);if(hospitals.length)return {hospitals};}
 }catch{/* the family's own hospital is shown instead */}
 return {hospitals:[]};
});
