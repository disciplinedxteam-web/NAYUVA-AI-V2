import { createFileRoute,redirect } from '@tanstack/react-router';
// The single Care Team login became separate nurse and doctor logins; old links land on the staff role chooser.
export const Route=createFileRoute('/care-team/$section')({beforeLoad:()=>{throw redirect({to:'/staff',statusCode:301});}});
