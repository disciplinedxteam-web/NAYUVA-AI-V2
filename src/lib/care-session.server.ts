// Server-only session helpers for every care server function: who is signed in, what they may do, request limits and the staff audit trail.
import { getCookie, getRequestHeader, getRequestIP, setResponseHeader, setResponseStatus } from '@tanstack/react-start/server';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { sessionRoleFor, type StaffRole } from './staff-domain';
import { LIMITS, kindLabel, securityMessage, type AccountKind, type LimitRule, type SecurityNotice } from './security';
export const workspace='hackathon-demo';
export const SESSION_COOKIE='nayuva_demo';
export const SESSION_SECONDS=7*86400;
export async function hash(value:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}
export type SessionStaff={id:string;name:string;role:StaffRole;title:string};
export type Db=typeof supabaseAdmin;

/** Refuses the request with a real HTTP status (401 not signed in, 403 wrong role, 429 too many requests) and a plain reason. */
export function deny(notice:SecurityNotice):never{setResponseStatus(notice.status);if(notice.retryAfter)setResponseHeader('Retry-After',String(notice.retryAfter));throw new Error(securityMessage(notice));}
/** A stable, non-reversible key for the caller's network address; the address itself is never stored. */
export async function visitorKey(){const ip=getRequestHeader('cf-connecting-ip')??getRequestIP({xForwardedFor:true})??'unknown';return (await hash(`nayuva:${ip}`)).slice(0,32);}
/** Counts one request against a key and returns how many seconds the caller must wait (0 = allowed). A cost of 0 only asks whether the key is paused. */
export async function waitSeconds(key:string,rule:LimitRule,cost=1){const {data,error}=await supabaseAdmin.rpc('hit_rate_limit',{p_key:key,p_limit:rule.limit,p_window:rule.window,p_block:rule.block,p_cost:cost});
 // If the counter itself is unavailable the app keeps working; the limit is a guard, not a dependency.
 if(error){console.error('rate limit unavailable');return 0;}return data??0;}
export function tooMany(wait:number,what='requests'):never{return deny({status:429,reason:`Too many ${what}. Please wait ${wait} seconds and try again.`,retryAfter:wait});}
export async function limit(key:string,rule:LimitRule,what?:string){const wait=await waitSeconds(key,rule);if(wait>0)tooMany(wait,what);}

// The stored session only says "caregiver" or "staff"; the capability (care-team or admin) is derived here from the active staff profile, never from the browser.
async function lookup(tokenHash:string){const db=supabaseAdmin;const {data}=await db.from('demo_sessions').select('*').eq('token_hash',tokenHash).gt('expires_at',new Date().toISOString()).maybeSingle();if(!data)return null;
 let staff:SessionStaff|null=null;let role:string=data.role;let kind:AccountKind='parent';
 if(data.role!=='caregiver'){const s=data.staff_id?await db.from('clinical_staff').select('id,name,role,title,active').eq('id',data.staff_id).eq('workspace',workspace).maybeSingle():null;const row=s?.data;
  // A staff session is valid only while its staff profile is active.
  if(!row||!row.active)return null;staff={id:row.id,name:row.name,role:row.role as StaffRole,title:row.title};role=sessionRoleFor(staff.role);kind=staff.role;}
 else if(!data.caregiver_profile_id)return null;
 return {db,role,kind,caregiverProfileId:data.caregiver_profile_id,staff,tokenHash};}
export type Session=NonNullable<Awaited<ReturnType<typeof lookup>>>;
/** The signed-in session, or null. Never refuses, so pages can ask "is anyone signed in?". */
export async function currentSession(){const token=getCookie(SESSION_COOKIE);return token?lookup(await hash(token)):null;}
/** The signed-in session, or a 401. Every signed-in request also counts against that session's request limit. */
export async function signedIn(){const token=getCookie(SESSION_COOKIE);if(!token)deny({status:401,reason:'Please sign in to continue.'});const tokenHash=await hash(token);
 const [s,wait]=await Promise.all([lookup(tokenHash),waitSeconds(`session:${tokenHash.slice(0,32)}`,LIMITS.general)]);
 if(wait>0)tooMany(wait);if(!s)deny({status:401,reason:'Your sign-in has ended. Please sign in again.'});return s;}
/** A role refusal is itself a critical action: it is written to the staff audit log before the 403 is sent. */
export async function forbid(s:Session,reason:string,detail:string):Promise<never>{await audit(s.db,s.staff,'Access denied',detail);return deny({status:403,reason,kind:s.kind});}
export async function authorized(role?:string){const s=await signedIn();
 // Admins never pass a check that is not explicitly for admins, so they cannot reach patient records.
 if(s.role==='admin'&&role!=='admin')await forbid(s,'Hospital admins cannot open baby or caregiver records.','Blocked from baby and caregiver records');
 if(role&&s.role!==role)await forbid(s,role==='admin'?'Only the hospital admin can open this.':role==='caregiver'?'Only the baby\u2019s own family can do this.':'Only doctors and nurses can open this.',`Blocked from ${role==='admin'?'the admin area':role==='caregiver'?'a family-only action':'a care-team action'}`);
 return s;}
/** Nurse-only or doctor-only actions inside the shared care-team capability. */
export async function clinician(kind:'nurse'|'doctor'){const s=await authorized('care-team');const staff=s.staff;if(!staff||staff.role!==kind)return forbid(s,kind==='nurse'?'Only nurses can do this.':'Only the assigned doctor can do this.',`Blocked from a ${kind}-only action`);return {...s,staff};}
// Staff actions are logged without baby or caregiver details, so the admin's audit view never exposes patient data.
export async function audit(db:Db,staff:SessionStaff|null,action:string,detail:string){if(!staff)return;const {error}=await db.from('staff_audit_log').insert({workspace,staff_id:staff.id,staff_name:staff.name,staff_role:staff.role,action,detail});if(error)console.error('audit entry was not saved');}
/** Security events with no staff member behind them, such as a paused sign-in. Nothing identifying is recorded. */
export async function auditVisitor(db:Db,action:string,detail:string){const {error}=await db.from('staff_audit_log').insert({workspace,staff_id:null,staff_name:'Unknown visitor',staff_role:'visitor',action,detail});if(error)console.error('audit entry was not saved');}
export const describeKind=(kind:AccountKind)=>kindLabel[kind].toLowerCase();
