import { EmergencyToggle } from './emergency-toggle';
import { MissedToggle } from './missed-toggle';
import { NotificationBell } from './notifications';
import { LanguageMenu } from '@/components/language-provider';
import type { MissedProfile, Reminder } from '@/lib/reminders';
export function DashboardUtilities({role,profileId,settings,events,reminders,missed,onOpen}:{role:string;profileId?:string|undefined;settings:Record<string,string>;events:{id:string;kind:string;summary:string;created_at:string}[];reminders:Reminder[];missed?:MissedProfile[]|undefined;onOpen:(s:string)=>void}) {
  return <div className="dashboard-utilities">{role==='caregiver'&&<EmergencyToggle settings={settings}/>}{missed&&<MissedToggle profiles={missed} onTaal={()=>onOpen('taal')}/>}<LanguageMenu/><NotificationBell role={role} profileId={profileId} events={events} reminders={reminders} onOpen={onOpen}/></div>;
}
