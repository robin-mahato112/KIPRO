import { newRecord, type MenuData } from './kitchen-model';
export const MENU_SOURCES = [
 {name:'Bistro',url:'https://www.queenswharfhotel.com.au/wp-content/uploads/2026/06/NEW-QWH-Bistro-Menu-June-26.pdf'},
 {name:'Weekday lunch',url:'https://www.queenswharfhotel.com.au/wp-content/uploads/2026/07/2026-Weekday-Specials-Menu-CURRENT.pdf'},
 {name:'Afternoon',url:'https://www.queenswharfhotel.com.au/wp-content/uploads/2026/07/2026-QWH-Arvo-Menu.pdf'},
 {name:'Sunday night',url:'https://www.queenswharfhotel.com.au/wp-content/uploads/2026/07/2026-Wharf-Life-Food-Menu.pdf'}
];
const dishes:[string,string,string,number,string][]=[
 ['Bistro','Seafood','Seafood basket',38,''],['Bistro','Classics','Chicken schnitzel',26,''],
 ['Bistro','Meats','Sirloin steak',40,'300 g'],['Bistro','Pizzas','Margherita',20,'12 inch'],
 ['Bistro','Pizzas','Pepperoni',20,'12 inch'],['Bistro','Sides','Chips',9,''],
 ['Weekday lunch','Lunch specials','Beer battered cod',18,''],['Weekday lunch','Lunch specials','Chicken wrap',18,''],
 ['Weekday lunch','Lunch specials','Rump steak',23,'250 g'],
 ['Afternoon','Classics','Chicken schnitzel',26,''],['Afternoon','Sides','Chips',9,''],
 ['Sunday night','Pub classics','Chicken schnitzel',19,''],['Sunday night','Pizzas','Margherita',15,'8 inch'],
 ['Sunday night','Pub classics','Beer battered cod',18,''],
];
export const seedMenus=dishes.map(([collection,category,name,price,portion],i)=>({
 id:'qwh-menu-'+(i+1),kind:'menu',data:{...newRecord('menu'),name,collection,category,price,portion,
 source:MENU_SOURCES.find(s=>s.name===collection)!.url,available:false} as MenuData
}));
