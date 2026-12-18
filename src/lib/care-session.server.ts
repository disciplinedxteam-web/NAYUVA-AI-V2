// Server-only session helpers for every care server function: who is signed in, and the staff audit trail.
import { getCookie } from '@tanstack/react-start/server';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { sessionRoleFor, type StaffRole } from './staff-domain';
export const workspace='hackathon-demo';
export async function hash(value:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}
export type SessionStaff={id:string;name:string;role:StaffRole;title:string};
// A staff session is valid only while its staff profile is active; admins never pass a check that is not explicitly for admins.
// The stored session only says "caregiver" or "staff"; the capability (care-team or admin) is derived here from the active staff profile, never from the browser.
export async function authorized(role?:string){const token=getCookie('nayuva_demo');if(!token)throw new Error('Open your demo dashboard again.');const db=supabaseAdmin;const {data,error}=await db.from('demo_sessions').select('*').eq('token_hash',await hash(token)).gt('expires_at',new Date().toISOString()).single();if(error||!data)throw new Error('This action is not available for this demo account.');
 let staff:SessionStaff|null=null;let effective=data.role;
 if(data.role!=='caregiver'){const s=data.staff_id?await db.from('clinical_staff').select('id,name,role,title,active').eq('id',data.staff_id).eq('workspace',workspace).maybeSingle():null;const row=s?.data;if(!row||!row.active)throw new Error('Choose your staff profile to continue.');staff={id:row.id,name:row.name,role:row.role as StaffRole,title:row.title};effective=sessionRoleFor(staff.role);}
 // Admins never pass a check that is not explicitly for admins, so they cannot reach patient records.
 if(role&&effective!==role||effective==='admin'&&role!=='admin')throw new Error('This action is not available for this demo account.');
 return {db,role:effective,caregiverProfileId:data.caregiver_profile_id,staff};}
export type Db=Awaited<ReturnType<typeof authorized>>['db'];
/** Nurse-only or doctor-only actions inside the shared care-team capability. */
export async function clinician(kind:'nurse'|'doctor'){const s=await authorized('care-team');const staff=s.staff;if(!staff||staff.role!==kind)throw new Error(kind==='nurse'?'Only nurses can do this.':'Only the assigned doctor can do this.');return {...s,staff};}
// Staff actions are logged without baby or caregiver details, so the admin's audit view never exposes patient data.
export async function audit(db:Db,staff:SessionStaff|null,action:string,detail:string){if(!staff)return;const {error}=await db.from('staff_audit_log').insert({workspace,staff_id:staff.id,staff_name:staff.name,staff_role:staff.role,action,detail});if(error)console.error('audit',error.message);}
