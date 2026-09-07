import { requireChatGPTUser } from '../chatgpt-auth';
import KioskWorkspace from './workspace';
export const dynamic='force-dynamic';
export default async function KioskPage(){await requireChatGPTUser('/kiosk');return <KioskWorkspace/>;}
