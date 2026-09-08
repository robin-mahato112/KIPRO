import type { RosterContext } from './roster-store';
export type StaffProfileRow={person_id:string;photo_key:string|null;pin_salt:string|null;pin_hash:string|null;pin_failures:number;pin_locked_until:string|null;updated_at:string};
const bytes=(length:number)=>crypto.getRandomValues(new Uint8Array(length));
export function generatePin(){let value=65535;while(value>=60000)value=crypto.getRandomValues(new Uint16Array(1))[0];return String(value%10000).padStart(4,'0');}
const encode=(value:ArrayBuffer|Uint8Array)=>btoa(String.fromCharCode(...new Uint8Array(value instanceof ArrayBuffer?value:value.buffer)));
const decode=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
// Workers caps a single PBKDF2 operation at 100,000 iterations. Version hashes
// so a format change never silently invalidates an existing PIN.
export async function hashPin(pin:string,salt=bytes(16),iterations=100000){
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
 const hash=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations},material,256);
 return {salt:encode(salt),hash:`v2:${encode(hash)}`};
}
export async function verifyPin(pin:string,salt:string,expected:string){
 if(!expected.startsWith('v2:'))throw new Error('This PIN needs resetting. Open Staff setup and save a new four-digit PIN.');
 const actual=await hashPin(pin,decode(salt));if(actual.hash.length!==expected.length)return false;
 let mismatch=0;for(let i=0;i<expected.length;i++)mismatch|=actual.hash.charCodeAt(i)^expected.charCodeAt(i);return mismatch===0;
}
export async function profileRows(c:RosterContext){const rows=await c.db.prepare('SELECT * FROM kp_staff_profiles').all<StaffProfileRow>();return new Map(rows.results.map(row=>[row.person_id,row]));}
export const profilePhotoUrl=(personId:string,photoKey:string|null|undefined)=>photoKey?`/api/profile-photo?person=${encodeURIComponent(personId)}`:null;
