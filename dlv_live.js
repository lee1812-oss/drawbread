/* 배송표 바로 연결(슬랙) 화면 공용 모듈 v001 2027-01-01. 열쇠 없음: 부르는 화면이 보기 표(rt)를 넘긴다.
   DLV.start({rt,onChange,every}) → 20초마다 확인, 새 글이 있을 때만 다시 그림. 글로만 온 날은 같은 모양의 표 그림으로 바꿔 준다. */
(function(){
if(window.DLV)return;
var API='https://drawbread-delivery.pages.dev/',CN='dlv-live-v1',S={rt:'',items:[],reqs:[],sig:'',okAt:0,skew:0,err:'',img:{},busy:false,on:[]};
function p2(n){return String(n).padStart(2,'0')}
function kst(ms){return new Date(ms+9*36e5)}
function today(){return kst(Date.now()+S.skew).toISOString().slice(0,10)}
function stamp(ms){var d=kst(ms);return (d.getUTCMonth()+1)+'/'+d.getUTCDate()+' '+p2(d.getUTCHours())+':'+p2(d.getUTCMinutes())}
function md(s){return s?(+s.slice(5,7))+'/'+(+s.slice(8,10)):''}
function post(o){var c=window.AbortController?new AbortController():null,t=c&&setTimeout(function(){c.abort()},25000);return fetch(API,{method:'POST',body:JSON.stringify(Object.assign({rt:S.rt},o)),cache:'no-store',credentials:'omit',signal:c?c.signal:undefined}).finally(function(){clearTimeout(t)})}
function keep(k,v){try{return caches.open(CN).then(function(c){return c.put('https://dlv.local/'+k,new Response(v))}).catch(function(){})}catch(_){return Promise.resolve()}}
function kept(k){try{return caches.open(CN).then(function(c){return c.match('https://dlv.local/'+k)}).catch(function(){return null})}catch(_){return Promise.resolve(null)}}
function fire(){S.on.forEach(function(f){try{f(S)}catch(e){}})}
async function pull(){if(!S.rt||S.busy)return;S.busy=true;var ch=false;
 try{var j=await (await post({op:'list',have:S.sig})).json();if(!j||!j.ok)throw new Error(j&&j.err==='auth'?'보기 권한이 안 맞아요':'잠시 연결이 안 돼요');
  S.skew=j.now-Date.now();S.okAt=Date.now();S.err=j.warn?'슬랙 확인이 늦어지고 있어요':'';if(!j.same){S.items=j.items||[];S.reqs=j.reqs||[];S.sig=j.sig;ch=true;keep('list',JSON.stringify({items:S.items,reqs:S.reqs}));}}
 catch(e){S.err=/권한/.test(e.message)?e.message:'잠시 연결이 안 돼요';if(!S.items.length){try{var r=await kept('list');if(r){var o=await r.json();S.items=o.items||[];S.reqs=o.reqs||[];ch=true;}}catch(_){}}}
 S.busy=false;fire();return ch;}
function b64(bl){return new Promise(function(ok,no){var r=new FileReader();r.onload=function(){ok(r.result)};r.onerror=no;r.readAsDataURL(bl)})}
async function image(it){if(!it)return '';if(S.img[it.id])return S.img[it.id];var u='';
 if(it.kind==='text')u=draw(it);
 else{var r=await kept('img-'+it.f),bl;if(r)bl=await r.blob();else{r=await post({op:'img',f:it.f});if(!r.ok)throw new Error('그림을 못 받았어요');bl=await r.blob();if(!/^image\//.test(bl.type))throw new Error('그림이 아니에요');await prune();keep('img-'+it.f,bl);}u=await b64(bl);if(!/^data:image\//.test(u))u=u.replace(/^data:[^;]*/,'data:image/png');}
 var k=Object.keys(S.img);if(k.length>6)delete S.img[k[0]];S.img[it.id]=u;return u;}
async function prune(){try{var c=await caches.open(CN),k=(await c.keys()).filter(function(q){return /img-/.test(q.url)});for(var i=0;i<k.length-4;i++)await c.delete(k[i]);}catch(_){}}
/* 날짜가 들어 있는 주의 가장 최근 글. 없으면 가장 최근 표(old=true) */
function pick(d){d=d||today();var a=S.items.find(function(x){return x.ws<=d&&d<=x.we});if(a)return {it:a,old:false};return S.items[0]?{it:S.items[0],old:true}:null;}
/* 오늘 표가 평소 시각(08:07)을 넘겨도 안 왔는지. 토·일은 보지 않음 */
function late(){var n=kst(Date.now()+S.skew),w=n.getUTCDay(),m=n.getUTCHours()*60+n.getUTCMinutes();if(w===0||w===6||m<8*60+20||m>18*60)return false;var t=today();return S.items.length>0&&!S.items.some(function(x){return x.day===t});}
function label(p){if(!p)return '';var it=p.it;return md(it.ws)+' ~ '+md(it.we)+(p.old?' (지난 표)':'')+' · 슬랙 '+stamp(it.t)+' 올림'+(it.kind==='text'?' (글로 온 표)':'');}
/* 글 → 표 그림. 서부장님 표와 같은 차례(입고 · 빵을그리다 출고 · 서로도우 출고, 요일 5칸). 글에 있는 것만 그대로 옮긴다 */
function rows(it){var D=[],c=null;it.text.split('\n').forEach(function(l){var m=l.match(/■\s*(.+)$/);if(m){c={d:m[1].trim(),in:[],br:[],sr:[]};D.push(c);return;}m=l.match(/^\s*\[(.+?)\]\s*(.*)$/);if(!m||!c)return;var k=/입고/.test(m[1])?'in':/서로/.test(m[1])?'sr':'br';m[2].split(/,\s+/).forEach(function(s){s=s.trim();if(s)c[k].push(s)});});return D;}
function draw(it){var D=rows(it),W=2240,L=90,n=Math.max(1,D.length),cw=(W-L)/n,F='"Pretendard","Malgun Gothic","Apple SD Gothic Neo",sans-serif',cv=document.createElement('canvas'),g=cv.getContext('2d'),t=today(),fs=31,lh=41,pad=16;
 function wrap(s,w){g.font='600 '+fs+'px '+F;var o=[];s.split(/\s*(?=▸)/).forEach(function(q){var c='';q.split(/(\s+|(?<=[_)\]]))/).forEach(function(k){if(!k)return;if(g.measureText(c+k).width<=w){c+=k;return;}if(c.trim())o.push(c.trim());c='';for(var i=0;i<k.length;i++){if(g.measureText(c+k[i]).width>w){o.push(c);c='';}c+=k[i];}});if(c.trim())o.push(c.trim());});return o;}
 function isT(d){var m=d.match(/(\d+)월\s*(\d+)일/);return m&&(+m[1])===(+t.slice(5,7))&&(+m[2])===(+t.slice(8,10));}
 var sec=[['in','입고','#FFF8F6','#F9E3E1','#B4232A'],['br','빵을그리다 출고','#FFFFFF','#FBE3C2','#8A4B08'],['sr','서로도우 출고','#FFFFFF','#CFEAD6','#14532D']],plan=[],y=150+100;
 sec.forEach(function(s){var mx=Math.max.apply(null,D.map(function(x){return x[s[0]].length}).concat([0]));var rs=[];for(var i=0;i<mx;i++){var cells=D.map(function(x){return x[s[0]][i]?wrap(x[s[0]][i],cw-pad*2):[]});rs.push({c:cells,h:Math.max.apply(null,cells.map(function(c){return c.length}))*lh+pad*2-6});}if(!mx)rs.push({c:D.map(function(){return []}),h:60});plan.push({s:s,rs:rs});y+=64;rs.forEach(function(r){y+=r.h});});
 cv.width=W;cv.height=y+64;g=cv.getContext('2d');g.textBaseline='middle';g.fillStyle='#fff';g.fillRect(0,0,W,cv.height);
 g.fillStyle='#1B3A6B';g.beginPath();g.roundRect(8,8,W-16,130,22);g.fill();g.fillStyle='#fff';g.font='800 50px '+F;g.fillText('빵을그리다 / 서로도우',48,74);var x0=48+g.measureText('빵을그리다 / 서로도우 ').width;g.fillStyle='#FFD84D';g.fillText('입고 및 출고',x0,74);x0+=g.measureText('입고 및 출고 ').width;g.fillStyle='#fff';g.fillText('스케줄',x0,74);g.font='700 32px '+F;g.textAlign='right';g.fillText('슬랙에 글로 온 표 · '+stamp(it.t),W-48,74);
 g.textAlign='center';var Y=150;g.fillStyle='#1B3A6B';g.fillRect(0,Y,W,100);g.fillStyle='#fff';g.font='700 28px '+F;g.fillText('번호',L/2,Y+50);
 D.forEach(function(d,i){var X=L+i*cw;if(isT(d.d)){g.fillStyle='#D9660B';g.fillRect(X,Y,cw,100);}g.fillStyle='#fff';g.font='800 38px '+F;g.fillText(d.d,X+cw/2,Y+36);g.font='600 27px '+F;g.fillText('출고 '+(d.br.length+d.sr.length)+'곳 · 입고 '+d.in.length+'곳',X+cw/2,Y+76);g.fillStyle='#fff';if(i>=0)g.fillRect(X-1,Y,3,100);});Y+=100;
 plan.forEach(function(p){var s=p.s;g.fillStyle=s[3];g.fillRect(0,Y,W,64);g.fillStyle=s[4];g.textAlign='left';g.font='800 34px '+F;g.fillText(s[1],24,Y+33);var a=g.measureText(s[1]+'  ').width;g.font='600 28px '+F;g.fillText('이번 주 '+D.reduce(function(q,d){return q+d[s[0]].length},0)+'곳',24+a+10,Y+34);Y+=64;
  p.rs.forEach(function(r,ri){D.forEach(function(d,i){var X=L+i*cw,c=r.c[i];g.fillStyle=isT(d.d)?'#FFF6E6':(c.length?s[2]:'#F3F5F7');g.fillRect(X,Y,cw,r.h);g.font='600 '+fs+'px '+F;g.textAlign='left';c.forEach(function(q,k){g.fillStyle=/^▸/.test(q)?'#8A4B08':'#111827';g.fillText(q,X+pad,Y+pad-3+lh*k+lh/2);});g.fillStyle='#B8C4D2';g.fillRect(X-1,Y,2,r.h);});g.fillStyle='#E8EDF3';g.fillRect(0,Y,L,r.h);g.fillStyle='#17324F';g.textAlign='center';g.font='700 32px '+F;g.fillText(String(ri+1),L/2,Y+r.h/2);g.fillStyle='#B8C4D2';g.fillRect(0,Y+r.h-2,W,2);Y+=r.h;});});
 g.textAlign='left';g.fillStyle='#374151';g.font='600 27px '+F;g.fillText('이날은 그림 없이 글로 올라와 글 내용을 표로 옮겼습니다. 완료 표시와 배송 메모는 그림으로 온 표에만 있습니다.',24,Y+34);
 return cv.toDataURL('image/png');}
/* 배송 정보 칸 그리기: {img,info,msg,st,req} 요소를 넘기면 새 글이 올 때 스스로 바뀐다 */
function view(el){var cur='';return async function(){var p=pick(),m='';if(!p){if(el.msg&&S.err)el.msg.textContent=S.err+'. 곧 다시 볼게요.';return;}
  var it=p.it,k=it.id+'|'+today();if(k!==cur){try{var u=await image(it);if(it.kind==='text'&&cur.split('|')[1]&&cur.split('|')[1]!==today()){u=draw(it);S.img[it.id]=u;}if(u&&el.img.getAttribute('src')!==u){el.img.src=u;}cur=k;}catch(e){m='새 배송표 그림을 받는 중이에요. 곧 다시 볼게요.';}}
  if(el.info){el.info.textContent=md(it.ws)+'~'+md(it.we)+(p.old?' 지난 표':'')+' · '+stamp(it.t)+' 올림'+(it.kind==='text'?'(글)':'');el.info.title='서재우 부장 · '+label(p);}
  if(late())m='오늘 배송표가 아직 슬랙에 안 올라왔어요. 지금 보이는 표는 '+stamp(it.t)+'에 올린 표예요.';else if(p.old&&!m)m='이번 주 표가 아직 없어 가장 최근 표를 보여 드려요.';
  if(el.msg)el.msg.textContent=m;
  if(el.st){var nw=Date.now()+S.skew-it.t<30*60e3,ok=S.okAt&&Date.now()-S.okAt<90e3;el.st.className='st '+(ok?'live':'stop');el.st.textContent=!ok?'연결 확인':nw?'● 새 표':'● 슬랙';el.st.title='마지막 확인 '+(S.okAt?stamp(S.okAt+S.skew):'없음');}
  if(el.req){var r=S.reqs.filter(function(x){return x.t>it.t}).slice(0,3);el.req.textContent='';el.req.style.display=r.length?'block':'none';r.forEach(function(x){var d=document.createElement('div');d.textContent='날짜 변경 요청 '+stamp(x.t)+' · '+x.text.replace(/^배송 날짜 변경 요청\s*—\s*[^·]*·\s*/,'');el.req.append(d);});}
 };}
function start(o){S.rt=o.rt;if(o.onChange)S.on.push(o.onChange);var go=function(){if(!document.hidden&&(!o.active||o.active()))pull();else if(!document.hidden)fire();};pull();setInterval(go,o.every||20000);document.addEventListener('visibilitychange',go);}
window.DLV={start:start,view:view,pull:pull,image:image,pick:pick,late:late,label:label,stamp:stamp,md:md,today:today,S:S,_draw:draw,_rows:rows};
})();
