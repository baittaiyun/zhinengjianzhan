/** 预览用：只在预览里换页或滚锚点，禁止任何外链、新窗口和跳出 iframe 的跳转。 */
export function buildProtoPreviewDoc(raw: string, query = '', dropRemote = false): string {
  if (!raw) return ''
  const shown = stripRunnableScripts(withImageBlocks(raw), dropRemote)
  const html = query ? withPreviewQuery(shown) : shown
  const boot = previewQueryBoot(query) + PREVIEW_BOOT + PREVIEW_EDIT_BOOT
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (tag) => `${tag}${boot}`)
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (tag) => `${tag}<head>${boot}</head>`)
  return `${boot}${html}`
}

/** 确认原型前还没生图：{{id}} 占位在预览里画成渐变色块，存的页面不动 */
const BLOCK_COLORS = [['#c7d2fe', '#818cf8'], ['#bae6fd', '#38bdf8'], ['#fde68a', '#f59e0b'], ['#bbf7d0', '#34d399'], ['#fbcfe8', '#f472b6'], ['#ddd6fe', '#a78bfa']]

function imageBlock(id: string, index: number): string {
  const [from, to] = BLOCK_COLORS[index % BLOCK_COLORS.length]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g)"/><text x="800" y="465" font-family="sans-serif" font-size="40" fill="rgba(255,255,255,.85)" text-anchor="middle">${id} · 确认原型后生图</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function withImageBlocks(raw: string): string {
  // 占位符被当文字写在标签中间时，预览里当图画，不显示成一串地址
  raw = raw.replace(/>(\s*)\{\{([a-z0-9-]+)\}\}(\s*)</gi, (_m, a: string, id: string, b: string) => `>${a}<img src="{{${id}}}" alt="" style="display:block;width:100%;height:100%;object-fit:cover">${b}<`)
  const ids = [...new Set([...raw.matchAll(/\{\{([a-z0-9-]+)\}\}/gi)].map((m) => m[1]))]
  let html = raw
  ids.forEach((id, index) => {
    const src = imageBlock(id, index)
    html = html.replace(new RegExp(`url\\(\\s*\\{\\{${id}\\}\\}\\s*\\)`, 'gi'), `url("${src}")`).split(`{{${id}}}`).join(src)
  })
  return html
}

function stripRunnableScripts(html: string, dropRemote: boolean): string {
  return html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (all, attrs: string, body: string) => {
    if (/type\s*=\s*["'][^"']*(?:json|importmap)/i.test(attrs)) return all
    if (dropRemote && /\ssrc\s*=/i.test(attrs)) return ''
    if (!/\ssrc\s*=/i.test(attrs) && body.length > 4000) return ''
    return all
  })
}

/** srcdoc 里 location.search 永远为空，换页带的 ?q= 只能由预览转交给页面脚本 */
function withPreviewQuery(raw: string): string {
  return raw.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (_all, open: string, code: string, close: string) =>
    open + code.replace(/\b(?:window\.|document\.)?location\.search\b/g, '(window.__JZ_SEARCH__||location.search)') + close
  )
}

function previewQueryBoot(query: string): string {
  if (!query) return ''
  const search = query.startsWith('?') ? query : `?${query}`
  return `<script>window.__JZ_SEARCH__=${JSON.stringify(search).replace(/</g, '\\u003c')};<\/script>`
}

const PREVIEW_BOOT = `<script>(function(){
function linkHref(a){
  return (a.getAttribute("data-jz-href")||a.getAttribute("href")||"").trim();
}
function pinLinks(){
  [].slice.call(document.querySelectorAll("a[href]")).forEach(function(a){
    var h=(a.getAttribute("href")||"").trim();
    if(!h||h==="#"||a.getAttribute("data-jz-href"))return;
    if(h.charAt(0)==="#"&&h.length>1)return;
    a.setAttribute("data-jz-href",h);
    a.setAttribute("href","#");
    a.removeAttribute("target");
  });
}
function scrollHash(h){
  var id=h.slice(1).split(/[?#]/)[0];
  try{id=decodeURIComponent(id);}catch(err){}
  if(!id)return;
  var target=document.getElementById(id);
  if(!target){
    var named=document.getElementsByName(id);
    target=named&&named.length?named[0]:null;
  }
  if(!target)return;
  var root=document.scrollingElement||document.documentElement;
  var y=target.getBoundingClientRect().top+(root.scrollTop||window.pageYOffset||0);
  if(y<0)y=0;
  if(root)root.scrollTop=y;
  document.body.scrollTop=y;
  try{window.scrollTo(0,y);}catch(err){}
}
function blockJump(e){
  if(window.__JZ_EDIT__)return;
  var a=e.target&&e.target.closest?e.target.closest("a"):null;
  if(!a)return;
  var h=linkHref(a);
  if(h.charAt(0)==="#"&&h.length>1){
    e.preventDefault();
    e.stopPropagation();
    scrollHash(h);
    return;
  }
  if(h===""||h==="#"){
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  if(/\\.html?(?:$|[?#])/i.test(h)){
    window.parent.postMessage({ source:"jz-proto", href:h }, "*");
    return;
  }
}
function submitGet(e){
  e.preventDefault();
  var f=e.target;
  if(!f||!f.getAttribute)return;
  var act=(f.getAttribute("action")||"").trim().split("#")[0].split("?")[0];
  if((f.getAttribute("method")||"get").toLowerCase()!=="get"||!/\\.html?$/i.test(act))return;
  if(window.__JZ_EDIT__){
    window.parent.postMessage({ source:"jz-proto-hint", text:"编辑模式下不能搜索，先关掉编辑再搜" }, "*");
    return;
  }
  var q=new URLSearchParams(new FormData(f)).toString();
  window.parent.postMessage({ source:"jz-proto", href:act+(q?"?"+q:"") }, "*");
}
function sections(){
  return [].slice.call(document.querySelectorAll("section.hero, section.section, section.cta-section, main section"));
}
function wireNav(){
  var items=[].slice.call(document.querySelectorAll(".nav-menu a, nav .nav-menu a, nav ul a"));
  if(!items.length)return;
  var secs=sections();
  items.forEach(function(a,i){
    a.style.cursor="pointer";
    a.addEventListener("click",function(e){
      e.preventDefault();
      items.forEach(function(x){x.style.color="";x.classList.remove("proto-nav-on");});
      a.classList.add("proto-nav-on");
      a.style.color="#1747FF";
      var t=secs[i]||secs[0];
      if(t)t.scrollIntoView({behavior:"smooth",block:"start"});
    });
  });
  var logo=document.querySelector("nav .logo, .navbar .logo, a.logo");
  if(logo)logo.addEventListener("click",function(e){
    e.preventDefault();
    window.scrollTo({top:0,behavior:"smooth"});
  });
}
function wireCta(){
  var sel="a.btn-primary,a.btn-secondary,a[class*=btn-]";
  [].slice.call(document.querySelectorAll(sel)).forEach(function(a){
    a.addEventListener("click",function(e){
      var h=linkHref(a);
      if(h.charAt(0)==="#"&&h.length>1){
        e.preventDefault();
        scrollHash(h);
        return;
      }
      if(h&&h!=="#")return;
      e.preventDefault();
      var foot=document.querySelector("footer,.footer,.site-footer,.contact-section,.cta-section");
      if(foot)foot.scrollIntoView({behavior:"smooth",block:"start"});
    });
  });
}
function boot(){
  pinLinks();
  document.addEventListener("click",blockJump,true);
  document.addEventListener("auxclick",blockJump,true);
  document.addEventListener("submit",submitGet,true);HTMLFormElement.prototype.submit=function(){if(this.requestSubmit)this.requestSubmit();};
  wireNav();
  wireCta();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();
})();<\/script><style>.proto-nav-on{font-weight:600}nav a{cursor:pointer}</style>`

const PREVIEW_EDIT_BOOT = `<script>(function(){
var editOn=false,selected=null,hoverEl=null;
var layer=null,hoverBox=null,pickBox=null,pickLabel=null;
var PAD=5;
function stamp(){
  var n=0;
  [].slice.call(document.querySelectorAll("[data-jz-edit-id]")).forEach(function(el){
    var m=/^e(\d+)$/.exec(el.getAttribute("data-jz-edit-id")||"");
    if(m)n=Math.max(n,Number(m[1])+1);
  });
  [].slice.call(document.body.querySelectorAll("*")).forEach(function(el){
    if(!el.getAttribute("data-jz-edit-id"))el.setAttribute("data-jz-edit-id","e"+(n++));
  });
}
function label(el,kind){
  if(!el)return"";
  var base=(el.tagName||"").toLowerCase()+" #"+(el.getAttribute("data-jz-edit-id")||"");
  return kind==="pick"?base+" · 已选中":base+" · 点击选中";
}
function ensureLayer(){
  if(layer)return;
  layer=document.createElement("div");
  layer.id="jz-edit-layer";
  hoverBox=document.createElement("div");
  hoverBox.className="jz-edit-box jz-edit-box-hover";
  pickBox=document.createElement("div");
  pickBox.className="jz-edit-box jz-edit-box-pick";
  pickLabel=document.createElement("div");
  pickLabel.className="jz-edit-box-label";
  pickBox.appendChild(pickLabel);
  layer.appendChild(hoverBox);
  layer.appendChild(pickBox);
  document.body.appendChild(layer);
}
function hideBox(box){
  if(box)box.style.display="none";
}
function placeBox(box,labelEl,text){
  if(!box||!labelEl){hideBox(box);return;}
  var r=labelEl.getBoundingClientRect();
  if(!r.width&&!r.height){hideBox(box);return;}
  box.style.display="block";
  box.style.left=Math.round(r.left-PAD)+"px";
  box.style.top=Math.round(r.top-PAD)+"px";
  box.style.width=Math.round(r.width+PAD*2)+"px";
  box.style.height=Math.round(r.height+PAD*2)+"px";
  if(text&&box===pickBox&&pickLabel)pickLabel.textContent=text;
}
function refreshBoxes(){
  if(!editOn||!layer)return;
  placeBox(hoverBox,hoverEl,null);
  placeBox(pickBox,selected,selected?label(selected,"pick"):"");
}
function setHover(el){
  hoverEl=el&&el!==selected?el:null;
  refreshBoxes();
}
function outline(el){
  if(selected!==el)disableTextEdit();
  selected=el||null;
  setHover(null);
  refreshBoxes();
}
var textEditEl=null,textTimer=0,textEditBaseline="";
function disableTextEdit(){
  if(!textEditEl)return;
  flushTextSave();
  textEditEl.removeAttribute("contenteditable");
  textEditEl.classList.remove("jz-edit-text");
  textEditEl.removeEventListener("input",onTextInput);
  textEditEl.removeEventListener("blur",onTextBlur);
  textEditEl=null;
}
function flushTextSave(){
  if(!textEditEl)return;
  var id=textEditEl.getAttribute("data-jz-edit-id");
  if(!id)return;
  var value=(textEditEl.innerText||"").replace(/\\r/g,"");
  window.parent.postMessage({source:"jz-proto-text",editId:id,value:value,previous:textEditBaseline},"*");
}
function onTextInput(){clearTimeout(textTimer);textTimer=setTimeout(flushTextSave,450);}
function onTextBlur(){clearTimeout(textTimer);flushTextSave();}
function enableTextEdit(el){
  disableTextEdit();
  if(!el||!describe(el).isText)return;
  textEditEl=el;
  textEditBaseline=(el.innerText||"").replace(/\\r/g,"");
  el.setAttribute("contenteditable","true");
  el.classList.add("jz-edit-text");
  el.addEventListener("input",onTextInput);
  el.addEventListener("blur",onTextBlur);
  setTimeout(function(){
    el.focus();
    try{
      var sel=window.getSelection();
      var range=document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }catch(err){}
  },0);
}
function imgLikeClass(el){
  var c=(el.className||"").toString();
  return /\\b(hero|banner|cover|visual|mockup|thumb|photo|avatar|picture|image|illus|scene|card-bg|media|figure)\\b/i.test(c);
}
function styleHasBgUrl(st){
  return /background(?:-image)?\\s*:[^;]*url\\(/i.test(st||"");
}
function computedBgUrl(el){
  try{
    var bg=getComputedStyle(el).backgroundImage||"";
    return bg.indexOf("url(")>=0?bg:"";
  }catch(err){return "";}
}
function imgPickMeta(el){
  var tag=el.tagName.toLowerCase();
  if(tag==="img")return {hasImg:true,imgSrc:el.getAttribute("src")||""};
  var child=el.querySelector("img");
  if(child)return {hasImg:true,imgSrc:child.getAttribute("src")||""};
  var inline=el.getAttribute("style")||"";
  if(styleHasBgUrl(inline))return {hasImg:true,imgSrc:""};
  if(computedBgUrl(el))return {hasImg:true,imgSrc:""};
  if(imgLikeClass(el))return {hasImg:true,imgSrc:""};
  return {hasImg:false,imgSrc:""};
}
function describe(el){
  var tag=el.tagName.toLowerCase();
  var imgMeta=imgPickMeta(el);
  return{
    source:"jz-proto-pick",
    editId:el.getAttribute("data-jz-edit-id")||"",
    tag:tag,
    text:(el.innerText||"").replace(/\\s+/g," ").trim().slice(0,240),
    html:el.outerHTML.slice(0,900),
    imgSrc:imgMeta.imgSrc,
    hasImg:imgMeta.hasImg,
    isText:!el.children.length&&(/^(h1|h2|h3|h4|h5|h6|p|span|a|button|li|label|td|th|figcaption|blockquote|small|strong|em)$/i.test(tag)||(el.textContent||"").trim().length>0)
  };
}
function onPick(e){
  if(!editOn)return;
  var t=e.target;
  if(!t||t===document.body||t===document.documentElement)return;
  if(t.tagName==="SCRIPT"||t.tagName==="STYLE"||t.id==="jz-edit-layer"||t.closest("#jz-edit-layer"))return;
  if(selected===t&&t.getAttribute("contenteditable")==="true")return;
  e.preventDefault();
  e.stopPropagation();
  stamp();
  outline(t);
  var info=describe(t);
  window.parent.postMessage(info,"*");
}
function onDblPick(e){
  if(!editOn||!selected)return;
  var t=e.target;
  if(t!==selected&&!selected.contains(t))return;
  if(t.tagName==="SCRIPT"||t.tagName==="STYLE")return;
  e.preventDefault();
  stamp();
  if(!describe(selected).isText)return;
  enableTextEdit(selected);
}
function onMove(e){
  if(!editOn)return;
  var t=e.target;
  if(!t||t===document.body||t===document.documentElement||t.tagName==="SCRIPT"||t.tagName==="STYLE"||t.id==="jz-edit-layer"||t.closest("#jz-edit-layer")){setHover(null);return;}
  setHover(t);
}
function setEdit(on){
  editOn=!!on;
  window.__JZ_EDIT__=editOn;
  if(editOn){
    stamp();
    ensureLayer();
    document.body.classList.add("jz-edit-mode");
    document.addEventListener("click",onPick,true);
    document.addEventListener("dblclick",onDblPick,true);
    document.addEventListener("mousemove",onMove,true);
    window.addEventListener("scroll",refreshBoxes,true);
    window.addEventListener("resize",refreshBoxes);
    refreshBoxes();
  }else{
    document.body.classList.remove("jz-edit-mode");
    document.removeEventListener("click",onPick,true);
    document.removeEventListener("dblclick",onDblPick,true);
    document.removeEventListener("mousemove",onMove,true);
    window.removeEventListener("scroll",refreshBoxes,true);
    window.removeEventListener("resize",refreshBoxes);
    disableTextEdit();
    hoverEl=null;
    outline(null);
    hideBox(hoverBox);
    hideBox(pickBox);
    if(layer){layer.remove();layer=null;hoverBox=null;pickBox=null;pickLabel=null;}
  }
}
window.addEventListener("message",function(e){
  var d=e.data;
  if(!d||d.source!=="jz-proto-shell")return;
  if(typeof d.editMode==="boolean")setEdit(d.editMode);
  if(d.livePatch&&d.editId){
    var el=document.querySelector('[data-jz-edit-id="'+d.editId+'"]');
    if(!el)return;
    if(d.livePatch.kind==="text"){
      if(el.querySelector(":scope > *"))return;
      el.textContent=d.livePatch.value;
    }
    refreshBoxes();
  }
});
window.parent.postMessage({source:"jz-proto-edit-ready"},"*");
})();<\/script><style>
.jz-edit-mode *{cursor:crosshair!important}
#jz-edit-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483646;overflow:visible}
.jz-edit-box{
  position:fixed;box-sizing:border-box;pointer-events:none;border-radius:6px;
}
.jz-edit-box-hover{
  border:2px dashed #F59E0B;
  background:rgba(245,158,11,.1);
  box-shadow:0 0 0 4px rgba(245,158,11,.28);
}
.jz-edit-box-pick{
  border:4px solid #1747FF;
  background:rgba(23,71,255,.08);
  box-shadow:0 0 0 8px rgba(23,71,255,.32);
}
.jz-edit-box-pick .jz-edit-box-label{
  position:absolute;left:0;top:0;transform:translateY(calc(-100% - 6px));
  padding:5px 12px;border-radius:8px;
  font:600 12px/1.25 system-ui,-apple-system,sans-serif;
  color:#fff;background:#1747FF;
  box-shadow:0 4px 16px rgba(15,23,42,.25);
  white-space:nowrap;max-width:min(92vw,420px);overflow:hidden;text-overflow:ellipsis;
}
.jz-edit-text{cursor:text!important;outline:none!important}
.jz-edit-mode .jz-edit-text,.jz-edit-mode .jz-edit-text *{cursor:text!important}
</style>`
