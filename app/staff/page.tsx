import { requireChatGPTUser } from '../chatgpt-auth';
import EmployeeHome from '../employee-home';
export const dynamic='force-dynamic';
export default async function Staff(){await requireChatGPTUser('/staff');return <EmployeeHome/>;}
