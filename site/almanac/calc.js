// Evan's Almanac calculators. Each: inputs (with defaults) and run(values) -> [[label, value, unit]].
const PI = Math.PI, G = 9.81, A = d => PI/4*(d/1000)**2;            // d in mm -> m2
const n = (k, label, def, unit='') => ({k, label, def, unit});
const CALCS = [
 // patch
 {id:'hydro', s:'patch', title:'Hydrostatic pressure', i:[n('rho','Fluid density',1100,'kg/m³'), n('tvd','True vertical depth',1500,'m')],
  run:v=>[['Pressure', G*v.rho*v.tvd/1000,'kPa'], ['Pressure', G*v.rho*v.tvd/1000*0.145038,'psi'], ['Gradient', G*v.rho/1000,'kPa/m']]},
 {id:'kill', s:'patch', title:'Kill sheet (wait and weight)', i:[n('rho','Current density',1100,'kg/m³'), n('sidpp','SIDPP',2000,'kPa'), n('tvd','TVD',1500,'m'), n('scr','Slow pump pressure',4000,'kPa')],
  run:v=>{const k=v.rho+v.sidpp/(G/1000*v.tvd); return [['Kill density',k,'kg/m³'], ['Initial circulating',v.scr+v.sidpp,'kPa'], ['Final circulating',v.scr*k/v.rho,'kPa']]}},
 {id:'maasp', s:'patch', title:'MAASP from leak-off', i:[n('lot','Leak-off equivalent density',1900,'kg/m³'), n('rho','Current density',1100,'kg/m³'), n('shoe','Shoe TVD',600,'m')],
  run:v=>[['MAASP', G*(v.lot-v.rho)*v.shoe/1000,'kPa']]},
 {id:'cap', s:'patch', title:'Pipe and annulus volume', i:[n('hole','Casing or hole ID',157,'mm'), n('od','Pipe OD',73,'mm'), n('id','Pipe ID',62,'mm'), n('len','Length',1500,'m')],
  run:v=>[['Inside pipe',A(v.id)*v.len,'m³'], ['Annulus',(A(v.hole)-A(v.od))*v.len,'m³'], ['Steel displacement',(A(v.od)-A(v.id))*v.len,'m³'], ['Inside pipe',A(v.id)*1000,'L/m'], ['Annulus',(A(v.hole)-A(v.od))*1000,'L/m']]},
 {id:'triplex', s:'patch', title:'Triplex pump: rate, strokes, time', i:[n('liner','Liner / plunger',101.6,'mm'), n('stroke','Stroke length',203.2,'mm'), n('eff','Efficiency',95,'%'), n('spm','Strokes per minute',60), n('vol','Volume to pump',10,'m³')],
  run:v=>{const q=3*A(v.liner)*v.stroke/1000*v.eff/100; return [['Output',q*1000,'L/stroke'], ['Rate',q*v.spm,'m³/min'], ['Strokes needed',v.vol/q,''], ['Time',v.vol/(q*v.spm),'min']]}},
 {id:'rodpump', s:'patch', title:'Rod pump production', i:[n('d','Plunger diameter',44.45,'mm'), n('s','Downhole stroke',2.5,'m'), n('spm','SPM',8), n('eff','Pump efficiency',80,'%')],
  run:v=>{const q=A(v.d)*v.s*v.spm*1440; return [['Displacement',q,'m³/d'], ['Expected',q*v.eff/100,'m³/d'], ['Expected',q*v.eff/100*6.2898,'bbl/d'], ['Wheel constant',A(v.d)*v.s*1440,'m³/d per SPM']]}},
 {id:'pcp', s:'patch', title:'PC pump rate', i:[n('disp','Displacement',15,'m³/d per 100 rpm'), n('rpm','RPM',200), n('eff','Efficiency',75,'%')],
  run:v=>[['Rate',v.disp*v.rpm/100*v.eff/100,'m³/d']]},
 {id:'plload', s:'patch', title:'Fluid load on plunger', i:[n('d','Plunger diameter',44.45,'mm'), n('lift','Net lift',1200,'m'), n('rho','Fluid density',950,'kg/m³')],
  run:v=>[['Fluid load',G*v.rho*v.lift*A(v.d)/10,'daN']]},
 {id:'stretch', s:'patch', title:'Pipe stretch and free point', i:[n('od','Pipe OD',73,'mm'), n('id','Pipe ID',62,'mm'), n('pull','Extra pull',10000,'daN'), n('e','Measured stretch',600,'mm'), n('len','Length (for expected stretch)',1500,'m')],
  run:v=>{const ar=A(v.od)-A(v.id), E=207e9, F=v.pull*10; return [['Estimated free length',E*ar*(v.e/1000)/F,'m'], ['Expected stretch over length',F*v.len/(E*ar)*1000,'mm']]}},
 {id:'string', s:'patch', title:'Buoyed string weight', i:[n('w','Mass per metre',9.67,'kg/m'), n('len','Length',1500,'m'), n('rho','Fluid density',1000,'kg/m³')],
  run:v=>{const bf=1-v.rho/7850; return [['Buoyancy factor',bf,''], ['Weight in air',v.w*v.len*G/10,'daN'], ['Weight in fluid',v.w*v.len*G/10*bf,'daN']]}},
 {id:'annvel', s:'patch', title:'Annular velocity and bottoms up', i:[n('q','Pump rate',0.8,'m³/min'), n('hole','Casing or hole ID',157,'mm'), n('od','Pipe OD',73,'mm'), n('len','Depth',1500,'m')],
  run:v=>{const a=A(v.hole)-A(v.od); return [['Annular velocity',v.q/a,'m/min'], ['Bottoms up',a*v.len/v.q,'min']]}},
 {id:'api', s:'patch', title:'API gravity to density', i:[n('api','API gravity',35,'°API')], run:v=>[['Specific gravity',141.5/(v.api+131.5),''], ['Density',141.5/(v.api+131.5)*999,'kg/m³']]},
 {id:'prod', s:'patch', title:'Water cut, GOR, boe', i:[n('oil','Oil',20,'m³/d'), n('water','Water',30,'m³/d'), n('gas','Gas',5,'e³m³/d')],
  run:v=>[['Water cut',100*v.water/(v.oil+v.water),'%'], ['GOR',v.gas*1000/v.oil,'m³/m³'], ['Total',v.oil*6.2898+v.gas*5.9,'boe/d']]},
 {id:'decline', s:'patch', title:'Exponential decline', i:[n('qi','Starting rate',30,'m³/d'), n('d','Annual effective decline',35,'%'), n('t','Years',3)],
  run:v=>{const D=-Math.log(1-v.d/100), q=v.qi*Math.exp(-D*v.t); return [['Rate then',q,'m³/d'], ['Produced',(v.qi-q)/D*365,'m³']]}},
 // shop
 {id:'frac', s:'shop', title:'Inches (fraction) to mm', i:[n('w','Whole inches',0), n('num','Top',3), n('den','Bottom',8)], run:v=>{const x=v.w+v.num/v.den; return [['Decimal',x,'in'], ['Metric',x*25.4,'mm']]}},
 {id:'studs', s:'shop', title:'Studs and drywall', i:[n('l','Wall length',12,'ft'), n('h','Wall height',8,'ft'), n('oc','Spacing',16,'in')], run:v=>[['Studs (plus corners and openings)',Math.ceil(v.l*12/v.oc)+1,''], ['4x8 sheets, one side',Math.ceil(v.l*v.h/32),'']]},
 {id:'concrete', s:'shop', title:'Concrete', i:[n('l','Length',3,'m'), n('w','Width',3,'m'), n('t','Thickness',100,'mm')], run:v=>{const m=v.l*v.w*v.t/1000; return [['Volume',m,'m³'], ['With 10% extra',m*1.1,'m³'], ['30 kg bags (about 0.014 m³)',Math.ceil(m*1.1/0.014),'']]}},
 {id:'slope', s:'shop', title:'Rise, run, and angle', i:[n('rise','Rise',1,'m'), n('run','Run',4,'m')], run:v=>[['Angle',Math.atan2(v.rise,v.run)*180/PI,'°'], ['Slope',100*v.rise/v.run,'%'], ['Diagonal',Math.hypot(v.rise,v.run),'m']]},
 {id:'bf', s:'shop', title:'Board feet', i:[n('t','Thickness',2,'in'), n('w','Width',6,'in'), n('l','Length',8,'ft'), n('q','Pieces',4)], run:v=>[['Board feet',v.t*v.w*v.l/12*v.q,'bf']]},
 // grill
 {id:'start', s:'grill', title:'When to light the smoker', i:[n('lb','Weight',8,'lb'), n('hpl','Hours per lb',2), n('rest','Rest',1,'h'), n('eat','Eat at (24 h clock)',18)],
  run:v=>{const h=v.lb*v.hpl+v.rest+0.5; let t=v.eat-h, d=0; while(t<0){t+=24;d++} return [['Total with 30 min preheat',h,'h'], ['Start at',Math.floor(t)+Math.round(t%1*60)/100,'(24 h)'], ['Days before',d,'']]}},
 {id:'brine', s:'grill', title:'Brine', i:[n('l','Water',4,'L'), n('pct','Salt',5,'%')], run:v=>[['Salt',v.l*10*v.pct,'g']]},
 // fish
 {id:'fishw', s:'fish', title:'Fish weight estimate', i:[n('l','Length',28,'in'), n('g','Girth',14,'in'), n('k','Shape factor (800, slender 900)',800)], run:v=>[['Weight',v.l*v.g*v.g/v.k,'lb'], ['Weight',v.l*v.g*v.g/v.k*0.4536,'kg']]},
 // dive
 {id:'ata', s:'dive', title:'Pressure at depth', i:[n('d','Depth',18,'m')], run:v=>[['Absolute pressure',v.d/10+1,'ata'], ['Gas use vs surface',v.d/10+1,'x']]},
 {id:'sac', s:'dive', title:'Your air consumption', i:[n('bar','Pressure used',130,'bar'), n('tank','Tank size',11.1,'L'), n('min','Minutes',45), n('d','Average depth',14,'m')], run:v=>[['Surface consumption',v.bar*v.tank/v.min/(v.d/10+1),'L/min']]},
 {id:'gas', s:'dive', title:'Gas time estimate', i:[n('start','Start',200,'bar'), n('res','Reserve',50,'bar'), n('tank','Tank size',11.1,'L'), n('rmv','Your L/min',18), n('d','Depth',18,'m')], run:v=>[['Time to reserve (not a no-deco limit)',(v.start-v.res)*v.tank/(v.rmv*(v.d/10+1)),'min']]},
 {id:'mod', s:'dive', title:'Nitrox max depth', i:[n('o2','Oxygen',32,'%'), n('po2','Max ppO2',1.4,'bar')], run:v=>[['MOD',10*(v.po2/(v.o2/100)-1),'m']]},
 // drone
 {id:'shutter', s:'drone', title:'Shutter for frame rate', i:[n('fps','Frame rate',30,'fps')], run:v=>[['Shutter 1 /',2*v.fps,'s']]},
 {id:'storage', s:'drone', title:'Footage size', i:[n('mbps','Bitrate',100,'Mb/s'), n('card','Card',128,'GB'), n('min','Minutes shot',20)], run:v=>[['Per minute',v.mbps*7.5,'MB'], ['This shoot',v.mbps*7.5*v.min/1000,'GB'], ['Card holds',v.card*1000/(v.mbps*7.5),'min']]},
 {id:'flight', s:'drone', title:'Usable flight time', i:[n('r','Rated time',34,'min'), n('res','Land with',25,'%'), n('cold','Cold / wind penalty',20,'%')], run:v=>[['Plan on',v.r*(1-v.res/100)*(1-v.cold/100),'min']]},
 // golf
 {id:'hcp', s:'golf', title:'Course handicap', i:[n('hi','Handicap index',18), n('slope','Slope',125), n('cr','Course rating',71.2), n('par','Par',72)], run:v=>[['Course handicap',Math.round(v.hi*v.slope/113+(v.cr-v.par)),'strokes']]},
 // road
 {id:'payload', s:'road', title:'Payload check', i:[n('pay','Door sticker payload',2500,'lb'), n('ppl','People and pets',400,'lb'), n('gear','Gear and fuel extras',250,'lb'), n('load','Camper wet, or tongue / pin weight',900,'lb')], run:v=>[['Left over',v.pay-v.ppl-v.gear-v.load,'lb (negative = overweight)']]},
 {id:'tongue', s:'road', title:'Tongue weight target', i:[n('t','Loaded trailer',6000,'lb')], run:v=>[['Low',v.t*0.10,'lb'], ['High',v.t*0.15,'lb']]},
 {id:'battery', s:'road', title:'Camper battery runtime', i:[n('ah','Battery',100,'Ah'), n('use','Usable',50,'%'), n('w','Load',60,'W')], run:v=>[['Runtime',v.ah*12*v.use/100/v.w,'h']]},
 {id:'propane', s:'road', title:'Propane runtime', i:[n('lb','Propane left',20,'lb'), n('btu','Appliance',20000,'BTU/h'), n('duty','Running share of time',35,'%')], run:v=>[['Runtime',v.lb*21500/(v.btu*v.duty/100),'h']]},
];
// universal converter: value in base unit = value * factor
const UNITS = {
 Length:{m:1, ft:0.3048, in:0.0254, mm:0.001, km:1000, mi:1609.344, yd:0.9144, smoot:1.702, attoparsec:0.030857},
 Volume:{'m³':1, bbl:0.158987, L:0.001, 'US gal':0.003785411, 'imp gal':0.00454609, 'ft³':0.0283168},
 Pressure:{kPa:1, psi:6.894757, MPa:1000, bar:100, atm:101.325},
 Mass:{kg:1, lb:0.453592, tonne:1000, 'short ton':907.185, oz:0.0283495},
 Force:{daN:1, lbf:0.444822, kN:100, kgf:0.980665},
 Torque:{'N·m':1, 'ft·lb':1.355818, 'in·lb':0.112985},
 Density:{'kg/m³':1, ppg:119.826, 'lb/ft³':16.0185},
 'Pipe mass':{'kg/m':1, 'lb/ft':1.488164},
 Speed:{'km/h':1, mph:1.609344, 'm/s':3.6, knot:1.852},
 Temperature:{'°C':null, '°F':null},
};
function convert(cat, val, from, to){
  if(cat==='Temperature') return from===to ? val : from==='°C' ? val*9/5+32 : (val-32)*5/9;
  return val*UNITS[cat][from]/UNITS[cat][to];
}
if(typeof module!=='undefined') module.exports={CALCS,UNITS,convert};
