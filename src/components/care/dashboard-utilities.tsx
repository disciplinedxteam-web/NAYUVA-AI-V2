import { EmergencyToggle } from './emergency-toggle';
import { NotificationBell } from './notifications';
import type { Reminder } from '@/lib/reminders';
export function DashboardUtilities({role,profileId,settings,events,reminders,onOpen}:{role:string;profileId?:string|undefined;settings:Record<string,string>;events:{id:string;kind:string;summary:string;created_at:string}[];reminders:Reminder[];onOpen:(s:string)=>void}) {
  return <div className="dashboard-utilities">{role==='caregiver'&&<EmergencyToggle settings={settings}/>}<NotificationBell role={role} profileId={profileId} events={events} reminders={reminders} onOpen={onOpen}/></div>;
}
