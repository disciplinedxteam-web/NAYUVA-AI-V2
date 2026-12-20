import { createFileRoute } from '@tanstack/react-router';
import { EmergencyCard } from '@/components/care/emergency-card';
export const Route = createFileRoute('/urgent-preview')({ component: () => <div className="page-shell" style={{ padding: 24 }}><EmergencyCard babyName="Ananya Iyer" reasons={['Convulsions or fits', 'Blue lips or tongue']} sent="sent" settings={{ facilityName: 'VJ Hospital', address: 'Hyderabad', mapsLink: 'https://maps.google.com', emergencyContact: '040 1234 5678', ambulanceNumber: '108' }} speak language="English" onRetry={() => {}} onDone={() => {}} /></div> });
