// Server-only: creates the login that belongs to a new staff member or family. Passwords are hashed before they are stored.
import { hashPassword } from './passwords';
import { DEMO_PASSWORD, EMAIL_DOMAIN, emailName } from './security';
import { workspace, type Db } from './care-session.server';
type Owner={staffId:string;doctor:boolean}|{caregiverProfileId:string};
/** Gives a profile its login and returns the email, or null if it could not be made. A profile that already has one keeps it. */
export async function ensureAccount(db:Db,owner:Owner,name:string){const staff='staffId' in owner;
 const found=staff?await db.from('login_accounts').select('email').eq('staff_id',owner.staffId).maybeSingle():await db.from('login_accounts').select('email').eq('caregiver_profile_id',owner.caregiverProfileId).maybeSingle();if(found.data)return found.data.email;
 const base=emailName(name,staff&&owner.doctor);const password_hash=await hashPassword(DEMO_PASSWORD);
 for(let n=1;n<=30;n++){const email=`${base}${n>1?n:''}@${EMAIL_DOMAIN}`;const {error}=await db.from('login_accounts').insert({workspace,email,password_hash,...(staff?{staff_id:owner.staffId}:{caregiver_profile_id:owner.caregiverProfileId})});if(!error)return email;
  // 23505 = that email is taken: try the next number. Anything else is a real failure.
  if(error.code!=='23505'){console.error('login account was not created');return null;}}
 return null;}
