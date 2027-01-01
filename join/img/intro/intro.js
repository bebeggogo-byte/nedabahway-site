(function(){
'use strict';
var root=document.documentElement,mq=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)');
document.querySelectorAll('.nd .n-opts label').forEach(function(l){l.addEventListener('click',function(){setTimeout(function(){
  var p=document.querySelector('.nd .n-field');
  if(p&&p.getBoundingClientRect().top>innerHeight*.3)p.scrollIntoView({block:'start',behavior:mq&&mq.matches?'auto':'smooth'});
},60);});});
if((mq&&mq.matches)||!('IntersectionObserver' in window))return;
root.classList.add('live');

/* 화면에 들어올 때 한 번 칠합니다 */
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.remove('n-wait');io.unobserve(e.target);}});},{rootMargin:'0px 0px -18% 0px'});
document.querySelectorAll('.nd .n-row,.nd .n-do li').forEach(function(el){el.classList.add('n-wait');io.observe(el);});

/* 고정 장면 */
var scenes=[].map.call(document.querySelectorAll('[data-scene]'),function(el){
  return {el:el,beats:[].slice.call(el.querySelectorAll('.n-beat')),now:-1,globe:el.hasAttribute('data-globe')?makeGlobe(el.querySelector('canvas')):null};
});
function makeGlobe(cv){
  var g=cv.getContext&&cv.getContext('2d'),W=0,H=0,R=Math.PI/180,last='';
  if(!g||!window.NDLAND)return null;
  function size(){var b=cv.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);W=b.width;H=b.height;cv.width=W*d;cv.height=H*d;g.setTransform(d,0,0,d,0,0);last='';}
  function mix(a,b,t){return a+(b-a)*t;}
  return {size:size,draw:function(p){
    var key=p.toFixed(4);if(key===last||!W)return;last=key;
    var t=p*p*(3-2*p),wide=W>=1000||W>H*1.2,end=wide?Math.min(H*.42,W*.24):Math.min(W*.44,H*.29);
    var r=end*Math.pow(7,1-t),lo=mix(128.6,165,t)*R,la=mix(33.6,12,t)*R;
    var cx=wide?W*.75:W*.5,cy=wide?H*.5:H*.35;
    var sb=Math.sin(la),cb=Math.cos(la);
    g.clearRect(0,0,W,H);
    g.beginPath();g.arc(cx,cy,r,0,7);g.fillStyle='#1d4ed8';g.fill();
    g.save();g.beginPath();g.arc(cx,cy,r,0,7);g.clip();
    g.fillStyle='#F4EFE6';
    for(var i=0;i<NDLAND.length;i++){
      var q=NDLAND[i],seen=false,pts=[],k;
      for(k=0;k<q.length;k+=2){
        var l=q[k]*R-lo,f=q[k+1]*R,cf=Math.cos(f),sf=Math.sin(f),cl=Math.cos(l);
        var z=sb*sf+cb*cf*cl,x=cf*Math.sin(l),y=cb*sf-sb*cf*cl;
        if(z<0){var h=Math.sqrt(x*x+y*y)||1;x/=h;y/=h;}else seen=true;
        pts.push(cx+x*r,cy-y*r);
      }
      if(!seen)continue;
      g.beginPath();g.moveTo(pts[0],pts[1]);
      for(k=2;k<pts.length;k+=2)g.lineTo(pts[k],pts[k+1]);
      g.fill();
    }
    g.restore();
    /* 글자가 놓이는 쪽을 어둡게 합니다 */
    var s=wide?g.createLinearGradient(0,0,W*.68,0):g.createLinearGradient(0,H,0,H*.42);
    s.addColorStop(0,'rgba(17,21,29,1)');s.addColorStop(wide?.74:.66,'rgba(17,21,29,.93)');s.addColorStop(1,'rgba(17,21,29,0)');
    g.globalAlpha=wide?Math.min(1,Math.max(0,(r/end-1)*3)):1;g.fillStyle=s;g.fillRect(0,0,W,H);g.globalAlpha=1;
    var a=126.56*R-lo,b=33.25*R,X=cx+Math.cos(b)*Math.sin(a)*r,Y=cy-(cb*Math.sin(b)-sb*Math.cos(b)*Math.cos(a))*r;
    g.beginPath();g.arc(X,Y,wide?mix(15,10,t):mix(11,7,t),0,7);g.fillStyle='#ff6b3d';g.fill();g.lineWidth=3;g.strokeStyle='#11151d';g.stroke();
  }};
}
var busy=false;
function tick(){
  busy=false;
  scenes.forEach(function(s){
    var b=s.el.getBoundingClientRect(),run=b.height-innerHeight;
    if(b.bottom<-50||b.top>innerHeight+50)return;
    var p=run>0?Math.min(1,Math.max(0,-b.top/run)):1,n=Math.min(s.beats.length-1,Math.floor(p*s.beats.length));
    if(n!==s.now){s.now=n;s.beats.forEach(function(x,i){x.classList.toggle('n-on',i===n);});}
    if(s.globe)s.globe.draw(Math.min(1,p*1.15));
  });
}
function ask(){if(!busy){busy=true;requestAnimationFrame(tick);}}
function resize(){scenes.forEach(function(s){if(s.globe)s.globe.size();});ask();}
addEventListener('scroll',ask,{passive:true});
addEventListener('resize',resize);
addEventListener('load',resize);
resize();
})();
