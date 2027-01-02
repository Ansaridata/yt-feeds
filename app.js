const CAT_KEY="yt_custom_categories_v1",CAT_LIST_KEY="yt_custom_cat_list_v1",CAT_ORD_KEY="yt_cat_order_v1",DEL_CAT_KEY="yt_deleted_cats_v1",NAME_KEY="yt_custom_names_v1",ADD_KEY="yt_added_channels_v1",DEL_KEY="yt_deleted_channels_v1",WATCH_KEY="yt_watched_v1",HIST_KEY="yt_watch_history_v1",IGN_KEY="yt_ignored_v1",WL_KEY="yt_watch_later_v1",TOK_KEY="yt_gh_token_v1",DATA_REPO_KEY="yt_data_repo_v1",PREF_KEY="yt_prefs_v2",GEM_KEY="yt_gemini_key_v1",GEM_MODEL_KEY="yt_gemini_model_v2",SUM_CACHE_KEY="yt_ai_summaries_v1";
const FEED_CACHE_KEY="yt_cached_videos_v1",CSV_CACHE_KEY="yt_cached_csv_v1",PENDING_SYNC_KEY="yt_pending_sync_v1",LAST_TAB_KEY="yt_last_tab_v1",LAST_VIEW_KEY="yt_last_view_v1",TOMB_KEY="yt_tombstones_v1";
const DEFAULT_DATA_REPO="Ansaridata/yt-feeds-data";

let customCats=JSON.parse(localStorage.getItem(CAT_KEY)||"{}"),customCatList=JSON.parse(localStorage.getItem(CAT_LIST_KEY)||"[]"),customCatOrder=JSON.parse(localStorage.getItem(CAT_ORD_KEY)||"[]"),deletedCats=JSON.parse(localStorage.getItem(DEL_CAT_KEY)||"{}"),customNames=JSON.parse(localStorage.getItem(NAME_KEY)||"{}"),addedChs=JSON.parse(localStorage.getItem(ADD_KEY)||"[]"),deletedChs=JSON.parse(localStorage.getItem(DEL_KEY)||"{}"),watchedMap=JSON.parse(localStorage.getItem(WATCH_KEY)||"{}"),watchHistoryMap=JSON.parse(localStorage.getItem(HIST_KEY)||"{}"),ignoredMap=JSON.parse(localStorage.getItem(IGN_KEY)||"{}"),watchLaterMap=JSON.parse(localStorage.getItem(WL_KEY)||"{}"),aiSummaryCache=JSON.parse(localStorage.getItem(SUM_CACHE_KEY)||"{}");
let tombstones=Object.assign({unwatched:{},unignored:{},unwl:{},restoredCh:{},restoredCat:{}},JSON.parse(localStorage.getItem(TOMB_KEY)||"null")||{});
let pendingSync=localStorage.getItem(PENDING_SYNC_KEY)==="1";
let prefs=Object.assign({theme:"dark",density:"comfortable",tvMode:"auto",tvPlayerMode:"fullscreen",rememberLastTab:true,startupView:"All",startupContent:"videos",inAppVideoPreview:true,inAppShorts:true,hideWatched:true,hideIgnored:true,swipeRight:"wl",swipeLeft:"ign",autoWatchOnOpen:true,confirmMarkAll:true},JSON.parse(localStorage.getItem(PREF_KEY)||"null")||{});

const savedLastTab=localStorage.getItem(LAST_TAB_KEY)||"",savedLastView=localStorage.getItem(LAST_VIEW_KEY)||"";
const useRemembered=prefs.rememberLastTab!==false&&Boolean(savedLastTab||savedLastView);

let allVideos=[],csvChannels=[],lastUploadMap={},videoCatMap={},syncTimer=null,nameLookupTimer=null,toastTimer=null,undoAction=null,isSyncingNow=false,lastFeedUpdatedAt="";
let selectedTab=useRemembered?(savedLastTab||"All"):(prefs.startupView==="__WL__"||prefs.startupView==="__HIST__"?"All":(prefs.startupView||"All"));
let selectedChannel="ALL",selectedTimeFilter="ALL";
let showVideos=prefs.startupContent!=="shorts",showShorts=prefs.startupContent==="shorts"||prefs.startupContent==="both";
let hideWatched=prefs.hideWatched!==false,hideIgnored=prefs.hideIgnored!==false;
let onlyWatchLater=useRemembered?(savedLastView==="wl"):(prefs.startupView==="__WL__");
let onlyHistory=useRemembered?(savedLastView==="hist"):(prefs.startupView==="__HIST__");
let editingChannel=null,matchedExisting=null,filterUncatOnly=false,sortMode="az",activityFilter="ALL",selectedDelChs=new Set(),lastFilteredMgrChs=[];
let managedCategory=null,catDetailSortMode="az",justSwiped=false,activeSettingsTab="display";
let previewingVideoId=null,summaryVideoId=null,activeSummaryLang="en",summaryLoadingId=null,summaryErrorMsg="",shortsQueue=[],shortsIndex=0,unlockTimer=null,lastTvFocusEl=null,tvHoldTimer=null,tvHoldTriggered=false,handlingPopState=false;

const savePrefs=()=>localStorage.setItem(PREF_KEY,JSON.stringify(prefs));
const saveRememberedNav=()=>{localStorage.setItem(LAST_TAB_KEY,selectedTab);localStorage.setItem(LAST_VIEW_KEY,onlyWatchLater?"wl":onlyHistory?"hist":"feed");};
const esc=s=>String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const isShortVideo=v=>Boolean(v&&(v.is_short||/\/shorts\//i.test(v.link||"")));
const getCategory=(cid,fb="Uncategorized")=>{const c=customCats[cid]||fb||videoCatMap[cid]||"Uncategorized";return deletedCats[c]?"Uncategorized":c;};
const getChannelTitle=(cid,fb="")=>customNames[cid]||fb||cid;
const isDeleted=(cid,title)=>Boolean(deletedChs[cid]||deletedChs[(title||"").toLowerCase()]);
const getGeminiKey=()=>(localStorage.getItem(GEM_KEY)||"").trim();
const getDataRepo=()=>(localStorage.getItem(DATA_REPO_KEY)||DEFAULT_DATA_REPO).trim().replace(/^https?:\/\/github\.com\//i,"").replace(/\/+$/,"");
const getDataApi=()=>`https://api.github.com/repos/${getDataRepo()}`;
const findVideoById=vidId=>allVideos.find(x=>x.id===vidId)||watchLaterMap[vidId]||watchHistoryMap[vidId]||null;

function pushModalHistory(){
  try{if(!history.state||!history.state.myFeedModal)history.pushState({myFeedModal:true},"");}catch(_){}
}

window.addEventListener("popstate",()=>{
  if(handlingPopState)return;
  handlingPopState=true;
  try{if(window.handleTvBack)window.handleTvBack();}finally{handlingPopState=false;}
});

function isTvModeActive(){
  if(prefs.tvMode==="on")return true;
  if(prefs.tvMode==="off")return false;
  if(new URLSearchParams(location.search).get("tv")==="1")return true;
  return /MyFeedTV|TV Bro|Android TV|GoogleTV|SMART-TV|SmartTV|AFT[A-Z0-9]+|BRAVIA|Tizen|Web0S|MIBOX/i.test(navigator.userAgent||"");
}

function applyThemeClass(){
  const tv=isTvModeActive();
  const isLight=!tv&&prefs.theme==="light";
  document.body.dataset.theme=isLight?"light":"dark";
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.setAttribute("content",isLight?"#ffffff":"#0f0f0f");
  const tb=document.getElementById("themeHdrBtn");
  if(tb){tb.textContent=isLight?"🌙":"☀️";tb.title=isLight?"Dark Theme (Black)":"Light Theme (White)";}
}

function toggleThemeQuick(){
  prefs.theme=prefs.theme==="light"?"dark":"light";
  savePrefs();refreshUI();
}

function applyTvModeClass(){
  const on=isTvModeActive();
  document.body.classList.toggle("tv-mode",on);
  const b=document.getElementById("tvModeHdrBtn");
  if(b){b.classList.toggle("tv-on",on);b.textContent=on?"📺 TV ON":"📺 TV";}
  applyThemeClass();
}

function toggleTvModeQuick(){
  prefs.tvMode=isTvModeActive()?"off":"on";
  savePrefs();refreshUI();
  if(isTvModeActive())setTimeout(()=>document.querySelector(".tv-tile")?.focus({preventScroll:true}),80);
}

function matchesTimeFilter(v){
  if(!selectedTimeFilter||selectedTimeFilter==="ALL")return true;
  const raw=onlyHistory&&v.watchedAt?new Date(v.watchedAt*1000).toISOString():v.published;
  if(!raw||raw==="NONE")return false;
  const ts=new Date(raw).getTime();
  if(!ts||Number.isNaN(ts))return false;
  const ageHrs=(Date.now()-ts)/3600000;
  if(selectedTimeFilter==="today")return ageHrs<=24;
  if(selectedTimeFilter==="3d")return ageHrs<=72;
  if(selectedTimeFilter==="7d")return ageHrs<=168;
  return true;
}

function getChannelAgeDays(cid){
  const val=lastUploadMap[cid];
  if(!val)return null;if(val==="NONE")return 99999;
  const ts=new Date(val).getTime();
  return (!ts||Number.isNaN(ts))?null:Math.max(0,(Date.now()-ts)/86400000);
}

function matchesActivityFilter(cid,mode){
  if(!mode||mode==="ALL")return true;
  const d=getChannelAgeDays(cid);if(d===null)return false;
  if(mode==="3m")return d<90;if(mode==="6m")return d>=90&&d<180;
  if(mode==="9m")return d>=180&&d<270;if(mode==="12m")return d>=270&&d<=365;
  if(mode==="12m+")return d>365;return true;
}

function formatLastUploadLabel(cid){
  const val=lastUploadMap[cid];
  if(val==="NONE")return "No videos on channel";
  if(val)return `Last: ${timeAgo(val)}`;
  return "Date not checked (tap ↻)";
}

const sortKeyLatest=cid=>{const v=lastUploadMap[cid];return (!v||v==="NONE")?"":v;};
const sortKeyOldest=cid=>{const v=lastUploadMap[cid];return v==="NONE"?"0000":(v||"9999");};

function extractYtId(v){
  if(!v)return "";
  const raw=String(v.id||"").replace(/^yt:video:/,"");
  if(/^[a-zA-Z0-9_-]{11}$/.test(raw))return raw;
  const m=String(v.link||raw).match(/(?:shorts\/|watch\?v=|youtu\.be\/|embed\/)([a-zA-Z0-9_-]{11})/);
  return m?m[1]:raw;
}

function getToken(askIfMissing){
  let t=localStorage.getItem(TOK_KEY);
  if(!t&&askIfMissing){t=prompt("Private data repo ka GitHub Token paste karein:");if(t&&t.trim())localStorage.setItem(TOK_KEY,t.trim());}
  return (localStorage.getItem(TOK_KEY)||"").trim();
}

function setPendingSync(flag){
  pendingSync=Boolean(flag);
  if(pendingSync)localStorage.setItem(PENDING_SYNC_KEY,"1");
  else localStorage.removeItem(PENDING_SYNC_KEY);
  updateOwnerModeUI();
}

function updateOwnerModeUI(){
  const isOwner=Boolean(getToken(false));
  const syncBtn=document.getElementById("syncBtn");
  const updBtn=document.getElementById("manualUpdBtn");
  syncBtn.style.display=isOwner?"inline-block":"none";
  updBtn.style.display=isOwner?"inline-block":"none";
  if(!isOwner)return;
  syncBtn.classList.remove("ok","pending","offline");
  if(!navigator.onLine){
    syncBtn.textContent=pendingSync?"Offline · Pending":"Offline";
    syncBtn.classList.add("offline");
  }else if(isSyncingNow){
    syncBtn.textContent="Syncing...";
  }else if(pendingSync){
    syncBtn.textContent="Sync •";
    syncBtn.classList.add("pending");
  }else{
    syncBtn.textContent="Synced ✓";
    syncBtn.classList.add("ok");
  }
}

window.addEventListener("online",()=>{
  updateOwnerModeUI();
  if(getToken(false)){
    if(pendingSync)syncAll(true);
    else loadFeedData(true);
  }
});
window.addEventListener("offline",()=>updateOwnerModeUI());
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible"&&navigator.onLine&&pendingSync&&getToken(false)){
    syncAll(true);
  }
});
setInterval(()=>{
  if(navigator.onLine&&pendingSync&&!isSyncingNow&&getToken(false)){
    syncAll(true);
  }
},25000);

function applyDensityClass(){
  const g=document.getElementById("videoList");
  g.classList.remove("compact","text-only");
  if(!isTvModeActive()){
    if(prefs.density==="compact")g.classList.add("compact");
    else if(prefs.density==="text")g.classList.add("text-only");
  }
}

function formatDuration(v){
  if(!v)return "";
  if(typeof v.duration==="string"&&v.duration.trim())return v.duration.trim();
  const sec=Number(v.duration_seconds||v.duration||0);
  if(!sec||sec<=0)return "";
  const h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=Math.floor(sec%60);
  return h>0?`${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`:`${m}:${String(s).padStart(2,"0")}`;
}

function persistLocalMaps(){
  localStorage.setItem(CAT_KEY,JSON.stringify(customCats));
  localStorage.setItem(CAT_LIST_KEY,JSON.stringify(customCatList));
  localStorage.setItem(CAT_ORD_KEY,JSON.stringify(customCatOrder));
  localStorage.setItem(DEL_CAT_KEY,JSON.stringify(deletedCats));
  localStorage.setItem(NAME_KEY,JSON.stringify(customNames));
  localStorage.setItem(ADD_KEY,JSON.stringify(addedChs));
  localStorage.setItem(DEL_KEY,JSON.stringify(deletedChs));
  localStorage.setItem(WATCH_KEY,JSON.stringify(watchedMap));
  localStorage.setItem(HIST_KEY,JSON.stringify(watchHistoryMap));
  localStorage.setItem(IGN_KEY,JSON.stringify(ignoredMap));
  localStorage.setItem(WL_KEY,JSON.stringify(watchLaterMap));
  localStorage.setItem(TOMB_KEY,JSON.stringify(tombstones));
}

function saveLocalAndQueueSync(){
  persistLocalMaps();
  if(getToken(false)){
    setPendingSync(true);
    clearTimeout(syncTimer);
    if(navigator.onLine)syncTimer=setTimeout(()=>syncAll(true),2200);
  }
}

function showToast(msg,undoFn){
  const el=document.getElementById("undoToast");
  document.getElementById("toastMsg").textContent=msg;
  undoAction=undoFn||null;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{el.classList.remove("show");undoAction=null;},4000);
}
function triggerUndo(){if(undoAction){undoAction();undoAction=null;}document.getElementById("undoToast").classList.remove("show");}

function getMergedChannels(){
  const map=new Map();
  csvChannels.forEach(c=>{if(!isDeleted(c.id,c.title))map.set(c.id,{...c,title:getChannelTitle(c.id,c.title)});});
  addedChs.forEach(c=>{if(!isDeleted(c.id,c.title))map.set(c.id,{...c,title:getChannelTitle(c.id,c.title)});});
  return Array.from(map.values());
}

function sortCategoriesList(catArr){
  const orderMap=new Map(customCatOrder.map((c,i)=>[c,i]));
  return catArr.slice().sort((a,b)=>{
    if(a==="Uncategorized")return 1;if(b==="Uncategorized")return -1;
    const ia=orderMap.has(a)?orderMap.get(a):9999,ib=orderMap.has(b)?orderMap.get(b):9999;
    return ia!==ib?ia-ib:a.localeCompare(b);
  });
}

function saveVideoToHistory(vidId,ts){
  const v=findVideoById(vidId);if(!v)return;
  watchHistoryMap[vidId]={id:v.id,title:v.title,channel:v.channel,channel_id:v.channel_id,link:v.link,thumb:v.thumb,published:v.published,duration:formatDuration(v),summary:v.summary||"",category:v.category||"",is_short:isShortVideo(v),watchedAt:ts};
}

function getWatchLaterList(){
  const liveMap=new Map(allVideos.map(v=>[v.id,v]));
  return Object.values(watchLaterMap).filter(i=>i&&i.id&&!isDeleted(i.channel_id,getChannelTitle(i.channel_id,i.channel)))
    .map(i=>{const l=liveMap.get(i.id);return l?{...i,...l,duration:formatDuration(l)||i.duration,savedAt:i.savedAt}:i;})
    .sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
}

function getWatchHistoryList(){
  const liveMap=new Map(allVideos.map(v=>[v.id,v])),combined=new Map();
  Object.values(watchHistoryMap).forEach(i=>{if(i&&i.id){const l=liveMap.get(i.id);combined.set(i.id,l?{...i,...l,duration:formatDuration(l)||i.duration,watchedAt:i.watchedAt}:i);}});
  Object.entries(watchedMap).forEach(([id,ts])=>{if(!combined.has(id)&&liveMap.has(id)){const l=liveMap.get(id);combined.set(id,{...l,duration:formatDuration(l),watchedAt:Number(ts)||0});}});
  return Array.from(combined.values()).filter(i=>!isDeleted(i.channel_id,getChannelTitle(i.channel_id,i.channel))).sort((a,b)=>(b.watchedAt||0)-(a.watchedAt||0));
}

const getActiveVideoPool=()=>onlyHistory?getWatchHistoryList():onlyWatchLater?getWatchLaterList():allVideos;

function resolveChannelByIdOrTitle(cid,cname){
  const merged=getMergedChannels(),low=(cname||"").toLowerCase();
  return merged.find(c=>c.id===cid||(low&&(c.title||"").toLowerCase()===low))||(cid?{id:cid,title:getChannelTitle(cid,cname)}:null);
}

function videoMatchesSelectedChannel(v){
  if(selectedChannel==="ALL")return true;
  const vTitle=getChannelTitle(v.channel_id,v.channel),target=getMergedChannels().find(c=>c.id===selectedChannel);
  if(!target)return v.channel_id===selectedChannel||vTitle.toLowerCase()===selectedChannel.toLowerCase();
  return v.channel_id===target.id||vTitle.toLowerCase()===(target.title||"").toLowerCase();
}

function getShortsForCurrentContext(){
  const q=document.getElementById("searchInput").value.toLowerCase();
  return getActiveVideoPool().filter(v=>{
    if(!isShortVideo(v))return false;
    const chTitle=getChannelTitle(v.channel_id,v.channel);
    if(isDeleted(v.channel_id,chTitle))return false;
    if(!onlyWatchLater&&!onlyHistory&&hideIgnored&&ignoredMap[v.id])return false;
    const cat=getCategory(v.channel_id,v.category);
    if(selectedTab!=="All"&&cat!==selectedTab)return false;
    if(!videoMatchesSelectedChannel(v))return false;
    if(!matchesTimeFilter(v))return false;
    if(q&&!v.title.toLowerCase().includes(q)&&!chTitle.toLowerCase().includes(q))return false;
    return true;
  });
}

function timeAgo(iso){
  if(!iso||iso==="NONE")return "";
  const diff=(Date.now()-new Date(iso).getTime())/1000;
  if(diff<3600)return Math.max(1,Math.floor(diff/60))+"m ago";
  if(diff<86400)return Math.floor(diff/3600)+"h ago";
  const d=Math.floor(diff/86400);
  if(d<30)return d+"d ago";
  if(d<365)return Math.floor(d/30)+"mo ago";
  return (d/365).toFixed(1).replace(/\.0$/,"")+"y ago";
}
const timeAgoSec=u=>u?timeAgo(new Date(u*1000).toISOString()):"";

function focusFirstIn(el){
  if(!isTvModeActive()||!el)return;
  setTimeout(()=>{const t=el.querySelector("button:not(:disabled),a[href],input,select,[tabindex='0']");if(t)t.focus({preventScroll:true});},40);
}

const openDrawer=()=>{lastTvFocusEl=document.activeElement;pushModalHistory();document.getElementById("drawerBackdrop").classList.add("open");const d=document.getElementById("sideDrawer");d.classList.add("open");focusFirstIn(d);};
const closeDrawer=()=>{document.getElementById("drawerBackdrop").classList.remove("open");document.getElementById("sideDrawer").classList.remove("open");if(isTvModeActive()&&lastTvFocusEl)lastTvFocusEl.focus({preventScroll:true});};
document.getElementById("openDrawerBtn").addEventListener("click",openDrawer);

(()=>{
  let sx=0,sy=0,track=false;
  document.addEventListener("touchstart",e=>{
    if(e.touches.length!==1)return;
    const x=e.touches[0].clientX;
    if(x<24&&!document.querySelector(".modal-bg.open")&&!document.getElementById("shortsPlayerModal").classList.contains("open")&&!document.getElementById("videoPreviewModal").classList.contains("open")){sx=x;sy=e.touches[0].clientY;track=true;}else track=false;
  },{passive:true});
  document.addEventListener("touchend",e=>{
    if(!track||!e.changedTouches.length)return;
    if(e.changedTouches[0].clientX-sx>55&&Math.abs(e.changedTouches[0].clientY-sy)<45)openDrawer();
    track=false;
  },{passive:true});
})();

function selectDrawerView(m){onlyWatchLater=m==="wl";onlyHistory=m==="hist";saveRememberedNav();closeDrawer();refreshUI();}
function selectCategoryFromNav(c){selectedTab=c;selectedChannel="ALL";saveRememberedNav();closeDrawer();refreshUI();}
function toggleHideWatched(){hideWatched=!hideWatched;prefs.hideWatched=hideWatched;savePrefs();refreshUI();}
function toggleHideIgnored(){hideIgnored=!hideIgnored;prefs.hideIgnored=hideIgnored;savePrefs();refreshUI();}

function setChannelCategory(cid,cat,skipRefresh=false){
  const clean=cat.trim();
  if(!clean||clean==="Uncategorized"){
    delete customCats[cid];delete videoCatMap[cid];
    csvChannels.forEach(c=>{if(c.id===cid)c.csvCat="";});
    addedChs.forEach(c=>{if(c.id===cid)c.csvCat="";});
  }else{
    delete deletedCats[clean];tombstones.restoredCat[clean]=Math.floor(Date.now()/1000);
    customCats[cid]=clean;
    if(!customCatList.includes(clean))customCatList.push(clean);
    if(!customCatOrder.includes(clean))customCatOrder.push(clean);
  }
  saveLocalAndQueueSync();
  if(!skipRefresh)refreshUI();
}

function saveRenamedChannel(){
  if(!editingChannel)return;
  const n=document.getElementById("renameChInput").value.trim();if(!n)return;
  customNames[editingChannel.id]=n;editingChannel.title=n;
  document.getElementById("pickerChannelName").textContent=n;
  csvChannels.forEach(c=>{if(c.id===editingChannel.id)c.title=n;});
  addedChs.forEach(c=>{if(c.id===editingChannel.id)c.title=n;});
  saveLocalAndQueueSync();refreshUI();
}

function markManyWatched(vids){
  if(!vids.length)return;
  const now=Math.floor(Date.now()/1000);
  vids.forEach(v=>{
    watchedMap[v.id]=now;saveVideoToHistory(v.id,now);
    delete ignoredMap[v.id];delete watchLaterMap[v.id];
    delete tombstones.unwatched[v.id];tombstones.unwl[v.id]=now;tombstones.unignored[v.id]=now;
  });
  saveLocalAndQueueSync();refreshUI();
}

function getUnwatchedInCurrentView(){
  const q=document.getElementById("searchInput").value.toLowerCase();
  return getActiveVideoPool().filter(v=>{
    const chTitle=getChannelTitle(v.channel_id,v.channel);
    if(isDeleted(v.channel_id,chTitle))return false;
    if(!onlyWatchLater&&!onlyHistory&&(watchedMap[v.id]||ignoredMap[v.id]))return false;
    const cat=getCategory(v.channel_id,v.category),isSh=isShortVideo(v);
    if((isSh&&!showShorts)||(!isSh&&!showVideos))return false;
    if(selectedTab!=="All"&&cat!==selectedTab)return false;
    if(!videoMatchesSelectedChannel(v))return false;
    if(!matchesTimeFilter(v))return false;
    if(q&&!v.title.toLowerCase().includes(q)&&!chTitle.toLowerCase().includes(q))return false;
    return true;
  });
}

function handleBulkActionBtn(){
  if(onlyHistory){clearWatchHistory();return;}
  const targets=getUnwatchedInCurrentView();
  if(!targets.length){alert("Is view me koi unwatched video nahi bacha hai.");return;}
  const chObj=selectedChannel!=="ALL"?getMergedChannels().find(c=>c.id===selectedChannel):null;
  const label=chObj?`"${chObj.title}"`:selectedTab==="All"?"All":`"${selectedTab}" category`;
  if(prefs.confirmMarkAll!==false&&!confirm(`${onlyWatchLater?"Watch Later • ":""}${label} ke ${targets.length} videos ko Watched mark karein?`))return;
  markManyWatched(targets);
}

function clearWatchHistory(){
  const h=getWatchHistoryList();
  if(!h.length){alert("Watch History pehle se khaali hai.");return;}
  if(!confirm(`Watch History ke ${h.length} videos clear karein?`))return;
  const now=Math.floor(Date.now()/1000);
  Object.keys(watchedMap).forEach(id=>{tombstones.unwatched[id]=now;});
  Object.keys(watchHistoryMap).forEach(id=>{tombstones.unwatched[id]=now;});
  watchHistoryMap={};watchedMap={};saveLocalAndQueueSync();refreshUI();
}

function getUnwatchedForChannel(cid,cname){
  const low=(cname||"").toLowerCase();
  return allVideos.filter(v=>{
    const t=getChannelTitle(v.channel_id,v.channel);
    if(isDeleted(v.channel_id,t)||watchedMap[v.id]||ignoredMap[v.id])return false;
    return v.channel_id===cid||(low&&t.toLowerCase()===low);
  });
}

function updateChannelMarkBtn(cid,cname){
  const btn=document.getElementById("markChReadBtn"),c=getUnwatchedForChannel(cid,cname).length;
  btn.disabled=c===0;btn.textContent=c>0?`✓ Mark All Watched (${c})`:"✓ All Watched";
}

function markChannelWatched(){
  if(!editingChannel)return;
  const t=getUnwatchedForChannel(editingChannel.id,editingChannel.title);if(!t.length)return;
  if(!confirm(`"${editingChannel.title}" ke ${t.length} videos ko Watched mark karein?`))return;
  markManyWatched(t);updateChannelMarkBtn(editingChannel.id,editingChannel.title);
}

function filterByChannel(cid,cname=""){
  const chObj=resolveChannelByIdOrTitle(cid,cname);
  selectedChannel=chObj?chObj.id:cid;
  if(selectedChannel!=="ALL"&&selectedTab!=="All"){
    const chCat=chObj?getCategory(chObj.id,chObj.csvCat):"";
    if(chCat&&chCat!==selectedTab)selectedTab="All";
  }
  saveRememberedNav();
  closeSummaryModal();closeVideoPreview();closeShortsPlayer();closePicker();closeManager();closeCatManager();closeDrawer();refreshUI();
}
const filterToEditingChannel=()=>{if(editingChannel)filterByChannel(editingChannel.id,editingChannel.title);};

function toggleWatchLater(vidId,viaSwipe=false){
  if(!vidId)return;
  const now=Math.floor(Date.now()/1000),was=Boolean(watchLaterMap[vidId]);
  if(was){
    delete watchLaterMap[vidId];tombstones.unwl[vidId]=now;
  }else{
    const v=findVideoById(vidId);if(!v)return;
    watchLaterMap[vidId]={id:v.id,title:v.title,channel:v.channel,channel_id:v.channel_id,link:v.link,thumb:v.thumb,published:v.published,duration:formatDuration(v),summary:v.summary||"",category:v.category||"",is_short:isShortVideo(v),savedAt:now};
    delete tombstones.unwl[vidId];
    if(watchedMap[vidId])tombstones.unwatched[vidId]=now;
    if(ignoredMap[vidId])tombstones.unignored[vidId]=now;
    delete watchedMap[vidId];delete watchHistoryMap[vidId];delete ignoredMap[vidId];
  }
  saveLocalAndQueueSync();refreshUI();
  if(viaSwipe)showToast(was?"Watch Later se hataya":"Watch Later me save hua",()=>toggleWatchLater(vidId,false));
}

function toggleWatched(vidId,forceTrue=false,viaSwipe=false){
  if(!vidId)return;
  const now=Math.floor(Date.now()/1000),was=Boolean(watchedMap[vidId]),prevWL=watchLaterMap[vidId]?{...watchLaterMap[vidId]}:null;
  if(forceTrue||!was){
    watchedMap[vidId]=now;saveVideoToHistory(vidId,now);delete tombstones.unwatched[vidId];
    if(ignoredMap[vidId])tombstones.unignored[vidId]=now;
    if(watchLaterMap[vidId])tombstones.unwl[vidId]=now;
    delete ignoredMap[vidId];delete watchLaterMap[vidId];
  }else{
    delete watchedMap[vidId];delete watchHistoryMap[vidId];tombstones.unwatched[vidId]=now;
  }
  saveLocalAndQueueSync();refreshUI();
  if(viaSwipe)showToast(was?"Unwatched kiya":"Watched mark hua",()=>{
    const t2=Math.floor(Date.now()/1000);
    if(was){watchedMap[vidId]=t2;saveVideoToHistory(vidId,t2);delete tombstones.unwatched[vidId];}
    else{delete watchedMap[vidId];delete watchHistoryMap[vidId];tombstones.unwatched[vidId]=t2;}
    if(prevWL){watchLaterMap[vidId]=prevWL;delete tombstones.unwl[vidId];}
    saveLocalAndQueueSync();refreshUI();
  });
}

function toggleIgnored(vidId,viaSwipe=false){
  if(!vidId)return;
  const now=Math.floor(Date.now()/1000),was=Boolean(ignoredMap[vidId]),prevWL=watchLaterMap[vidId]?{...watchLaterMap[vidId]}:null;
  if(!was){
    ignoredMap[vidId]=now;delete tombstones.unignored[vidId];
    if(watchedMap[vidId])tombstones.unwatched[vidId]=now;
    if(watchLaterMap[vidId])tombstones.unwl[vidId]=now;
    delete watchedMap[vidId];delete watchHistoryMap[vidId];delete watchLaterMap[vidId];
  }else{
    delete ignoredMap[vidId];tombstones.unignored[vidId]=now;
  }
  saveLocalAndQueueSync();refreshUI();
  if(viaSwipe)showToast(was?"Ignore hataya":"Video Ignored",()=>{
    const t2=Math.floor(Date.now()/1000);
    if(was){ignoredMap[vidId]=t2;delete tombstones.unignored[vidId];}
    else{delete ignoredMap[vidId];tombstones.unignored[vidId]=t2;}
    if(prevWL){watchLaterMap[vidId]=prevWL;delete tombstones.unwl[vidId];}
    saveLocalAndQueueSync();refreshUI();
  });
}

function runSwipeAction(t,vidId){if(!vidId||!t||t==="off")return;if(t==="wl")toggleWatchLater(vidId,true);else if(t==="ign")toggleIgnored(vidId,true);else if(t==="watch")toggleWatched(vidId,false,true);}

function refreshUI(){
  applyTvModeClass();updateOwnerModeUI();applyDensityClass();renderNavigationAndFilters();renderVideos();populateAddCatDropdown();
  if(document.getElementById("summaryModal").classList.contains("open"))updateSummaryModalButtons();
  if(document.getElementById("videoPreviewModal").classList.contains("open"))updateVideoPreviewControls();
  if(document.getElementById("shortsPlayerModal").classList.contains("open"))updateShortsPlayerButtons();
  if(document.getElementById("managerModal").classList.contains("open"))renderManagerList();
  if(document.getElementById("catManagerModal").classList.contains("open")){if(managedCategory)renderCatDetailView();else renderCatListView();}
  if(document.getElementById("settingsModal").classList.contains("open"))renderSettingsTab();
}

function getAllKnownCategories(){
  const set=new Set(["Islam","Tech","Study","News","Health","Travel","Finance","Movie Explain","Cooking","Sports","Gaming",...customCatList,...customCatOrder]);
  Object.values(customCats).forEach(c=>set.add(c));Object.values(videoCatMap).forEach(c=>set.add(c));
  getMergedChannels().forEach(ch=>{if(ch.csvCat&&ch.csvCat!=="Uncategorized")set.add(ch.csvCat);});
  return sortCategoriesList(Array.from(set).filter(c=>c&&c!=="Uncategorized"&&!deletedCats[c]));
}

function populateAddCatDropdown(){
  const sel=document.getElementById("addCatSelect");if(!sel)return;
  const prev=sel.value,cats=getAllKnownCategories();
  sel.innerHTML=`<option value="Uncategorized">Uncategorized</option>`+cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("")+`<option value="__NEW__">+ New Category...</option>`;
  if(prev&&Array.from(sel.options).some(o=>o.value===prev))sel.value=prev;
}

function renderNavigationAndFilters(){
  const q=document.getElementById("searchInput").value.toLowerCase(),pool=getActiveVideoPool(),isSpecial=onlyWatchLater||onlyHistory;
  const cats=new Set(),counts={All:0},merged=getMergedChannels(),byId=new Map(),byTitle=new Map(),chCounts=new Map();
  let shortsCnt=0;
  merged.forEach(c=>{byId.set(c.id,c);byTitle.set((c.title||"").toLowerCase(),c);chCounts.set(c.id,0);if(!isSpecial)cats.add(getCategory(c.id,c.csvCat));});
  if(!isSpecial)customCatList.forEach(c=>{if(!deletedCats[c])cats.add(c);});

  pool.forEach(v=>{
    const chTitle=getChannelTitle(v.channel_id,v.channel);if(isDeleted(v.channel_id,chTitle))return;
    const cat=getCategory(v.channel_id,v.category),isSh=isShortVideo(v);cats.add(cat);
    if(!matchesTimeFilter(v))return;
    if(!isSpecial&&isSh&&!(hideIgnored&&ignoredMap[v.id])&&(selectedTab==="All"||cat===selectedTab)&&videoMatchesSelectedChannel(v)){if(!hideWatched||!watchedMap[v.id])shortsCnt++;}
    if((isSh&&!showShorts)||(!isSh&&!showVideos))return;
    if(!isSpecial&&(watchedMap[v.id]||ignoredMap[v.id]))return;
    if(q&&!v.title.toLowerCase().includes(q)&&!chTitle.toLowerCase().includes(q))return;
    counts.All=(counts.All||0)+1;counts[cat]=(counts[cat]||0)+1;
    const chObj=byId.get(v.channel_id)||byTitle.get(chTitle.toLowerCase()),key=chObj?chObj.id:v.channel_id;
    if(key)chCounts.set(key,(chCounts.get(key)||0)+1);
  });
  if(!isSpecial)Object.values(customCats).forEach(c=>{if(!deletedCats[c])cats.add(c);});
  if(selectedTab!=="All")cats.add(selectedTab);

  const lBtn=document.getElementById("launchShortsBtn");
  if(lBtn){if(shortsCnt>0&&prefs.inAppShorts!==false){lBtn.style.display="inline-block";lBtn.textContent=`▶ Shorts (${shortsCnt})`;}else lBtn.style.display="none";}

  const sortedCats=["All",...sortCategoriesList(Array.from(cats).filter(c=>c&&c!=="Uncategorized"&&!deletedCats[c]))];
  if(cats.has("Uncategorized"))sortedCats.push("Uncategorized");

  const catSel=document.getElementById("categoryFilterSelect");
  catSel.innerHTML=sortedCats.map(c=>`<option value="${esc(c)}">${c==="All"?`All Categories (${counts.All||0})`:`${esc(c)} (${counts[c]||0})`}</option>`).join("");
  catSel.value=sortedCats.includes(selectedTab)?selectedTab:"All";

  const tvBar=document.getElementById("tvCatBar");
  if(tvBar){tvBar.innerHTML=sortedCats.map(c=>`<button class="tv-cat-pill ${c===selectedTab?'active':''}" data-tvcat="${esc(c)}">${esc(c)} (${counts[c]||0})</button>`).join("");}

  const chSel=document.getElementById("channelFilterSelect");
  let listToUse=selectedTab!=="All"?merged.filter(c=>getCategory(c.id,c.csvCat)===selectedTab):merged;
  if(isSpecial)listToUse=listToUse.filter(c=>(chCounts.get(c.id)||0)>0||c.id===selectedChannel);
  const sortedChs=listToUse.slice().sort((a,b)=>((chCounts.get(b.id)||0)-(chCounts.get(a.id)||0))||(a.title||"").localeCompare(b.title||""));
  chSel.innerHTML=`<option value="ALL">All Channels (${listToUse.length})</option>`+sortedChs.map(c=>`<option value="${esc(c.id)}">${esc(c.title)} (${chCounts.get(c.id)||0})</option>`).join("");
  chSel.value=Array.from(chSel.options).some(o=>o.value===selectedChannel)?selectedChannel:"ALL";

  const timeSel=document.getElementById("timeFilterSelect");
  if(timeSel)timeSel.value=selectedTimeFilter;

  const chObj=selectedChannel!=="ALL"?merged.find(c=>c.id===selectedChannel):null;
  document.getElementById("headerTitle").textContent=`${onlyWatchLater?"Watch Later • ":onlyHistory?"History • ":""}${chObj?chObj.title:selectedTab}`;
  document.getElementById("headerCountPill").textContent=chObj?(chCounts.get(chObj.id)||0):(counts[selectedTab]||0);

  const bulkBtn=document.getElementById("markAllViewBtn");
  bulkBtn.textContent=onlyHistory?"🗑 Clear History":"✓ Mark All";
  bulkBtn.className=onlyHistory?"toggle-btn clear-hist":"toggle-btn mark-all";

  document.getElementById("drawerChCount").textContent=merged.length;
  document.getElementById("drawerAllCnt").textContent=counts.All||0;
  document.getElementById("drawerWlCnt").textContent=getWatchLaterList().length;
  document.getElementById("drawerHistCnt").textContent=getWatchHistoryList().length;
  document.getElementById("navViewFeed").classList.toggle("active",!onlyWatchLater&&!onlyHistory);
  document.getElementById("navViewWL").classList.toggle("active",onlyWatchLater);
  document.getElementById("navViewHist").classList.toggle("active",onlyHistory);
  const hw=document.getElementById("drawerHideWatchedPill");hw.textContent=hideWatched?"ON":"OFF";hw.classList.toggle("on",hideWatched);
  const hi=document.getElementById("drawerHideIgnoredPill");hi.textContent=hideIgnored?"ON":"OFF";hi.classList.toggle("on",hideIgnored);

  document.getElementById("drawerCatList").innerHTML=sortedCats.map(c=>`<button class="nav-item ${c===selectedTab?'active':''}" data-dcat="${esc(c)}"><span class="nav-left"><span>📁</span><span class="nav-txt">${esc(c)}</span></span><span class="nav-cnt">${counts[c]||0}</span></button>`).join("");
}

document.getElementById("tvCatBar").addEventListener("click",e=>{const b=e.target.closest("[data-tvcat]");if(b){selectedTab=b.dataset.tvcat;selectedChannel="ALL";saveRememberedNav();refreshUI();}});
document.getElementById("drawerCatList").addEventListener("click",e=>{const b=e.target.closest("[data-dcat]");if(b)selectCategoryFromNav(b.dataset.dcat);});
document.getElementById("categoryFilterSelect").addEventListener("change",e=>{selectedTab=e.target.value;selectedChannel="ALL";saveRememberedNav();refreshUI();});
document.getElementById("channelFilterSelect").addEventListener("change",e=>{
  selectedChannel=e.target.value;
  if(selectedChannel!=="ALL"&&selectedTab!=="All"){const ch=getMergedChannels().find(c=>c.id===selectedChannel);if(ch&&getCategory(ch.id,ch.csvCat)!==selectedTab)selectedTab="All";}
  saveRememberedNav();refreshUI();
});
document.getElementById("timeFilterSelect").addEventListener("change",e=>{selectedTimeFilter=e.target.value;refreshUI();});

const getSwipeActionLabel=(t,r)=>t==="wl"?(r?"🕒 Watch Later":"Watch Later 🕒"):t==="ign"?(r?"✕ Ignore":"Ignore ✕"):t==="watch"?(r?"✓ Watched":"Watched ✓"):"";

function renderPrivateConnectPrompt(errMsg=""){
  const list=document.getElementById("videoList");
  list.innerHTML=`<div class="setup-card" style="grid-column:1/-1;">
    <h2>🔒 Private Feed Connect Karein</h2>
    <p>Aapka data private repository (<b>${esc(getDataRepo())}</b>) me safe hai. Is device par feed load karne ke liye ek baar apna Fine-grained GitHub Token save karein (sirf is browser me store hoga).</p>
    ${errMsg?`<div style="color:#ff7b89;font-size:12px;">⚠️ ${esc(errMsg)}</div>`:""}
    <div><label class="setup-lbl">Private Data Repository</label><input type="text" id="setupRepoInp" value="${esc(getDataRepo())}" placeholder="Ansaridata/yt-feeds-data" /></div>
    <div><label class="setup-lbl">GitHub Token (Contents + Actions: Read & Write)</label><input type="password" id="setupTokInp" placeholder="github_pat_..." /></div>
    <button class="save-btn" style="width:100%;padding:10px;" onclick="saveInitialPrivateConfig()">Connect & Load Feed</button>
  </div>`;
  if(isTvModeActive())setTimeout(()=>document.getElementById("setupTokInp")?.focus(),60);
}

function saveInitialPrivateConfig(){
  const r=(document.getElementById("setupRepoInp")?.value||"").trim(),t=(document.getElementById("setupTokInp")?.value||"").trim();
  if(r)localStorage.setItem(DATA_REPO_KEY,r);
  if(!t){alert("GitHub Token paste karein.");return;}
  localStorage.setItem(TOK_KEY,t);
  document.getElementById("videoList").innerHTML=`<div class="empty" style="grid-column:1/-1;">Private feed load ho raha hai...</div>`;
  loadFeedData();
}

function renderVideos(){
  if(!getToken(false)&&!allVideos.length){renderPrivateConnectPrompt();return;}
  const q=document.getElementById("searchInput").value.toLowerCase(),pool=getActiveVideoPool();
  const filtered=pool.filter(v=>{
    const chTitle=getChannelTitle(v.channel_id,v.channel);if(isDeleted(v.channel_id,chTitle))return false;
    const cat=getCategory(v.channel_id,v.category),isSh=isShortVideo(v);
    if((isSh&&!showShorts)||(!isSh&&!showVideos))return false;
    if(!onlyWatchLater&&!onlyHistory&&((hideWatched&&watchedMap[v.id])||(hideIgnored&&ignoredMap[v.id])))return false;
    if(selectedTab!=="All"&&cat!==selectedTab)return false;
    if(!videoMatchesSelectedChannel(v))return false;
    if(!matchesTimeFilter(v))return false;
    if(q&&!v.title.toLowerCase().includes(q)&&!chTitle.toLowerCase().includes(q))return false;
    return true;
  });
  const list=document.getElementById("videoList");
  if(!filtered.length){list.innerHTML=`<div class="empty" style="grid-column:1/-1;">${onlyHistory?"Watch History me koi video nahi hai.":onlyWatchLater?"Watch Later me koi video nahi hai.":"Koi video nahi mila."}</div>`;return;}

  if(isTvModeActive()){
    list.innerHTML=filtered.slice(0,120).map(v=>{
      const chTitle=getChannelTitle(v.channel_id,v.channel),cat=getCategory(v.channel_id,v.category),ok=cat!=="Uncategorized";
      const w=Boolean(watchedMap[v.id]),ign=Boolean(ignoredMap[v.id]),wl=Boolean(watchLaterMap[v.id]);
      const isSh=isShortVideo(v),dur=formatDuration(v);
      const badge=ign?'<span class="w-badge ign">Ignored</span>':w?'<span class="w-badge">Watched</span>':wl?'<span class="w-badge wl">Watch Later</span>':'';
      const shTag=isSh?'<span class="short-tag">SHORTS</span>':'';
      const durTag=dur?`<span class="dur-badge">${esc(dur)}</span>`:"";
      const timeInfo=onlyHistory&&v.watchedAt?`Watched ${timeAgoSec(v.watchedAt)}`:timeAgo(v.published);
      return `<div class="tv-tile ${w?'watched':''} ${ign?'ignored':''}" tabindex="0" role="button" data-tvvid="${esc(v.id)}" data-isshort="${isSh?'1':'0'}">
        <div class="tv-tile-thumb"><img src="${esc(v.thumb)}" loading="lazy" alt="" />${shTag}${badge}${durTag}</div>
        <div class="tv-tile-body">
          <div class="tv-tile-title">${esc(v.title)}</div>
          <div class="tv-tile-meta">${esc(chTitle)} • ${timeInfo}</div>
          ${ok?`<span class="tv-tile-cat">${esc(cat)}</span>`:''}
        </div>
      </div>`;
    }).join("");
    return;
  }

  const rLbl=getSwipeActionLabel(prefs.swipeRight||"wl",true),lLbl=getSwipeActionLabel(prefs.swipeLeft||"ign",false);
  list.innerHTML=filtered.slice(0,150).map(v=>{
    const chTitle=getChannelTitle(v.channel_id,v.channel),cat=getCategory(v.channel_id,v.category),ok=cat!=="Uncategorized";
    const w=Boolean(watchedMap[v.id]),ign=Boolean(ignoredMap[v.id]),wl=Boolean(watchLaterMap[v.id]),hasAi=Boolean(aiSummaryCache[v.id]);
    const isSh=isShortVideo(v),dur=formatDuration(v);
    const badge=ign?'<span class="w-badge ign">Ignored</span>':w?'<span class="w-badge">Watched</span>':wl?'<span class="w-badge wl">Watch Later</span>':'';
    const shTag=isSh?'<span class="short-tag">SHORTS</span>':'';
    const durTag=dur?`<span class="dur-badge">${esc(dur)}</span>`:"";
    const inlineDurTag=dur&&prefs.density==="text"?`<span class="inline-dur">${esc(dur)}</span>`:"";
    const timeInfo=onlyHistory&&v.watchedAt?`Watched ${timeAgoSec(v.watchedAt)}`:timeAgo(v.published);
    return `<div class="swipe-wrap" data-svid="${esc(v.id)}">
      <div class="swipe-bg"><span class="swipe-pill">${rLbl}</span><span class="swipe-pill">${lLbl}</span></div>
      <div class="card ${w?'watched':''} ${ign?'ignored':''} ${onlyHistory?'in-history':''}">
        <a class="thumb-wrap" data-vid="${esc(v.id)}" data-isshort="${isSh?'1':'0'}" href="${esc(v.link)}" target="_blank" rel="noopener"><img src="${esc(v.thumb)}" loading="lazy" alt="" />${shTag}${badge}${durTag}</a>
        <div class="info">
          <a class="title" data-vid="${esc(v.id)}" data-isshort="${isSh?'1':'0'}" href="${esc(v.link)}" target="_blank" rel="noopener">${esc(v.title)}${inlineDurTag}</a>
          <span class="sub"><span class="ch-link" data-cid="${esc(v.channel_id)}" data-cname="${esc(chTitle)}" title="Is channel ke saare videos dekhein">${esc(chTitle)}</span> • ${timeInfo}${dur&&prefs.density!=='text'?' • '+esc(dur):''}</span>
          <div class="card-acts">
            <button class="sum-btn ${hasAi?'ready':''}" data-sumvid="${esc(v.id)}" title="English + Roman Urdu Summary">✨ Summary</button>
            <button class="ign-btn ${ign?'done':''}" data-ivid="${esc(v.id)}" title="Ignore video">✕</button>
            <button class="wl-btn ${wl?'done':''}" data-wlvid="${esc(v.id)}" title="Watch Later">🕒</button>
            <button class="cat-chip ${ok?'assigned':''}" data-cid="${esc(v.channel_id)}" data-cname="${esc(chTitle)}">${ok?esc(cat):'+ Cat'}</button>
          </div>
        </div>
      </div>
    </div>`;
  }).join("");
}

// Feed Card Horizontal Swipe (Phone)
(()=>{
  const el=document.getElementById("videoList");
  let wrap=null,card=null,bg=null,sx=0,sy=0,dx=0,locked=false,horiz=false;
  el.addEventListener("touchstart",e=>{
    if(isTvModeActive()||e.touches.length!==1)return;
    const w=e.target.closest(".swipe-wrap");if(!w)return;
    wrap=w;card=w.querySelector(".card");bg=w.querySelector(".swipe-bg");
    sx=e.touches[0].clientX;sy=e.touches[0].clientY;dx=0;locked=false;horiz=false;
    if(card)card.style.transition="none";
  },{passive:true});
  el.addEventListener("touchmove",e=>{
    if(!card||e.touches.length!==1)return;
    const cx=e.touches[0].clientX-sx,cy=e.touches[0].clientY-sy;
    if(!locked){if(Math.abs(cy)>10&&Math.abs(cy)>Math.abs(cx)){locked=true;horiz=false;return;}if(Math.abs(cx)>12){locked=true;horiz=true;}else return;}
    if(!horiz)return;
    const rA=prefs.swipeRight||"wl",lA=prefs.swipeLeft||"ign";
    if((cx>0&&rA==="off")||(cx<0&&lA==="off"))return;
    e.preventDefault();dx=Math.max(-135,Math.min(135,cx));card.style.transform=`translateX(${dx}px)`;
    if(bg){bg.classList.toggle("right-act",dx>15&&rA!=="off");bg.classList.toggle("left-act",dx<-15&&lA!=="off");}
  },{passive:false});
  const end=()=>{
    if(!card)return;
    const vidId=wrap?wrap.dataset.svid:"",cRef=card,bRef=bg,fDx=dx,rA=prefs.swipeRight||"wl",lA=prefs.swipeLeft||"ign";
    cRef.style.transition="transform .2s ease";
    if(horiz&&Math.abs(fDx)>15){justSwiped=true;setTimeout(()=>{justSwiped=false;},280);}
    if(horiz&&fDx>=85&&vidId&&rA!=="off"){cRef.style.transform="translateX(100%)";setTimeout(()=>runSwipeAction(rA,vidId),140);}
    else if(horiz&&fDx<=-85&&vidId&&lA!=="off"){cRef.style.transform="translateX(-100%)";setTimeout(()=>runSwipeAction(lA,vidId),140);}
    else{cRef.style.transform="translateX(0)";if(bRef)setTimeout(()=>bRef.classList.remove("right-act","left-act"),200);}
    wrap=null;card=null;bg=null;dx=0;locked=false;horiz=false;
  };
  el.addEventListener("touchend",end);el.addEventListener("touchcancel",end);
})();

function launchTvVideo(vidId,isShort){
  const v=findVideoById(vidId);if(!v)return;
  if((prefs.tvPlayerMode||"fullscreen")==="external"){
    const ytId=extractYtId(v);
    const targetUrl=v.link||(isShort?`https://www.youtube.com/shorts/${ytId}`:`https://www.youtube.com/watch?v=${ytId}`);
    if(prefs.autoWatchOnOpen!==false&&!watchedMap[v.id]){const now=Math.floor(Date.now()/1000);watchedMap[v.id]=now;saveVideoToHistory(v.id,now);delete watchLaterMap[v.id];delete tombstones.unwatched[v.id];tombstones.unwl[v.id]=now;saveLocalAndQueueSync();refreshUI();}
    if(/MyFeedTV/i.test(navigator.userAgent||""))window.location.href=targetUrl;
    else if(!window.open(targetUrl,"_blank","noopener"))window.location.href=targetUrl;
    return;
  }
  if(isShort&&prefs.inAppShorts!==false)openShortsPlayer(vidId);
  else openVideoPreview(vidId,true);
}

document.getElementById("videoList").addEventListener("click",e=>{
  if(justSwiped){e.preventDefault();return;}
  if(tvHoldTriggered){tvHoldTriggered=false;e.preventDefault();return;}
  const tile=e.target.closest(".tv-tile");
  if(tile){
    lastTvFocusEl=tile;
    launchTvVideo(tile.dataset.tvvid,tile.dataset.isshort==="1");
    return;
  }
  const sum=e.target.closest("[data-sumvid]");if(sum){openSummaryModal(sum.dataset.sumvid);return;}
  const chip=e.target.closest(".cat-chip");if(chip){openPicker(chip.dataset.cid,chip.dataset.cname);return;}
  const chLink=e.target.closest(".ch-link");if(chLink){filterByChannel(chLink.dataset.cid,chLink.dataset.cname);return;}
  const iBtn=e.target.closest("[data-ivid]");if(iBtn){toggleIgnored(iBtn.dataset.ivid,false);return;}
  const wlBtn=e.target.closest("[data-wlvid]");if(wlBtn){toggleWatchLater(wlBtn.dataset.wlvid,false);return;}
  const link=e.target.closest("a[data-vid]");
  if(link){
    if(link.dataset.isshort==="1"&&prefs.inAppShorts!==false){e.preventDefault();openShortsPlayer(link.dataset.vid);return;}
    if(prefs.inAppVideoPreview!==false){e.preventDefault();openVideoPreview(link.dataset.vid,false);return;}
    if(prefs.autoWatchOnOpen!==false)toggleWatched(link.dataset.vid,true);
  }
});

// TV REMOTE D-PAD NAVIGATION & BACK HANDLER
function getActiveFocusScope(){
  for(const id of ["updateChoiceModal","pickerModal","summaryModal","shortsPlayerModal","videoPreviewModal","catManagerModal","settingsModal","managerModal","sideDrawer"]){
    const el=document.getElementById(id);if(el&&el.classList.contains("open"))return el;
  }
  return document.body;
}

function moveTvFocus(dir){
  const scope=getActiveFocusScope();
  const all=Array.from(scope.querySelectorAll("button:not(:disabled),a[href],input:not([type='hidden']),select,[tabindex='0']")).filter(el=>{
    const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=="hidden";
  });
  if(!all.length)return;
  const cur=document.activeElement;
  if(!cur||!scope.contains(cur)||!all.includes(cur)){
    const first=scope.querySelector(".tv-tile")||all[0];
    first.focus({preventScroll:true});first.scrollIntoView({block:"center",inline:"center",behavior:"smooth"});return;
  }
  const cr=cur.getBoundingClientRect(),cx=cr.left+cr.width/2,cy=cr.top+cr.height/2;
  let best=null,bestScore=Infinity;
  for(const el of all){
    if(el===cur)continue;
    const r=el.getBoundingClientRect(),dx=(r.left+r.width/2)-cx,dy=(r.top+r.height/2)-cy;
    if((dir==="ArrowRight"&&dx<=6)||(dir==="ArrowLeft"&&dx>=-6)||(dir==="ArrowDown"&&dy<=6)||(dir==="ArrowUp"&&dy>=-6))continue;
    const primary=(dir==="ArrowLeft"||dir==="ArrowRight")?Math.abs(dx):Math.abs(dy);
    const secondary=(dir==="ArrowLeft"||dir==="ArrowRight")?Math.abs(dy):Math.abs(dx);
    const score=primary+secondary*2.6;
    if(score<bestScore){bestScore=score;best=el;}
  }
  if(best){best.focus({preventScroll:true});best.scrollIntoView({block:"center",inline:"center",behavior:"smooth"});}
}

window.handleTvBack=function(){
  if(document.fullscreenElement){document.exitFullscreen().catch(()=>{});return true;}
  if(document.getElementById("updateChoiceModal").classList.contains("open")){closeUpdateChoiceModal();return true;}
  if(document.getElementById("pickerModal").classList.contains("open")){closePicker();return true;}
  if(document.getElementById("summaryModal").classList.contains("open")){closeSummaryModal();return true;}
  if(document.getElementById("shortsPlayerModal").classList.contains("open")){closeShortsPlayer();return true;}
  if(document.getElementById("videoPreviewModal").classList.contains("open")){closeVideoPreview();return true;}
  if(document.getElementById("catManagerModal").classList.contains("open")){if(managedCategory){showCatListView();return true;}closeCatManager();return true;}
  if(document.getElementById("settingsModal").classList.contains("open")){closeSettingsModal();return true;}
  if(document.getElementById("managerModal").classList.contains("open")){closeManager();return true;}
  if(document.getElementById("sideDrawer").classList.contains("open")){closeDrawer();return true;}
  if(onlyWatchLater||onlyHistory||selectedChannel!=="ALL"||selectedTab!=="All"||selectedTimeFilter!=="ALL"){onlyWatchLater=false;onlyHistory=false;selectedChannel="ALL";selectedTab="All";selectedTimeFilter="ALL";saveRememberedNav();refreshUI();return true;}
  return false;
};

document.addEventListener("keydown",e=>{
  const tag=(document.activeElement?.tagName||"").toLowerCase(),inInput=(tag==="input"||tag==="textarea");
  if(e.key==="Escape"||(e.key==="Backspace"&&!inInput)){if(window.handleTvBack()){e.preventDefault();return;}}
  if(document.getElementById("shortsPlayerModal").classList.contains("open")){
    if(e.key==="ArrowDown"){e.preventDefault();stepShort(1);return;}
    if(e.key==="ArrowUp"){e.preventDefault();stepShort(-1);return;}
    if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();moveTvFocus(e.key);return;}
  }
  if(!isTvModeActive())return;
  if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key)){
    if(inInput&&(e.key==="ArrowLeft"||e.key==="ArrowRight"))return;
    if(tag==="select"&&(e.key==="ArrowUp"||e.key==="ArrowDown"))return;
    e.preventDefault();moveTvFocus(e.key);
  }else if(e.key==="Enter"||e.key===" "){
    const tile=document.activeElement?.closest(".tv-tile");
    if(tile&&!e.repeat){
      e.preventDefault();
      tvHoldTriggered=false;clearTimeout(tvHoldTimer);
      tvHoldTimer=setTimeout(()=>{tvHoldTriggered=true;lastTvFocusEl=tile;openSummaryModal(tile.dataset.tvvid);},650);
    }
  }else if((e.key==="ContextMenu"||e.key==="Info"||e.key==="s"||e.key==="S")&&!inInput){
    const tile=document.activeElement?.closest(".tv-tile");
    if(tile){e.preventDefault();lastTvFocusEl=tile;openSummaryModal(tile.dataset.tvvid);}
  }
});

document.addEventListener("keyup",e=>{
  if(!isTvModeActive())return;
  if(e.key==="Enter"||e.key===" "){
    clearTimeout(tvHoldTimer);
    const tile=document.activeElement?.closest(".tv-tile");
    if(tile){
      e.preventDefault();
      if(tvHoldTriggered){tvHoldTriggered=false;return;}
      lastTvFocusEl=tile;
      launchTvVideo(tile.dataset.tvvid,tile.dataset.isshort==="1");
    }
  }
});

// VIDEO SUMMARY MODAL
async function getCandidateModels(key){
  const saved=(localStorage.getItem(GEM_MODEL_KEY)||"").trim();
  const preferred=["gemini-3.5-flash-lite","gemini-3.5-flash","gemini-3-flash-preview","gemini-3.0-flash","gemini-2.5-flash-lite","gemini-flash-latest"];
  const list=[];if(saved&&saved!=="gemini-2.5-flash")list.push(saved);
  try{
    const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
    if(res.ok){
      const avail=((await res.json()).models||[]).filter(m=>Array.isArray(m.supportedGenerationMethods)&&m.supportedGenerationMethods.includes("generateContent")).map(m=>String(m.name||"").replace(/^models\//,"")).filter(m=>!/image|audio|tts|embedding|aqa|robotics|computer-use|vision/i.test(m));
      preferred.forEach(p=>{if(avail.includes(p)&&!list.includes(p))list.push(p);});
      avail.filter(m=>/gemini-3|flash-lite|flash/i.test(m)&&m!=="gemini-2.5-flash").sort((a,b)=>b.localeCompare(a)).forEach(m=>{if(!list.includes(m))list.push(m);});
    }
  }catch(_){}
  preferred.forEach(p=>{if(!list.includes(p))list.push(p);});
  return list.slice(0,6);
}

function openSummaryModal(vidId){
  const v=findVideoById(vidId);if(!v)return;
  summaryVideoId=v.id;summaryErrorMsg="";
  const ytId=extractYtId(v),chTitle=getChannelTitle(v.channel_id,v.channel),dur=formatDuration(v);
  document.getElementById("sumVidTitle").textContent=v.title;
  document.getElementById("sumVidMeta").innerHTML=`<span>${esc(chTitle)}</span>${dur?`<span>• ⏱ ${esc(dur)}</span>`:""}<span>• ${esc(timeAgo(v.published))}</span>`;
  document.getElementById("sumExtLink").href=v.link||`https://www.youtube.com/watch?v=${ytId}`;
  document.getElementById("sumPlayBtn").onclick=()=>{closeSummaryModal();if(isTvModeActive())launchTvVideo(v.id,isShortVideo(v));else if(isShortVideo(v)&&prefs.inAppShorts!==false)openShortsPlayer(v.id);else openVideoPreview(v.id,false);};
  document.getElementById("sumWatchBtn").onclick=()=>toggleWatched(v.id,false);
  document.getElementById("sumWlBtn").onclick=()=>toggleWatchLater(v.id,false);
  const hasKey=Boolean(getGeminiKey()),hasCached=Boolean(aiSummaryCache[v.id]);
  activeSummaryLang=(hasKey||hasCached)?(activeSummaryLang==="desc"?"en":activeSummaryLang):"desc";
  pushModalHistory();
  const modal=document.getElementById("summaryModal");modal.classList.add("open");
  updateSummaryModalButtons();switchSummaryLang(activeSummaryLang);focusFirstIn(modal);
  if(hasKey&&!hasCached)generateAISummary(false);
}

function closeSummaryModal(){document.getElementById("summaryModal").classList.remove("open");summaryVideoId=null;summaryErrorMsg="";if(isTvModeActive()&&lastTvFocusEl)lastTvFocusEl.focus({preventScroll:true});}

function updateSummaryModalButtons(){
  if(!summaryVideoId)return;
  const w=Boolean(watchedMap[summaryVideoId]);
  document.getElementById("sumWatchBtn").classList.toggle("done",w);
  document.getElementById("sumWatchBtn").textContent=w?"✓ Watched":"✓ Mark Watched";
  document.getElementById("sumWlBtn").classList.toggle("done",Boolean(watchLaterMap[summaryVideoId]));
  document.getElementById("sumRegenBtn").style.display=getGeminiKey()?"inline-block":"none";
  document.getElementById("sumApiKeySetup").style.display=getGeminiKey()?"none":"flex";
}

function switchSummaryLang(lang){activeSummaryLang=lang;document.querySelectorAll("#sumLangTabs .set-tab").forEach(b=>b.classList.toggle("active",b.dataset.slang===lang));renderSummaryContent();}

function renderSummaryContent(){
  const box=document.getElementById("sumContentBox");if(!summaryVideoId||!box)return;
  const v=findVideoById(summaryVideoId);if(!v)return;
  if(activeSummaryLang==="desc"){box.innerHTML=v.summary?esc(v.summary):`<span style="color:var(--muted);">Is video ka description abhi feed me nahi hai. Upar ↻ dabakar latest feed update karein.</span>`;return;}
  const cached=aiSummaryCache[v.id];
  if(cached){const items=activeSummaryLang==="ur"?cached.ur:cached.en;box.innerHTML=Array.isArray(items)&&items.length?`<ul class="sum-bullets">${items.map(pt=>`<li>${esc(pt)}</li>`).join("")}</ul>`:esc(String(items||"Summary unavailable."));return;}
  if(!getGeminiKey()){box.innerHTML=`<div>English aur Roman Urdu AI summary ke liye neeche free <b>Gemini API Key</b> save karein.<br><br><span style="color:var(--muted);">Abhi ke liye <b>Description</b> tab padh sakte hain.</span></div>`;return;}
  if(summaryLoadingId===v.id){box.innerHTML=`<span style="color:#3b82f6;">✨ AI Summary (English + Roman Urdu) ban rahi hai...</span>`;return;}
  if(summaryErrorMsg){box.innerHTML=`<div style="display:flex;flex-direction:column;gap:8px;"><span style="color:#ef4444;">Summary generate nahi ho payi: ${esc(summaryErrorMsg)}</span><button class="hdr-btn ok" style="align-self:flex-start;" onclick="generateAISummary(true)">↻ Dubara Try Karein</button></div>`;return;}
  box.innerHTML=`<button class="hdr-btn primary" onclick="generateAISummary(true)">✨ Summary Banayein</button>`;
}

function saveGeminiKeyFromSummary(){
  const inp=document.getElementById("sumKeyInput"),key=(inp?inp.value:"").trim();if(!key)return;
  localStorage.setItem(GEM_KEY,key);localStorage.removeItem(GEM_MODEL_KEY);inp.value="";
  updateSummaryModalButtons();switchSummaryLang("en");generateAISummary(true);
}

async function callGeminiGenerate(key,model,prompt,useJsonMime=true){
  const cfg={temperature:0.3};if(useJsonMime)cfg.responseMimeType="application/json";
  const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:cfg})
  });
  if(!res.ok){const d=await res.json().catch(()=>({}));const e=new Error(d.error?.message||("API "+res.status));e.status=res.status;throw e;}
  return res.json();
}

async function generateAISummary(forceRegen=false){
  if(!summaryVideoId)return;
  const key=getGeminiKey();if(!key)return;
  const v=findVideoById(summaryVideoId);if(!v)return;
  if(!forceRegen&&aiSummaryCache[v.id]){renderSummaryContent();return;}
  const targetId=v.id,regenBtn=document.getElementById("sumRegenBtn");
  summaryLoadingId=targetId;summaryErrorMsg="";regenBtn.disabled=true;renderSummaryContent();
  const prompt=`Summarize this YouTube video before the user watches it.\nTitle: ${v.title}\nChannel: ${getChannelTitle(v.channel_id,v.channel)}\nDuration: ${formatDuration(v)||"Unknown"}\nDescription: ${v.summary||"Not provided (give a concise topic overview strictly from title and channel, and briefly note it is based on title)."}\n\nReturn ONLY valid JSON: {"en":["...","...","..."],"ur":["...","...","..."]}\nRules:\n- "en": 3 to 4 crisp English bullet points.\n- "ur": 3 to 4 natural conversational Roman Urdu bullet points (Latin script only).`;
  try{
    const candidates=await getCandidateModels(key);let data=null,lastErr=null,tried=new Set();
    for(let i=0;i<candidates.length;i++){
      const model=candidates[i];if(tried.has(model))continue;tried.add(model);
      try{data=await callGeminiGenerate(key,model,prompt,true);localStorage.setItem(GEM_MODEL_KEY,model);break;}
      catch(err){
        lastErr=err;
        const rec=String(err.message||"").match(/models\/([a-zA-Z0-9._-]+)/g);
        if(rec)rec.forEach(tok=>{const nm=tok.replace(/^models\//,"");if(nm&&nm!==model&&!tried.has(nm)&&!candidates.includes(nm))candidates.splice(i+1,0,nm);});
        if(err.status===400&&/json|mime/i.test(err.message||"")){try{data=await callGeminiGenerate(key,model,prompt,false);localStorage.setItem(GEM_MODEL_KEY,model);break;}catch(e2){lastErr=e2;}}
        if(err.status===401||/API key not valid/i.test(err.message||""))break;
      }
    }
    if(!data)throw lastErr||new Error("Koi working Gemini model nahi mila.");
    const raw=(((data.candidates||[])[0]||{}).content||{}).parts?.[0]?.text||"";
    const cleaned=raw.replace(/^```(?:json)?\s*|\s*```$/gi,"").trim(),jm=cleaned.match(/\{[\s\S]*\}/);
    const parsed=JSON.parse(jm?jm[0]:cleaned);
    aiSummaryCache[targetId]={en:Array.isArray(parsed.en)?parsed.en:[String(parsed.en||"")],ur:Array.isArray(parsed.ur)?parsed.ur:[String(parsed.ur||"")],at:Date.now()};
    const ks=Object.keys(aiSummaryCache);
    if(ks.length>250)ks.sort((a,b)=>(aiSummaryCache[b].at||0)-(aiSummaryCache[a].at||0)).slice(250).forEach(k=>delete aiSummaryCache[k]);
    localStorage.setItem(SUM_CACHE_KEY,JSON.stringify(aiSummaryCache));summaryErrorMsg="";
  }catch(err){summaryErrorMsg=err.message||"Unknown error";}
  finally{if(summaryLoadingId===targetId)summaryLoadingId=null;regenBtn.disabled=false;if(summaryVideoId===targetId)renderSummaryContent();renderVideos();}
}

// IN-APP VIDEO PREVIEW & TV DIRECT FULLSCREEN PLAYER
function requestPreviewFullscreen(){
  const el=document.getElementById("vidPrevIframe")||document.getElementById("vidPrevBox");
  if(el.requestFullscreen)el.requestFullscreen().catch(()=>{});
  else if(el.webkitRequestFullscreen)el.webkitRequestFullscreen();
}

function setDirectFullscreenLayout(on){
  const modal=document.getElementById("videoPreviewModal");
  const sheet=modal.querySelector(".vid-sheet");
  const hdr=sheet.querySelector(".sheet-hdr");
  const meta=sheet.querySelector(".vid-meta");
  const box=document.getElementById("vidPrevBox");
  if(on){
    modal.style.padding="0";modal.style.background="#000";
    sheet.style.maxWidth="100vw";sheet.style.width="100vw";sheet.style.height="100vh";sheet.style.maxHeight="100vh";sheet.style.borderRadius="0";sheet.style.border="none";sheet.style.padding="0";sheet.style.background="#000";
    if(hdr)hdr.style.display="none";
    if(meta)meta.style.display="none";
    box.style.width="100vw";box.style.height="100vh";box.style.aspectRatio="auto";
  }else{
    modal.style.padding="";modal.style.background="";
    sheet.style.maxWidth="";sheet.style.width="";sheet.style.height="";sheet.style.maxHeight="";sheet.style.borderRadius="";sheet.style.border="";sheet.style.padding="";sheet.style.background="";
    if(hdr)hdr.style.display="";
    if(meta)meta.style.display="";
    box.style.width="";box.style.height="";box.style.aspectRatio="";
  }
}

function openVideoPreview(vidId,directFull=false){
  const v=findVideoById(vidId);if(!v)return;
  previewingVideoId=v.id;
  const ytId=extractYtId(v),chTitle=getChannelTitle(v.channel_id,v.channel),dur=formatDuration(v);
  document.getElementById("vidPrevHdrCh").textContent=chTitle;
  document.getElementById("vidPrevTitle").textContent=v.title;
  document.getElementById("vidPrevTime").textContent=`${timeAgo(v.published)}${dur?" • "+dur:""}`;
  document.getElementById("vidPrevExtLink").href=v.link||`https://www.youtube.com/watch?v=${ytId}`;
  document.getElementById("vidPrevSumBtn").onclick=()=>openSummaryModal(v.id);
  const chBtn=document.getElementById("vidPrevChBtn");chBtn.textContent=chTitle;chBtn.onclick=()=>filterByChannel(v.channel_id,chTitle);
  document.getElementById("vidPrevCatBtn").onclick=()=>openPicker(v.channel_id,chTitle);
  document.getElementById("vidPrevWatchBtn").onclick=()=>toggleWatched(v.id,false);
  document.getElementById("vidPrevWlBtn").onclick=()=>toggleWatchLater(v.id,false);
  document.getElementById("vidPrevIgnBtn").onclick=()=>toggleIgnored(v.id,false);

  const iframe=document.getElementById("vidPrevIframe");
  iframe.src=`https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=1&mute=0&playsinline=1&rel=0&fs=1`;
  setDirectFullscreenLayout(directFull);
  pushModalHistory();
  document.getElementById("videoPreviewModal").classList.add("open");
  if(prefs.autoWatchOnOpen!==false&&!watchedMap[v.id]){const now=Math.floor(Date.now()/1000);watchedMap[v.id]=now;saveVideoToHistory(v.id,now);delete watchLaterMap[v.id];delete tombstones.unwatched[v.id];tombstones.unwl[v.id]=now;saveLocalAndQueueSync();}
  updateVideoPreviewControls();
  if(directFull){
    iframe.focus({preventScroll:true});
    requestPreviewFullscreen();
  }else if(isTvModeActive()){
    setTimeout(()=>document.getElementById("vidPrevFullBtn")?.focus({preventScroll:true}),50);
  }
}

function updateVideoPreviewControls(){
  if(!previewingVideoId)return;
  const v=findVideoById(previewingVideoId);if(!v)return;
  const cat=getCategory(v.channel_id,v.category),cBtn=document.getElementById("vidPrevCatBtn");
  cBtn.textContent=cat!=="Uncategorized"?cat:"+ Cat";cBtn.classList.toggle("assigned",cat!=="Uncategorized");
  document.getElementById("vidPrevWatchBtn").classList.toggle("done",Boolean(watchedMap[v.id]));
  document.getElementById("vidPrevWlBtn").classList.toggle("done",Boolean(watchLaterMap[v.id]));
  document.getElementById("vidPrevIgnBtn").classList.toggle("done",Boolean(ignoredMap[v.id]));
}

function closeVideoPreview(){
  const m=document.getElementById("videoPreviewModal");if(!m.classList.contains("open"))return;
  if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
  setDirectFullscreenLayout(false);
  m.classList.remove("open");document.getElementById("vidPrevIframe").src="about:blank";previewingVideoId=null;refreshUI();
  if(isTvModeActive())setTimeout(()=>{const t=lastTvFocusEl&&document.body.contains(lastTvFocusEl)?lastTvFocusEl:document.querySelector(".tv-tile");if(t)t.focus({preventScroll:true});},50);
}

// FULL-SCREEN SHORTS PLAYER
function openShortsPlayer(startVidId=null){
  let list=getShortsForCurrentContext();
  if(!onlyWatchLater&&!onlyHistory&&hideWatched){const u=list.filter(v=>!watchedMap[v.id]||v.id===startVidId);if(u.length)list=u;}
  if(!list.length){alert("Is filter me koi Shorts nahi mila.");return;}
  shortsQueue=list;const idx=startVidId?shortsQueue.findIndex(v=>v.id===startVidId):0;shortsIndex=idx>=0?idx:0;
  pushModalHistory();
  document.getElementById("shortsPlayerModal").classList.add("open");loadCurrentShort();
  if(isTvModeActive())setTimeout(()=>document.getElementById("shNextBtn")?.focus({preventScroll:true}),60);
}

function closeShortsPlayer(){
  const m=document.getElementById("shortsPlayerModal");if(!m.classList.contains("open"))return;
  m.classList.remove("open");document.getElementById("shortsIframe").src="about:blank";clearTimeout(unlockTimer);refreshUI();
  if(isTvModeActive())setTimeout(()=>{const t=lastTvFocusEl&&document.body.contains(lastTvFocusEl)?lastTvFocusEl:document.querySelector(".tv-tile");if(t)t.focus({preventScroll:true});},50);
}

function unlockShortsTouch(ms=5000){
  const s=document.getElementById("shortsTouchShield"),b=document.getElementById("shortsUnlockBtn");
  s.classList.add("unlocked");b.textContent="🎛 Active (5s)";clearTimeout(unlockTimer);
  unlockTimer=setTimeout(()=>{s.classList.remove("unlocked");b.textContent="🎛 Controls";},ms);
}

function loadCurrentShort(){
  const v=shortsQueue[shortsIndex];if(!v)return;
  document.getElementById("shortsTouchShield").classList.remove("unlocked");
  document.getElementById("shortsUnlockBtn").textContent="🎛 Controls";clearTimeout(unlockTimer);
  const ytId=extractYtId(v),wrap=document.getElementById("shortsFrameWrap");
  wrap.style.transition="none";wrap.style.transform="translateY(0)";
  document.getElementById("shortsIframe").src=`https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=1&mute=0&playsinline=1&rel=0&modestbranding=1&loop=1&playlist=${encodeURIComponent(ytId)}`;
  document.getElementById("shortsCounterPill").textContent=`${shortsIndex+1} / ${shortsQueue.length}`;
  document.getElementById("shChannelBtn").textContent=getChannelTitle(v.channel_id,v.channel);
  document.getElementById("shCatBtn").textContent=getCategory(v.channel_id,v.category);
  document.getElementById("shVideoTitle").textContent=v.title;
  document.getElementById("shExtLink").href=v.link||`https://www.youtube.com/shorts/${ytId}`;
  document.getElementById("shPrevBtn").disabled=shortsIndex<=0;
  document.getElementById("shNextBtn").disabled=shortsIndex>=shortsQueue.length-1;
  if(prefs.autoWatchOnOpen!==false&&!onlyHistory&&!watchedMap[v.id]){
    const now=Math.floor(Date.now()/1000);watchedMap[v.id]=now;saveVideoToHistory(v.id,now);delete watchLaterMap[v.id];delete tombstones.unwatched[v.id];tombstones.unwl[v.id]=now;
    saveLocalAndQueueSync();
  }
  updateShortsPlayerButtons();
}

function updateShortsPlayerButtons(){
  const v=shortsQueue[shortsIndex];if(!v)return;
  document.getElementById("shWlBtn").classList.toggle("wl-on",Boolean(watchLaterMap[v.id]));
  document.getElementById("shIgnBtn").classList.toggle("ign-on",Boolean(ignoredMap[v.id]));
  document.getElementById("shChannelBtn").textContent=getChannelTitle(v.channel_id,v.channel);
  document.getElementById("shCatBtn").textContent=getCategory(v.channel_id,v.category);
}

function stepShort(delta){
  const t=shortsIndex+delta;if(t<0)return;
  if(t>=shortsQueue.length){showToast("Is list ke saare Shorts khatam ho gaye!",null);return;}
  const wrap=document.getElementById("shortsFrameWrap");
  wrap.style.transition="transform .16s ease";wrap.style.transform=delta>0?"translateY(-100%)":"translateY(100%)";
  setTimeout(()=>{shortsIndex=t;loadCurrentShort();},150);
}

function toggleCurrentShortWL(){
  const v=shortsQueue[shortsIndex];if(!v)return;
  const now=Math.floor(Date.now()/1000);
  if(watchLaterMap[v.id]){delete watchLaterMap[v.id];tombstones.unwl[v.id]=now;showToast("Watch Later se hataya",null);}
  else{watchLaterMap[v.id]={id:v.id,title:v.title,channel:v.channel,channel_id:v.channel_id,link:v.link,thumb:v.thumb,published:v.published,duration:formatDuration(v),summary:v.summary||"",category:v.category||"",is_short:true,savedAt:now};delete tombstones.unwl[v.id];if(watchedMap[v.id])tombstones.unwatched[v.id]=now;if(ignoredMap[v.id])tombstones.unignored[v.id]=now;delete watchedMap[v.id];delete watchHistoryMap[v.id];delete ignoredMap[v.id];showToast("Watch Later me save hua",null);}
  saveLocalAndQueueSync();updateShortsPlayerButtons();
}

function ignoreCurrentShort(){
  const v=shortsQueue[shortsIndex];if(!v)return;
  const now=Math.floor(Date.now()/1000);
  ignoredMap[v.id]=now;delete tombstones.unignored[v.id];if(watchedMap[v.id])tombstones.unwatched[v.id]=now;if(watchLaterMap[v.id])tombstones.unwl[v.id]=now;delete watchedMap[v.id];delete watchHistoryMap[v.id];delete watchLaterMap[v.id];
  saveLocalAndQueueSync();showToast("Short Ignored",null);
  if(shortsIndex<shortsQueue.length-1)stepShort(1);else closeShortsPlayer();
}

const filterToCurrentShortChannel=()=>{const v=shortsQueue[shortsIndex];if(v)filterByChannel(v.channel_id,getChannelTitle(v.channel_id,v.channel));};
const editCurrentShortCategory=()=>{const v=shortsQueue[shortsIndex];if(v)openPicker(v.channel_id,getChannelTitle(v.channel_id,v.channel));};

(()=>{
  const shield=document.getElementById("shortsTouchShield"),wrap=document.getElementById("shortsFrameWrap");
  let sy=0,sx=0,dy=0,drag=false;
  shield.addEventListener("touchstart",e=>{if(e.touches.length!==1)return;sy=e.touches[0].clientY;sx=e.touches[0].clientX;dy=0;drag=true;wrap.style.transition="none";},{passive:true});
  shield.addEventListener("touchmove",e=>{
    if(!drag||e.touches.length!==1)return;
    const cy=e.touches[0].clientY-sy,cx=e.touches[0].clientX-sx;
    if(Math.abs(cy)>Math.abs(cx)){e.preventDefault();dy=Math.max(-220,Math.min(220,cy));wrap.style.transform=`translateY(${dy}px)`;}
  },{passive:false});
  const end=()=>{
    if(!drag)return;drag=false;
    if(dy<=-45)stepShort(1);
    else if(dy>=45){if(shortsIndex>0)stepShort(-1);else{wrap.style.transition="transform .18s ease";wrap.style.transform="translateY(0)";}}
    else{wrap.style.transition="transform .18s ease";wrap.style.transform="translateY(0)";if(Math.abs(dy)<10)unlockShortsTouch(5000);}
    dy=0;
  };
  shield.addEventListener("touchend",end);shield.addEventListener("touchcancel",end);
})();

// CHANNEL PICKER, CATEGORY & SETTINGS MODALS
function openPicker(cid,cname){
  const t=getChannelTitle(cid,cname);editingChannel={id:cid,title:t};
  document.getElementById("pickerChannelName").textContent=t;
  document.getElementById("renameChInput").value=t;document.getElementById("newCatInput").value="";
  document.getElementById("ytExternalLink").href=cid.startsWith("UC")?`https://www.youtube.com/channel/${cid}/videos`:cid.startsWith("@")?`https://www.youtube.com/${cid}/videos`:`https://www.youtube.com/results?search_query=${encodeURIComponent(t)}`;
  updateChannelMarkBtn(cid,t);
  const chVids=allVideos.filter(v=>v.channel_id===cid||getChannelTitle(v.channel_id,v.channel).toLowerCase()===t.toLowerCase()).slice(0,3);
  document.getElementById("previewVideosList").innerHTML=chVids.length?chVids.map(v=>`<a class="pv-item" href="${esc(v.link)}" target="_blank" rel="noopener"><img src="${esc(v.thumb)}" loading="lazy" alt="" /><div><div class="pv-title">${esc(v.title)}</div><div class="sub">${timeAgo(v.published)}${formatDuration(v)?" • "+esc(formatDuration(v)):""}</div></div></a>`).join(""):`<div class="sub">Preview available nahi — upar <b>YouTube ↗</b> dekhein.</div>`;
  const chObj=getMergedChannels().find(c=>c.id===cid),cur=getCategory(cid,chObj?chObj.csvCat:"");
  document.getElementById("pickerOptions").innerHTML=["Uncategorized",...getAllKnownCategories()].map(c=>`<button class="cat-option ${c===cur?'selected':''}" data-val="${esc(c)}">${esc(c)}</button>`).join("");
  pushModalHistory();
  const m=document.getElementById("pickerModal");m.classList.add("open");focusFirstIn(m);
}

document.getElementById("deleteChBtn").addEventListener("click",()=>{
  if(!editingChannel||!confirm(`"${editingChannel.title}" ko delete karein?`))return;
  deletedChs[editingChannel.id]=1;deletedChs[editingChannel.title.toLowerCase()]=1;
  delete tombstones.restoredCh[editingChannel.id];
  addedChs=addedChs.filter(c=>c.id!==editingChannel.id);selectedDelChs.delete(editingChannel.id);
  if(selectedChannel===editingChannel.id)selectedChannel="ALL";
  saveLocalAndQueueSync();closePicker();refreshUI();
});

document.getElementById("pickerOptions").addEventListener("click",e=>{const o=e.target.closest(".cat-option");if(o&&editingChannel){setChannelCategory(editingChannel.id,o.dataset.val);closePicker();}});
function saveNewCat(){const v=document.getElementById("newCatInput").value.trim();if(v&&editingChannel){setChannelCategory(editingChannel.id,v);closePicker();}}
const closePicker=()=>{document.getElementById("pickerModal").classList.remove("open");editingChannel=null;};
const closeManager=()=>{document.getElementById("managerModal").classList.remove("open");selectedDelChs.clear();};
function openManagerModal(){selectedDelChs.clear();renderManagerList();pushModalHistory();const m=document.getElementById("managerModal");m.classList.add("open");focusFirstIn(m);}

function openCatManager(spec=null){managedCategory=null;pushModalHistory();const m=document.getElementById("catManagerModal");m.classList.add("open");if(spec)openCatDetail(spec);else showCatListView();focusFirstIn(m);}
const closeCatManager=()=>{document.getElementById("catManagerModal").classList.remove("open");managedCategory=null;};
function showCatListView(){managedCategory=null;document.getElementById("catListView").style.display="flex";document.getElementById("catDetailView").style.display="none";renderCatListView();}

function renderCatListView(){
  const merged=getMergedChannels(),set=new Set(getAllKnownCategories());
  merged.forEach(ch=>{const c=getCategory(ch.id,ch.csvCat);if(c&&c!=="Uncategorized")set.add(c);});
  const list=sortCategoriesList(Array.from(set).filter(c=>c&&c!=="Uncategorized"&&!deletedCats[c]));
  document.getElementById("categoryManagerList").innerHTML=list.map(cat=>{
    const chs=merged.filter(ch=>getCategory(ch.id,ch.csvCat)===cat),unw=chs.reduce((a,ch)=>a+getUnwatchedForChannel(ch.id,ch.title).length,0);
    return `<div class="ch-item"><button class="ch-name-btn" data-open-cat="${esc(cat)}"><div class="ch-title-txt">${esc(cat)}</div><div class="ch-sub-txt">${chs.length} channels • ${unw} unread</div></button><button class="cat-chip assigned" data-open-cat="${esc(cat)}">Manage →</button></div>`;
  }).join("")||`<div class="empty">Abhi koi category nahi hai.</div>`;
}

document.getElementById("categoryManagerList").addEventListener("click",e=>{const b=e.target.closest("[data-open-cat]");if(b)openCatDetail(b.dataset.openCat);});

function createNewCategory(){
  const inp=document.getElementById("createCatInput"),name=inp.value.trim();
  if(!name||name==="Uncategorized")return;
  delete deletedCats[name];tombstones.restoredCat[name]=Math.floor(Date.now()/1000);
  if(!customCatList.includes(name))customCatList.push(name);if(!customCatOrder.includes(name))customCatOrder.push(name);
  inp.value="";saveLocalAndQueueSync();openCatDetail(name);
}

function openCatDetail(catName){
  managedCategory=catName;document.getElementById("catListView").style.display="none";document.getElementById("catDetailView").style.display="flex";
  document.getElementById("catDetailRenameInput").value=catName;document.getElementById("addChToCatSearch").value="";document.getElementById("catChFilterInput").value="";renderCatDetailView();
}

function renderCatDetailView(){
  if(!managedCategory)return;
  const merged=getMergedChannels(),inCat=merged.filter(ch=>getCategory(ch.id,ch.csvCat)===managedCategory);
  document.getElementById("catDetailTitle").textContent=`${managedCategory} (${inCat.length})`;
  const addQ=document.getElementById("addChToCatSearch").value.trim().toLowerCase(),resBox=document.getElementById("addChToCatResults");
  if(!addQ)resBox.innerHTML="";
  else{
    const ms=merged.filter(ch=>getCategory(ch.id,ch.csvCat)!==managedCategory&&(ch.title||"").toLowerCase().includes(addQ)).slice(0,6);
    resBox.innerHTML=ms.length?ms.map(ch=>`<div class="suggest-row"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(ch.title)} <span style="color:var(--muted);">(${esc(getCategory(ch.id,ch.csvCat))})</span></span><button class="cat-chip assigned" data-add-cid="${esc(ch.id)}">+ Add</button></div>`).join(""):`<div class="sub">Koi matching channel nahi mila.</div>`;
  }
  const fQ=document.getElementById("catChFilterInput").value.trim().toLowerCase();
  let list=inCat.filter(ch=>!fQ||(ch.title||"").toLowerCase().includes(fQ));
  if(catDetailSortMode==="az")list.sort((a,b)=>(a.title||"").localeCompare(b.title||""));
  else if(catDetailSortMode==="latest")list.sort((a,b)=>sortKeyLatest(b.id).localeCompare(sortKeyLatest(a.id)));
  else list.sort((a,b)=>sortKeyOldest(a.id).localeCompare(sortKeyOldest(b.id)));
  document.getElementById("catDetailChannelsList").innerHTML=list.map(ch=>`<div class="ch-item"><button class="ch-name-btn" data-view-cid="${esc(ch.id)}" data-view-cname="${esc(ch.title)}"><div class="ch-title-txt">${esc(ch.title)}</div><div class="ch-sub-txt">${formatLastUploadLabel(ch.id)} • ${getUnwatchedForChannel(ch.id,ch.title).length} unread</div></button><button class="del-btn" data-rem-cid="${esc(ch.id)}">Remove</button></div>`).join("")||`<div class="empty">Is category me abhi koi channel nahi hai.</div>`;
}

document.getElementById("addChToCatSearch").addEventListener("input",renderCatDetailView);
document.getElementById("catChFilterInput").addEventListener("input",renderCatDetailView);
document.getElementById("catDetailSortBtn").addEventListener("click",e=>{catDetailSortMode=catDetailSortMode==="az"?"latest":catDetailSortMode==="latest"?"oldest":"az";e.target.textContent=catDetailSortMode==="az"?"Sort: A-Z":catDetailSortMode==="latest"?"Sort: Latest":"Sort: Oldest";renderCatDetailView();});
document.getElementById("addChToCatResults").addEventListener("click",e=>{const b=e.target.closest("[data-add-cid]");if(b&&managedCategory)setChannelCategory(b.dataset.addCid,managedCategory);});
document.getElementById("catDetailChannelsList").addEventListener("click",e=>{const r=e.target.closest("[data-rem-cid]");if(r){setChannelCategory(r.dataset.remCid,"Uncategorized");return;}const v=e.target.closest("[data-view-cid]");if(v)filterByChannel(v.dataset.viewCid,v.dataset.viewCname);});

function renameManagedCategory(){
  if(!managedCategory)return;
  const oldCat=managedCategory,newCat=document.getElementById("catDetailRenameInput").value.trim();
  if(!newCat||oldCat===newCat||!confirm(`"${oldCat}" ka naam badal kar "${newCat}" karein?`))return;
  const isU=newCat==="Uncategorized";
  deletedCats[oldCat]=1;delete tombstones.restoredCat[oldCat];
  if(!isU){delete deletedCats[newCat];tombstones.restoredCat[newCat]=Math.floor(Date.now()/1000);}
  customCatList=customCatList.filter(c=>c!==oldCat);
  customCatOrder=customCatOrder.map(c=>c===oldCat?newCat:c).filter(c=>c&&c!=="Uncategorized");
  if(!isU&&!customCatList.includes(newCat))customCatList.push(newCat);
  getMergedChannels().forEach(ch=>{if(getCategory(ch.id,ch.csvCat)===oldCat)setChannelCategory(ch.id,newCat,true);});
  Object.keys(videoCatMap).forEach(cid=>{if(videoCatMap[cid]===oldCat){if(isU)delete videoCatMap[cid];else videoCatMap[cid]=newCat;}});
  csvChannels.forEach(c=>{if(c.csvCat===oldCat)c.csvCat=isU?"":newCat;});
  addedChs.forEach(c=>{if(c.csvCat===oldCat)c.csvCat=isU?"":newCat;});
  allVideos.forEach(v=>{if(v.channel_id&&getCategory(v.channel_id,v.category)===oldCat){if(isU)delete customCats[v.channel_id];else customCats[v.channel_id]=newCat;}});
  if(selectedTab===oldCat){selectedTab=newCat;saveRememberedNav();}
  managedCategory=isU?null:newCat;saveLocalAndQueueSync();refreshUI();if(!managedCategory)showCatListView();
}

function deleteManagedCategory(){
  if(!managedCategory)return;
  const target=managedCategory,chs=getMergedChannels().filter(ch=>getCategory(ch.id,ch.csvCat)===target);
  if(!confirm(`"${target}" category delete karein? Iske ${chs.length} channels "Uncategorized" ho jayenge.`))return;
  deletedCats[target]=1;delete tombstones.restoredCat[target];
  customCatList=customCatList.filter(c=>c!==target);customCatOrder=customCatOrder.filter(c=>c!==target);
  chs.forEach(ch=>setChannelCategory(ch.id,"Uncategorized",true));
  Object.keys(videoCatMap).forEach(cid=>{if(videoCatMap[cid]===target)delete videoCatMap[cid];});
  csvChannels.forEach(c=>{if(c.csvCat===target)c.csvCat="";});
  addedChs.forEach(c=>{if(c.csvCat===target)c.csvCat="";});
  allVideos.forEach(v=>{if(v.channel_id&&getCategory(v.channel_id,v.category)===target)delete customCats[v.channel_id];});
  if(selectedTab===target){selectedTab="All";saveRememberedNav();}
  saveLocalAndQueueSync();showCatListView();refreshUI();
}

// SETTINGS & ORGANIZE MODAL
function openSettingsModal(tab="display"){activeSettingsTab=tab;pushModalHistory();const m=document.getElementById("settingsModal");m.classList.add("open");switchSettingsTab(tab);focusFirstIn(m);}
const closeSettingsModal=()=>document.getElementById("settingsModal").classList.remove("open");
function switchSettingsTab(tab){activeSettingsTab=tab;document.querySelectorAll("#settingsTabs .set-tab").forEach(b=>b.classList.toggle("active",b.dataset.stab===tab));renderSettingsTab();}
function updateSetting(k,v){prefs[k]=v;if(k==="hideWatched")hideWatched=v;if(k==="hideIgnored")hideIgnored=v;savePrefs();refreshUI();}

function moveCategoryOrder(catName,dir){
  customCatOrder=getAllKnownCategories().slice();
  const i=customCatOrder.indexOf(catName),ni=i+dir;
  if(i<0||ni<0||ni>=customCatOrder.length)return;
  [customCatOrder[i],customCatOrder[ni]]=[customCatOrder[ni],customCatOrder[i]];
  saveLocalAndQueueSync();refreshUI();
}

function createCategoryFromSettings(){
  const inp=document.getElementById("setNewCatInp"),name=(inp?inp.value:"").trim();
  if(!name||name==="Uncategorized")return;
  delete deletedCats[name];tombstones.restoredCat[name]=Math.floor(Date.now()/1000);
  if(!customCatList.includes(name))customCatList.push(name);if(!customCatOrder.includes(name))customCatOrder.push(name);
  inp.value="";saveLocalAndQueueSync();refreshUI();
}

function savePrivateRepoConfigFromSettings(){
  const repoInp=document.getElementById("dataRepoInput"),tokInp=document.getElementById("adminTokInput");
  const r=(repoInp?repoInp.value:"").trim(),tok=(tokInp?tokInp.value:"").trim();
  if(r)localStorage.setItem(DATA_REPO_KEY,r);
  if(tok&&!tok.startsWith("••"))localStorage.setItem(TOK_KEY,tok);
  updateOwnerModeUI();
  loadFeedData().then(()=>{showToast("Private Repo Sync active ho gaya!",null);renderSettingsTab();});
}

function clearAdminToken(){if(!confirm("Is device se GitHub Token hatayein?"))return;localStorage.removeItem(TOK_KEY);setPendingSync(false);allVideos=[];csvChannels=[];updateOwnerModeUI();renderSettingsTab();refreshUI();}

function saveGeminiKeyFromSettings(){
  const inp=document.getElementById("gemKeyInput"),key=(inp?inp.value:"").trim();
  if(!key||key.startsWith("••"))return;
  localStorage.setItem(GEM_KEY,key);localStorage.removeItem(GEM_MODEL_KEY);
  showToast("Gemini AI Summary key save ho gayi!",null);renderSettingsTab();
}
function clearGeminiKey(){if(!confirm("Gemini API Key remove karein?"))return;localStorage.removeItem(GEM_KEY);localStorage.removeItem(GEM_MODEL_KEY);renderSettingsTab();}

function renderSettingsTab(){
  const body=document.getElementById("settingsBody");if(!body)return;
  if(activeSettingsTab==="display"){
    const cats=getAllKnownCategories(),tvm=prefs.tvMode||"auto",tvPlay=prefs.tvPlayerMode||"fullscreen",thm=prefs.theme||"dark";
    body.innerHTML=`
      <div class="set-card">
        <div class="set-row"><div><b>📺 TV Remote Mode (D-Pad UI)</b><div class="set-desc">3-column grid, category pills, aur remote navigation</div></div></div>
        <div class="seg-group">
          <button class="seg-btn ${tvm==='auto'?'active':''}" onclick="updateSetting('tvMode','auto')">Auto (${isTvModeActive()?'TV':'Phone'})</button>
          <button class="seg-btn ${tvm==='on'?'active':''}" onclick="updateSetting('tvMode','on')">ON (Force TV)</button>
          <button class="seg-btn ${tvm==='off'?'active':''}" onclick="updateSetting('tvMode','off')">OFF (Phone)</button>
        </div>
        <div class="set-row" style="margin-top:4px;"><div><b>🎬 TV Video Click Action</b><div class="set-desc">TV par video select karte hi kaise play ho</div></div></div>
        <div class="seg-group">
          <button class="seg-btn ${tvPlay==='fullscreen'?'active':''}" onclick="updateSetting('tvPlayerMode','fullscreen')">⛶ In-App Fullscreen</button>
          <button class="seg-btn ${tvPlay==='external'?'active':''}" onclick="updateSetting('tvPlayerMode','external')">↗ SmartTube / YouTube App</button>
        </div>
      </div>
      <div class="set-card">
        <div class="set-row"><div><b>Theme (Phone / Desktop)</b><div class="set-desc">TV mode me hamesha Dark theme rehta hai</div></div></div>
        <div class="seg-group">
          <button class="seg-btn ${thm==='dark'?'active':''}" onclick="updateSetting('theme','dark')">🌙 Black (Dark)</button>
          <button class="seg-btn ${thm==='light'?'active':''}" onclick="updateSetting('theme','light')">☀️ White (Light)</button>
        </div>
        <div class="set-row" style="margin-top:4px;"><div><b>Card Density (Phone)</b><div class="set-desc">Feed me video cards ka size chunein</div></div></div>
        <div class="seg-group">
          <button class="seg-btn ${prefs.density==='comfortable'?'active':''}" onclick="updateSetting('density','comfortable')">Comfortable</button>
          <button class="seg-btn ${prefs.density==='compact'?'active':''}" onclick="updateSetting('density','compact')">Compact</button>
          <button class="seg-btn ${prefs.density==='text'?'active':''}" onclick="updateSetting('density','text')">Text Only</button>
        </div>
      </div>
      <div class="set-card">
        <div class="set-row"><div><b>Last Open Category Yaad Rakhein</b><div class="set-desc">App dubara kholne par aakhiri khuli category hi khule</div></div><button class="toggle-btn ${prefs.rememberLastTab!==false?'active':''}" onclick="updateSetting('rememberLastTab',!(prefs.rememberLastTab!==false))">${prefs.rememberLastTab!==false?'ON':'OFF'}</button></div>
        <div class="set-row"><div><b>Fallback Startup Tab</b><div class="set-desc">Pehli baar ya auto-restore OFF hone par</div></div>
          <select class="cat-select" style="width:155px;" onchange="updateSetting('startupView',this.value)">
            <option value="All" ${prefs.startupView==='All'?'selected':''}>All Videos</option>
            <option value="__WL__" ${prefs.startupView==='__WL__'?'selected':''}>Watch Later</option>
            <option value="__HIST__" ${prefs.startupView==='__HIST__'?'selected':''}>Watch History</option>
            ${cats.map(c=>`<option value="${esc(c)}" ${prefs.startupView===c?'selected':''}>${esc(c)}</option>`).join("")}
          </select>
        </div>
        <div class="set-row"><div><b>Default Content</b><div class="set-desc">Videos, Shorts, ya dono</div></div>
          <select class="cat-select" style="width:155px;" onchange="updateSetting('startupContent',this.value)">
            <option value="videos" ${prefs.startupContent==='videos'?'selected':''}>Videos Only</option>
            <option value="shorts" ${prefs.startupContent==='shorts'?'selected':''}>Shorts Only</option>
            <option value="both" ${prefs.startupContent==='both'?'selected':''}>Videos + Shorts</option>
          </select>
        </div>
      </div>
      <div class="set-card">
        <div class="set-row"><div><b>In-App Video Preview (Phone)</b><div class="set-desc">Video par tap karte hi app ke andar preview kholein</div></div><button class="toggle-btn ${prefs.inAppVideoPreview!==false?'active':''}" onclick="updateSetting('inAppVideoPreview',!(prefs.inAppVideoPreview!==false))">${prefs.inAppVideoPreview!==false?'ON':'OFF'}</button></div>
        <div class="set-row"><div><b>In-App Shorts Swipe Player</b><div class="set-desc">Shorts ko swipe-up player me chalayein</div></div><button class="toggle-btn ${prefs.inAppShorts!==false?'active':''}" onclick="updateSetting('inAppShorts',!(prefs.inAppShorts!==false))">${prefs.inAppShorts!==false?'ON':'OFF'}</button></div>
        <div class="set-row"><div><b>Hide Watched Videos</b><div class="set-desc">Dekhi hui videos feed se chhupayein</div></div><button class="toggle-btn ${hideWatched?'active':''}" onclick="updateSetting('hideWatched',!hideWatched)">${hideWatched?'ON':'OFF'}</button></div>
        <div class="set-row"><div><b>Hide Ignored Videos</b><div class="set-desc">Ignored videos feed se chhupayein</div></div><button class="toggle-btn ${hideIgnored?'active':''}" onclick="updateSetting('hideIgnored',!hideIgnored)">${hideIgnored?'ON':'OFF'}</button></div>
      </div>`;
  }else if(activeSettingsTab==="swipe"){
    body.innerHTML=`
      <div class="set-card">
        <div class="set-row"><div><b>Right Swipe Action (→)</b><div class="set-desc">Card ko right swipe karne par kya ho</div></div>
          <select class="cat-select" style="width:145px;" onchange="updateSetting('swipeRight',this.value)">
            <option value="wl" ${(prefs.swipeRight||'wl')==='wl'?'selected':''}>🕒 Watch Later</option>
            <option value="watch" ${prefs.swipeRight==='watch'?'selected':''}>✓ Mark Watched</option>
            <option value="ign" ${prefs.swipeRight==='ign'?'selected':''}>✕ Ignore</option>
            <option value="off" ${prefs.swipeRight==='off'?'selected':''}>Off</option>
          </select>
        </div>
        <div class="set-row"><div><b>Left Swipe Action (←)</b><div class="set-desc">Card ko left swipe karne par kya ho</div></div>
          <select class="cat-select" style="width:145px;" onchange="updateSetting('swipeLeft',this.value)">
            <option value="ign" ${(prefs.swipeLeft||'ign')==='ign'?'selected':''}>✕ Ignore</option>
            <option value="watch" ${prefs.swipeLeft==='watch'?'selected':''}>✓ Mark Watched</option>
            <option value="wl" ${prefs.swipeLeft==='wl'?'selected':''}>🕒 Watch Later</option>
            <option value="off" ${prefs.swipeLeft==='off'?'selected':''}>Off</option>
          </select>
        </div>
      </div>
      <div class="set-card">
        <div class="set-row"><div><b>Auto-Watch on Video Open</b><div class="set-desc">Video kholte hi Watched mark ho jaye</div></div><button class="toggle-btn ${prefs.autoWatchOnOpen!==false?'active':''}" onclick="updateSetting('autoWatchOnOpen',!(prefs.autoWatchOnOpen!==false))">${prefs.autoWatchOnOpen!==false?'ON':'OFF'}</button></div>
        <div class="set-row"><div><b>Confirm Before Mark All</b><div class="set-desc">Mark All dabane par confirmation poochein</div></div><button class="toggle-btn ${prefs.confirmMarkAll!==false?'active':''}" onclick="updateSetting('confirmMarkAll',!(prefs.confirmMarkAll!==false))">${prefs.confirmMarkAll!==false?'ON':'OFF'}</button></div>
      </div>`;
  }else if(activeSettingsTab==="organize"){
    const merged=getMergedChannels(),cats=getAllKnownCategories();
    body.innerHTML=`
      <div class="row-flex"><input type="text" id="setNewCatInp" placeholder="Nayi category banayein..." /><button class="save-btn" onclick="createCategoryFromSettings()">+ Add</button></div>
      <div class="set-desc" style="padding:0 4px;">↑ / ↓ se order set karein, ya Manage dabakar rename/delete/channels edit karein:</div>
      <div class="ch-list">${cats.map((cat,idx)=>{
        const cnt=merged.filter(ch=>getCategory(ch.id,ch.csvCat)===cat).length;
        return `<div class="ch-item"><div style="min-width:0;flex:1;"><div class="ch-title-txt">${esc(cat)}</div><div class="ch-sub-txt">${cnt} channels</div></div><div class="hdr-actions"><button class="ord-btn" onclick="moveCategoryOrder('${esc(cat)}',-1)" ${idx===0?'disabled':''}>↑</button><button class="ord-btn" onclick="moveCategoryOrder('${esc(cat)}',1)" ${idx===cats.length-1?'disabled':''}>↓</button><button class="cat-chip assigned" onclick="closeSettingsModal();openCatManager('${esc(cat)}');">Manage</button></div></div>`;
      }).join("")}</div>`;
  }else if(activeSettingsTab==="backup"){
    const hasTok=Boolean(getToken(false)),hasGem=Boolean(getGeminiKey()),cachedMod=localStorage.getItem(GEM_MODEL_KEY)||"gemini-3.5-flash-lite";
    body.innerHTML=`
      <div class="set-card">
        <div><b>🔒 Private Data Repository Sync</b><div class="set-desc">${hasTok?`✅ Connected to ${esc(getDataRepo())}`:'Private repo ka naam aur Fine-grained Token save karein.'}</div></div>
        <input type="text" id="dataRepoInput" placeholder="Ansaridata/yt-feeds-data" value="${esc(getDataRepo())}" />
        <div class="row-flex"><input type="password" id="adminTokInput" placeholder="github_pat_... Token paste karein" value="${hasTok?'••••••••••••••••':''}" /><button class="save-btn" onclick="savePrivateRepoConfigFromSettings()">Save</button></div>
        ${hasTok?`<button class="del-btn" style="align-self:flex-start;" onclick="clearAdminToken()">Disconnect Token</button>`:''}
      </div>
      <div class="set-card">
        <div><b>✨ AI Summary (English + Roman Urdu)</b><div class="set-desc">${hasGem?`✅ Gemini API Key saved (Model: ${esc(cachedMod)})`:'Free key: aistudio.google.com/apikey'}</div></div>
        <div class="row-flex"><input type="password" id="gemKeyInput" placeholder="AIzaSy... Gemini API Key" value="${hasGem?'••••••••••••••••':''}" /><button class="save-btn" onclick="saveGeminiKeyFromSettings()">Save</button></div>
        ${hasGem?`<button class="del-btn" style="align-self:flex-start;" onclick="clearGeminiKey()">Remove Gemini Key</button>`:''}
      </div>
      <div class="set-card">
        <div><b>Backup & Restore (.json)</b><div class="set-desc">Channels, categories, Watch Later, aur History export/import karein</div></div>
        <div class="row-flex">
          <button class="hdr-btn ok" style="flex:1;text-align:center;padding:8px;" onclick="exportBackupJSON()">⬇ Export Backup</button>
          <button class="hdr-btn primary" style="flex:1;text-align:center;padding:8px;" onclick="document.getElementById('importFileInput').click()">⬆ Import Backup</button>
        </div>
      </div>`;
  }
}

function exportBackupJSON(){
  const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),app:"MyFeed",channels:getMergedChannels(),customCats,customCatList,customCatOrder,deletedCats,customNames,addedChs,deletedChs,watchedMap,watchHistoryMap,ignoredMap,watchLaterMap,prefs},null,2)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`myfeed-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(a.href);
}

document.getElementById("importFileInput").addEventListener("change",async e=>{
  const file=e.target.files&&e.target.files[0];if(!file)return;
  try{
    const data=JSON.parse(await file.text());if(!data||typeof data!=="object")throw new Error("Invalid");
    if(data.customCats)customCats={...customCats,...data.customCats};
    if(Array.isArray(data.customCatList))customCatList=Array.from(new Set([...customCatList,...data.customCatList]));
    if(Array.isArray(data.customCatOrder)&&data.customCatOrder.length)customCatOrder=data.customCatOrder;
    if(data.deletedCats)deletedCats={...deletedCats,...data.deletedCats};
    if(data.customNames)customNames={...customNames,...data.customNames};
    if(data.deletedChs)deletedChs={...deletedChs,...data.deletedChs};
    if(data.watchedMap)watchedMap={...watchedMap,...data.watchedMap};
    if(data.watchHistoryMap)watchHistoryMap={...watchHistoryMap,...data.watchHistoryMap};
    if(data.ignoredMap)ignoredMap={...ignoredMap,...data.ignoredMap};
    if(data.watchLaterMap)watchLaterMap={...watchLaterMap,...data.watchLaterMap};
    const ids=new Set(getMergedChannels().map(c=>c.id));
    [...(data.addedChs||[]),...(data.channels||[])].forEach(c=>{if(c&&c.id&&!ids.has(c.id)){ids.add(c.id);addedChs.push({id:c.id,url:c.url||`https://www.youtube.com/channel/${c.id}`,title:c.title||c.id,csvCat:c.csvCat||""});}});
    if(data.prefs&&typeof data.prefs==="object"){prefs={...prefs,...data.prefs};savePrefs();}
    saveLocalAndQueueSync();refreshUI();alert(`Backup import ho gaya! (${getMergedChannels().length} channels loaded)`);
  }catch(_){alert("Backup file read nahi ho payi — sahi .json file chunein.");}
  e.target.value="";
});

// ADD & MANAGE CHANNELS + 5-BUCKET INACTIVITY FILTER & BULK DELETE
const addNameEl=document.getElementById("addNameInput"),addCatEl=document.getElementById("addCatSelect"),dupWarnEl=document.getElementById("dupWarnBox"),addSaveBtnEl=document.getElementById("addSaveBtn");

function updateDuplicateState(found){
  matchedExisting=found;
  if(found){
    const curCat=getCategory(found.id,found.csvCat);
    dupWarnEl.innerHTML=`⚠️ Pehle se list me hai: <b>${esc(found.title)}</b> (${esc(curCat)})`;
    dupWarnEl.style.display="block";addSaveBtnEl.textContent="Update Existing";
    if(!addNameEl.dataset.manual)addNameEl.value=found.title;
    if(!addCatEl.dataset.manual&&Array.from(addCatEl.options).some(o=>o.value===curCat))addCatEl.value=curCat;
  }else{dupWarnEl.style.display="none";addSaveBtnEl.textContent="Save Channel";}
}

function findExistingChannel({ucId,handle,url,title}){
  const all=getMergedChannels(),ct=(title||"").trim().toLowerCase(),ch=(handle||"").trim().toLowerCase();
  return all.find(c=>(ucId&&c.id===ucId)||(ch&&(c.id.toLowerCase()===ch||(c.url||"").toLowerCase().includes(ch)))||(url&&(c.url||"").toLowerCase()===url.toLowerCase())||(ct&&c.title.trim().toLowerCase()===ct))||null;
}

function toggleAddBox(){
  const b=document.getElementById("addChannelBox");b.classList.toggle("open");
  if(b.classList.contains("open")){populateAddCatDropdown();addNameEl.dataset.manual="";addCatEl.dataset.manual="";updateDuplicateState(null);}
}

function guessCategoryFromText(t){
  const s=t.toLowerCase();
  if(/(islam|quran|hadith|bayan|mufti|surah|deen)/.test(s))return "Islam";
  if(/(tech|coding|software|gadget|ai|linux|android|iphone)/.test(s))return "Tech";
  if(/(finance|stock|trading|business|money|invest|tax)/.test(s))return "Finance";
  if(/(cook|recipe|kitchen|food|biryani|chef)/.test(s))return "Cooking";
  if(/(study|learn|academy|upsc|neet|jee|lecture|course)/.test(s))return "Study";
  if(/(news|headline|politics|geopolitics)/.test(s))return "News";
  if(/(health|doctor|fitness|yoga|diet|medical)/.test(s))return "Health";
  if(/(travel|vlog|tour|trip|motovlog)/.test(s))return "Travel";
  if(/(cricket|ipl|football|sports)/.test(s))return "Sports";
  if(/(gaming|gamer|bgmi|pubg|minecraft|gta)/.test(s))return "Gaming";
  if(/(movie|explain|recap|film|cinema)/.test(s))return "Movie Explain";
  return "";
}

addNameEl.addEventListener("input",()=>{addNameEl.dataset.manual=addNameEl.value.trim()?"1":"";if(!matchedExisting&&addNameEl.value.trim()){const m=findExistingChannel({title:addNameEl.value});if(m)updateDuplicateState(m);}});
addCatEl.addEventListener("change",()=>{addCatEl.dataset.manual="1";document.getElementById("addNewCatRow").style.display=addCatEl.value==="__NEW__"?"flex":"none";});

document.getElementById("addUrlInput").addEventListener("input",e=>{
  const raw=e.target.value.trim();if(!raw){updateDuplicateState(null);return;}
  const clean=raw.split("?")[0].replace(/\/+$/,""),ucM=clean.match(/(UC[a-zA-Z0-9_-]{22})/),hM=clean.match(/(@[a-zA-Z0-9._-]+)/),slM=clean.match(/youtube\.com\/(?:c\/|user\/)?([^\/]+)/i);
  const ex=findExistingChannel({ucId:ucM?ucM[1]:"",handle:hM?hM[1]:"",url:clean});updateDuplicateState(ex);
  let fb=ex?ex.title:hM?hM[1].replace(/^@/,"").replace(/[-_.]+/g," "):(slM&&!["channel","watch","shorts"].includes(slM[1].toLowerCase())?slM[1].replace(/^@/,"").replace(/[-_.]+/g," "):"");
  if(!addNameEl.dataset.manual&&fb)addNameEl.value=fb;
  if(!ex&&!addCatEl.dataset.manual&&fb){const g=guessCategoryFromText(fb);if(g&&Array.from(addCatEl.options).some(o=>o.value===g))addCatEl.value=g;}
  clearTimeout(nameLookupTimer);
  if(!ex&&(hM||ucM||clean.includes("youtube.com"))){
    const targetUrl=ucM?`https://www.youtube.com/channel/${ucM[1]}`:hM?`https://www.youtube.com/${hM[1]}`:clean;
    nameLookupTimer=setTimeout(async()=>{
      try{
        const info=await fetch(`https://noembed.com/embed?url=${encodeURIComponent(targetUrl)}`).then(r=>r.json());
        const ft=(info.author_name||info.title||"").replace(/\s*-\s*YouTube$/i,"").trim();
        if(ft){const d=findExistingChannel({title:ft});if(d){updateDuplicateState(d);return;}if(!addNameEl.dataset.manual)addNameEl.value=ft;if(!addCatEl.dataset.manual){const g=guessCategoryFromText(ft);if(g&&Array.from(addCatEl.options).some(o=>o.value===g))addCatEl.value=g;}}
      }catch(_){}
    },450);
  }
});

function addNewChannel(){
  const raw=document.getElementById("addUrlInput").value.trim();if(!raw)return;
  const clean=raw.split("?")[0].replace(/\/+$/,""),ucM=clean.match(/(UC[a-zA-Z0-9_-]{22})/),hM=clean.match(/(@[a-zA-Z0-9._-]+)/);
  let id=clean,url=clean;
  if(ucM){id=ucM[1];url=`http://www.youtube.com/channel/${id}`;}else if(hM){id=hM[1];url=`https://www.youtube.com/${id}`;}else if(!clean.startsWith("http")){id="@"+clean;url=`https://www.youtube.com/${id}`;}
  const name=addNameEl.value.trim()||id;
  let cat=addCatEl.value==="__NEW__"?document.getElementById("addNewCatInput").value.trim():addCatEl.value;
  if(cat==="Uncategorized")cat="";
  const ex=matchedExisting||findExistingChannel({ucId:ucM?ucM[1]:"",handle:hM?hM[1]:"",url,title:name});
  if(ex){if(name&&name!==id){customNames[ex.id]=name;ex.title=name;}setChannelCategory(ex.id,cat||"Uncategorized");}
  else{
    delete deletedChs[id];delete deletedChs[name.toLowerCase()];tombstones.restoredCh[id]=Math.floor(Date.now()/1000);
    addedChs=addedChs.filter(c=>c.id!==id);addedChs.unshift({id,url,title:name,csvCat:cat});
    if(cat){delete deletedCats[cat];tombstones.restoredCat[cat]=Math.floor(Date.now()/1000);customCats[id]=cat;if(!customCatList.includes(cat))customCatList.push(cat);if(!customCatOrder.includes(cat))customCatOrder.push(cat);}
    customNames[id]=name;saveLocalAndQueueSync();refreshUI();
  }
  document.getElementById("addUrlInput").value="";addNameEl.value="";addNameEl.dataset.manual="";addCatEl.value="Uncategorized";addCatEl.dataset.manual="";
  document.getElementById("addNewCatInput").value="";document.getElementById("addNewCatRow").style.display="none";updateDuplicateState(null);document.getElementById("addChannelBox").classList.remove("open");
}

document.getElementById("chSearchInput").addEventListener("input",renderManagerList);
document.getElementById("onlyUncatBtn").addEventListener("click",e=>{filterUncatOnly=!filterUncatOnly;e.target.classList.toggle("active",filterUncatOnly);renderManagerList();});
document.getElementById("sortChBtn").addEventListener("click",e=>{sortMode=sortMode==="az"?"latest":sortMode==="latest"?"oldest":"az";e.target.textContent=sortMode==="az"?"Sort: A-Z":sortMode==="latest"?"Sort: Latest":"Sort: Oldest";renderManagerList();});
document.getElementById("activityFilterSelect").addEventListener("change",e=>{activityFilter=e.target.value;selectedDelChs.clear();renderManagerList();});

function updateBulkBar(){
  const bar=document.getElementById("chBulkBar"),selBtn=document.getElementById("selAllChBtn"),delBtn=document.getElementById("delSelChBtn");
  const showBar=activityFilter!=="ALL"||selectedDelChs.size>0;
  bar.classList.toggle("open",showBar);
  if(!showBar)return;
  const allSel=lastFilteredMgrChs.length>0&&lastFilteredMgrChs.every(c=>selectedDelChs.has(c.id));
  selBtn.textContent=allSel?`☐ Clear (${lastFilteredMgrChs.length})`:`☑ Select All (${lastFilteredMgrChs.length})`;
  delBtn.disabled=selectedDelChs.size===0;
  delBtn.textContent=`🗑 Delete (${selectedDelChs.size})`;
}

function toggleSelectAllFilteredChs(){
  if(!lastFilteredMgrChs.length)return;
  const allSel=lastFilteredMgrChs.every(c=>selectedDelChs.has(c.id));
  if(allSel)lastFilteredMgrChs.forEach(c=>selectedDelChs.delete(c.id));
  else lastFilteredMgrChs.forEach(c=>selectedDelChs.add(c.id));
  renderManagerList();
}

function deleteSelectedChannels(){
  const ids=Array.from(selectedDelChs);
  if(!ids.length||!confirm(`${ids.length} selected channels ko permanently delete karein?`))return;
  const byId=new Map(getMergedChannels().map(c=>[c.id,c]));
  ids.forEach(id=>{deletedChs[id]=1;delete tombstones.restoredCh[id];const ch=byId.get(id);if(ch&&ch.title)deletedChs[ch.title.toLowerCase()]=1;if(selectedChannel===id)selectedChannel="ALL";});
  const idSet=new Set(ids);addedChs=addedChs.filter(c=>!idSet.has(c.id));selectedDelChs.clear();
  saveLocalAndQueueSync();refreshUI();showToast(`${ids.length} channels delete ho gaye`,null);
}

function renderManagerList(){
  const merged=getMergedChannels(),q=document.getElementById("chSearchInput").value.toLowerCase();
  const baseFiltered=merged.filter(ch=>(!filterUncatOnly||getCategory(ch.id,ch.csvCat)==="Uncategorized")&&(!q||ch.title.toLowerCase().includes(q)));
  const c3=baseFiltered.filter(c=>matchesActivityFilter(c.id,"3m")).length,c6=baseFiltered.filter(c=>matchesActivityFilter(c.id,"6m")).length,c9=baseFiltered.filter(c=>matchesActivityFilter(c.id,"9m")).length,c12=baseFiltered.filter(c=>matchesActivityFilter(c.id,"12m")).length,c12p=baseFiltered.filter(c=>matchesActivityFilter(c.id,"12m+")).length;
  const actSel=document.getElementById("activityFilterSelect");
  if(actSel){
    actSel.innerHTML=`<option value="ALL">⏱ Last Upload: All (${baseFiltered.length})</option><option value="3m">🟢 0–3 Months (${c3})</option><option value="6m">🟡 3–6 Months (${c6})</option><option value="9m">🟠 6–9 Months (${c9})</option><option value="12m">🔴 9–12 Months (${c12})</option><option value="12m+">⛔ More than 12 Months (${c12p})</option>`;
    actSel.value=activityFilter;
  }
  let f=baseFiltered.filter(ch=>matchesActivityFilter(ch.id,activityFilter));
  if(sortMode==="latest")f.sort((a,b)=>sortKeyLatest(b.id).localeCompare(sortKeyLatest(a.id)));
  else if(sortMode==="oldest")f.sort((a,b)=>sortKeyOldest(a.id).localeCompare(sortKeyOldest(b.id)));
  else f.sort((a,b)=>(a.title||"").localeCompare(b.title||""));
  lastFilteredMgrChs=f;
  document.getElementById("managerTitle").textContent=activityFilter==="ALL"?`Channels (${merged.length})`:`Channels (${f.length} / ${merged.length})`;
  const showChk=activityFilter!=="ALL"||selectedDelChs.size>0,limit=activityFilter==="ALL"?350:1500;
  updateBulkBar();
  document.getElementById("allChannelsList").innerHTML=f.slice(0,limit).map(ch=>{
    const cat=getCategory(ch.id,ch.csvCat),ok=cat!=="Uncategorized",unw=getUnwatchedForChannel(ch.id,ch.title).length;
    const ageDays=getChannelAgeDays(ch.id),isStale=ageDays!==null&&ageDays>365,isSel=selectedDelChs.has(ch.id),base=formatLastUploadLabel(ch.id);
    return `<div class="ch-item ${isSel?'sel-del':''}">${showChk?`<input type="checkbox" class="ch-chk" data-chk-cid="${esc(ch.id)}" ${isSel?'checked':''} />`:''}<button class="ch-name-btn" data-view-cid="${esc(ch.id)}" data-view-cname="${esc(ch.title)}"><div class="ch-title-txt">${esc(ch.title)}</div><div class="ch-sub-txt ${isStale?'stale':''}">${unw>0?`${base} • ${unw} unread`:base}</div></button><button class="cat-chip ${ok?'assigned':''}" data-edit-cid="${esc(ch.id)}" data-edit-cname="${esc(ch.title)}">${ok?esc(cat):'+ Cat'}</button></div>`;
  }).join("")||`<div class="empty">${activityFilter!=="ALL"&&!Object.keys(lastUploadMap).length?"Pehle upar ↻ dabakar feed refresh karein taaki sabhi channels ka last upload date load ho sake.":"Koi channel nahi mila."}</div>`;
}

document.getElementById("allChannelsList").addEventListener("change",e=>{const chk=e.target.closest("[data-chk-cid]");if(!chk)return;const id=chk.dataset.chkCid;if(chk.checked)selectedDelChs.add(id);else selectedDelChs.delete(id);chk.closest(".ch-item")?.classList.toggle("sel-del",chk.checked);updateBulkBar();});
document.getElementById("allChannelsList").addEventListener("click",e=>{if(e.target.closest("[data-chk-cid]"))return;const v=e.target.closest("[data-view-cid]");if(v){filterByChannel(v.dataset.viewCid,v.dataset.viewCname);return;}const ed=e.target.closest("[data-edit-cid]");if(ed)openPicker(ed.dataset.editCid,ed.dataset.editCname);});

// TWO-WAY STATE MERGE (TV + PHONE SAFE MERGE)
function mergeRemoteState(remoteState){
  if(!remoteState||typeof remoteState!=="object")return;
  const rDelCats=remoteState.deletedCats||{};
  Object.keys(rDelCats).forEach(c=>{if(!tombstones.restoredCat[c])deletedCats[c]=1;});
  Object.keys(deletedCats).forEach(c=>{delete tombstones.restoredCat[c];});

  customCats={...(remoteState.cats||{}),...customCats};
  customCatList=Array.from(new Set([...(remoteState.catList||[]),...customCatList])).filter(c=>!deletedCats[c]);
  if(Array.isArray(remoteState.catOrder)&&remoteState.catOrder.length&&!customCatOrder.length){
    customCatOrder=remoteState.catOrder.filter(c=>!deletedCats[c]);
  }
  customNames={...(remoteState.names||{}),...customNames};

  const rDelChs=remoteState.deleted||{};
  Object.keys(rDelChs).forEach(k=>{if(!tombstones.restoredCh[k])deletedChs[k]=1;});

  const seen=new Set(addedChs.map(c=>c.id));
  (remoteState.added||[]).forEach(c=>{if(c&&c.id&&!seen.has(c.id)&&!deletedChs[c.id])addedChs.push(c);});

  const rWatched=remoteState.watched||{};
  Object.entries(rWatched).forEach(([id,ts])=>{
    const rTs=Number(ts)||0,unwTs=Number(tombstones.unwatched[id]||0);
    if(rTs>unwTs&&rTs>(Number(watchedMap[id])||0)){
      watchedMap[id]=rTs;
      delete watchLaterMap[id];delete ignoredMap[id];
    }
  });

  const rHist=remoteState.watchHistory||{};
  Object.entries(rHist).forEach(([id,item])=>{
    if(!item||!item.id)return;
    const rTs=Number(item.watchedAt||0),unwTs=Number(tombstones.unwatched[id]||0);
    if(rTs>unwTs&&(!watchHistoryMap[id]||rTs>(Number(watchHistoryMap[id].watchedAt)||0))){
      watchHistoryMap[id]=item;
    }
  });

  const rIgn=remoteState.ignored||{};
  Object.entries(rIgn).forEach(([id,ts])=>{
    const rTs=Number(ts)||0,unignTs=Number(tombstones.unignored[id]||0);
    if(rTs>unignTs&&!watchedMap[id]&&rTs>(Number(ignoredMap[id])||0)){
      ignoredMap[id]=rTs;
      delete watchLaterMap[id];
    }
  });

  const rWL=remoteState.watchLater||{};
  Object.entries(rWL).forEach(([id,item])=>{
    if(!item||!item.id)return;
    const rTs=Number(item.savedAt||0),unwlTs=Number(tombstones.unwl[id]||0),wTs=Number(watchedMap[id]||0);
    if(rTs>unwlTs&&rTs>wTs&&!ignoredMap[id]&&(!watchLaterMap[id]||rTs>(Number(watchLaterMap[id].savedAt)||0))){
      watchLaterMap[id]=item;
    }
  });

  persistLocalMaps();
}

// PRIVATE GITHUB REPO API (NO-STORE + BLOB FALLBACK FOR >1MB FILES)
async function fetchPrivateRaw(path,tok){
  const res=await fetch(`${getDataApi()}/contents/${path}?t=${Date.now()}`,{
    cache:"no-store",
    headers:{Authorization:`Bearer ${tok}`,Accept:"application/vnd.github.raw+json"}
  });
  if(res.ok)return res.text();
  if(res.status===404)return null;
  if(res.status===403||res.status===422){
    const dirRes=await fetch(`${getDataApi()}/contents/?t=${Date.now()}`,{
      cache:"no-store",
      headers:{Authorization:`Bearer ${tok}`,Accept:"application/vnd.github+json"}
    });
    if(dirRes.ok){
      const items=await dirRes.json();
      const entry=Array.isArray(items)?items.find(x=>x.name===path):null;
      if(entry&&entry.sha){
        const blobRes=await fetch(`${getDataApi()}/git/blobs/${entry.sha}`,{
          cache:"no-store",
          headers:{Authorization:`Bearer ${tok}`,Accept:"application/vnd.github.raw+json"}
        });
        if(blobRes.ok)return blobRes.text();
      }
    }
  }
  throw new Error(`GitHub API ${res.status} (${path})`);
}

function buildCSVText(){
  const lines=["Channel Id,Channel Url,Channel Title,Category"];
  getMergedChannels().forEach(ch=>{const cat=getCategory(ch.id,ch.csvCat),safe=ch.title.includes(",")?`"${ch.title.replace(/"/g,'""')}"`:ch.title;lines.push(`${ch.id},${ch.url},${safe},${cat==="Uncategorized"?"":cat}`);});
  return lines.join("\n");
}

async function putRepoFile(path,text,headers,msg,knownSha=null){
  const url=`${getDataApi()}/contents/${path}`;
  let sha=knownSha;
  if(!sha){
    const mRes=await fetch(`${url}?t=${Date.now()}`,{cache:"no-store",headers});
    if(mRes.ok){const meta=await mRes.json();sha=meta.sha||null;}
  }
  const body={message:msg,content:btoa(unescape(encodeURIComponent(text)))};if(sha)body.sha=sha;
  const res=await fetch(url,{method:"PUT",headers,body:JSON.stringify(body)});if(!res.ok)throw new Error("Save failed");
}

async function syncAll(silent){
  const tok=getToken(!silent);if(!tok)return;
  if(!navigator.onLine){setPendingSync(true);if(!silent)alert("Abhi internet offline hai — online aate hi apne aap sync ho jayega.");return;}
  if(isSyncingNow)return;
  isSyncingNow=true;updateOwnerModeUI();
  try{
    const headers={Authorization:`Bearer ${tok}`,Accept:"application/vnd.github+json"};
    let remoteSha=null;
    try{
      const metaRes=await fetch(`${getDataApi()}/contents/state.json?t=${Date.now()}`,{cache:"no-store",headers});
      if(metaRes.ok){
        const meta=await metaRes.json();
        remoteSha=meta.sha||null;
        if(meta.content){
          const decoded=decodeURIComponent(escape(atob(String(meta.content).replace(/\s/g,""))));
          mergeRemoteState(JSON.parse(decoded));
        }
      }
    }catch(_){}

    const payload=JSON.stringify({
      cats:customCats,catList:customCatList,catOrder:customCatOrder,deletedCats,names:customNames,added:addedChs,deleted:deletedChs,
      watched:Object.fromEntries(Object.entries(watchedMap).sort((a,b)=>b[1]-a[1]).slice(0,4000)),
      watchHistory:Object.fromEntries(Object.entries(watchHistoryMap).sort((a,b)=>(b[1].watchedAt||0)-(a[1].watchedAt||0)).slice(0,1000)),
      ignored:Object.fromEntries(Object.entries(ignoredMap).sort((a,b)=>b[1]-a[1]).slice(0,4000)),
      watchLater:Object.fromEntries(Object.entries(watchLaterMap).sort((a,b)=>(b[1].savedAt||0)-(a[1].savedAt||0)).slice(0,1000))
    });
    await putRepoFile("state.json",payload,headers,"Sync feed state",remoteSha);
    await putRepoFile("subscriptions.csv",buildCSVText(),headers,"Sync subscriptions");
    isSyncingNow=false;
    setPendingSync(false);
    refreshUI();
  }catch(_){
    isSyncingNow=false;
    setPendingSync(true);
    if(!silent)alert("Sync failed — private repo naam aur token permissions check karein.");
  }
}

// CATEGORY-WISE & FULL WORKFLOW UPDATE (WAITS FOR REAL COMPLETION)
function openUpdateChoiceModal(){
  const cat=selectedTab;
  document.getElementById("updChoiceTitle").textContent="↻ Feed Update Karein";
  document.getElementById("updCatOnlyTitle").textContent=`📁 Sirf "${cat}" Update Karein`;
  document.getElementById("updCatOnlyDesc").textContent=`Is category ke channels ~15–25 sec me update honge (baaki categories safe rahengi)`;
  pushModalHistory();
  const m=document.getElementById("updateChoiceModal");m.classList.add("open");focusFirstIn(m);
}
function closeUpdateChoiceModal(){document.getElementById("updateChoiceModal").classList.remove("open");}

function triggerUpdate(){
  const tok=getToken(true);if(!tok)return;
  if(!navigator.onLine){alert("Internet offline hai — online hone par update karein.");return;}
  if(!onlyWatchLater&&!onlyHistory&&selectedTab!=="All"&&selectedTab!=="Uncategorized"){
    openUpdateChoiceModal();
    return;
  }
  startWorkflowUpdate("");
}

async function startWorkflowUpdate(categoryName=""){
  closeUpdateChoiceModal();
  const tok=getToken(true);if(!tok)return;
  const btn=document.getElementById("manualUpdBtn");btn.disabled=true;btn.textContent="...";
  const cleanCat=(categoryName&&categoryName!=="All"&&categoryName!=="Uncategorized")?categoryName:"";
  const prevUpdatedAt=lastFeedUpdatedAt;
  const dispatchTime=Date.now()-5000;
  try{
    const headers={Authorization:`Bearer ${tok}`,Accept:"application/vnd.github+json"};
    const body={ref:"main"};
    if(cleanCat)body.inputs={category:cleanCat};
    const res=await fetch(`${getDataApi()}/actions/workflows/update.yml/dispatches`,{method:"POST",headers,body:JSON.stringify(body)});
    if(!res.ok&&res.status!==204)throw new Error("Dispatch failed");
    showToast(cleanCat?`"${cleanCat}" update chal raha hai...`:"Sabhi categories update ho rahi hain (~2 min)...",null);
    let sec=0;
    const timer=setInterval(async()=>{
      sec+=6;btn.textContent=`${sec}s`;if(sec<12)return;
      try{
        const runs=await fetch(`${getDataApi()}/actions/workflows/update.yml/runs?per_page=3&t=${Date.now()}`,{cache:"no-store",headers}).then(r=>r.json());
        const list=runs.workflow_runs||[];
        const activeRun=list.find(r=>new Date(r.created_at).getTime()>=dispatchTime)||list[0];
        if(activeRun&&activeRun.status==="completed"){
          clearInterval(timer);
          if(activeRun.conclusion==="success"){
            await new Promise(r=>setTimeout(r,2000));
            await loadFeedData();
            btn.disabled=false;btn.textContent="↻";
            showToast(cleanCat?`✅ "${cleanCat}" update ho gaya!`:"✅ Sabhi categories update ho gayin!",null);
          }else{
            btn.disabled=false;btn.textContent="↻";
            alert(`Workflow "${activeRun.conclusion}" ke saath band hua — GitHub Actions logs check karein.`);
          }
          return;
        }
        if(sec>=360){
          clearInterval(timer);
          await loadFeedData();
          btn.disabled=false;btn.textContent="↻";
          if(lastFeedUpdatedAt&&lastFeedUpdatedAt!==prevUpdatedAt)showToast("✅ Feed update ho gaya!",null);
          else showToast("⏳ Abhi bhi GitHub par chal raha hai — 1 min baad reload karein.",null);
        }
      }catch(_){}
    },6000);
  }catch(_){btn.disabled=false;btn.textContent="↻";alert("Update start nahi ho paya. Private repo me Actions: Read & Write check karein.");}
}

function parseCSVLine(line){
  const res=[];let cur="",inQ=false;
  for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"')inQ=!inQ;else if(ch===','&&!inQ){res.push(cur);cur="";}else cur+=ch;}
  res.push(cur);return res;
}

const vidBtn=document.getElementById("videosToggle"),shBtn=document.getElementById("shortsToggle");
const syncFilterBtns=()=>{vidBtn.classList.toggle("active",showVideos);shBtn.classList.toggle("active",showShorts);};
syncFilterBtns();
vidBtn.addEventListener("click",()=>{if(showVideos&&!showShorts){showVideos=false;showShorts=true;}else showVideos=!showVideos;syncFilterBtns();refreshUI();});
shBtn.addEventListener("click",()=>{if(showShorts&&!showVideos){showShorts=false;showVideos=true;}else showShorts=!showShorts;syncFilterBtns();refreshUI();});
document.getElementById("searchInput").addEventListener("input",()=>{renderNavigationAndFilters();renderVideos();});

function applyParsedFeed(data,csvText,remoteState,isOfflineCache=false){
  if(remoteState)mergeRemoteState(remoteState);
  lastFeedUpdatedAt=data.updated_at||lastFeedUpdatedAt;
  allVideos=data.videos||[];csvChannels=[];lastUploadMap={};videoCatMap={};
  if(data.channel_last_upload&&typeof data.channel_last_upload==="object"){
    Object.entries(data.channel_last_upload).forEach(([cid,pub])=>{if(cid&&pub)lastUploadMap[cid]=pub;});
  }
  const titleToId={};
  csvText.split(/\r?\n/).forEach(line=>{
    if(!line.trim())return;
    const cols=parseCSVLine(line),cid=(cols[0]||"").trim();
    if(!cid||cid.toLowerCase()==="channel id")return;
    const url=(cols[1]||`http://www.youtube.com/channel/${cid}`).trim(),title=(cols[2]||cid).trim();
    let csvCat=(cols[3]||"").trim();if(csvCat&&deletedCats[csvCat])csvCat="";
    csvChannels.push({id:cid,url,title,csvCat});titleToId[title.toLowerCase()]=cid;
  });
  allVideos.forEach(v=>{
    if(!v.channel_id)v.channel_id=titleToId[(v.channel||"").toLowerCase()]||v.channel;
    if(v.channel_id&&v.category&&v.category!=="Uncategorized"&&!deletedCats[v.category])videoCatMap[v.channel_id]=v.category;
    if(v.channel_id&&v.published){
      const cur=lastUploadMap[v.channel_id];
      if(!cur||cur==="NONE"||v.published>cur)lastUploadMap[v.channel_id]=v.published;
    }
  });
  csvChannels.forEach(ch=>{if(!ch.csvCat&&videoCatMap[ch.id])ch.csvCat=videoCatMap[ch.id];});
  const catNote=data.last_updated_category?` (${data.last_updated_category})`:"";
  document.getElementById("metaText").textContent=`${isOfflineCache?"📴 Offline • ":"🔒 "}${getMergedChannels().length} ch • Updated ${timeAgo(data.updated_at)}${catNote}`;
  refreshUI();
}

async function loadFeedData(silent=false){
  applyTvModeClass();updateOwnerModeUI();
  const tok=getToken(false);
  if(!tok){
    document.getElementById("metaText").textContent="Private Repo Not Connected";
    renderPrivateConnectPrompt();
    return;
  }

  const cachedVidStr=localStorage.getItem(FEED_CACHE_KEY);
  const cachedCsvStr=localStorage.getItem(CSV_CACHE_KEY)||"";
  if(cachedVidStr&&!allVideos.length){
    try{applyParsedFeed(JSON.parse(cachedVidStr),cachedCsvStr,null,!navigator.onLine);}catch(_){}
  }

  if(!navigator.onLine){
    if(!cachedVidStr){
      document.getElementById("metaText").textContent="Offline";
      renderPrivateConnectPrompt("Internet offline hai aur abhi koi cached feed save nahi hai.");
    }
    return;
  }

  try{
    const [vidRaw,csvRaw,stateRaw]=await Promise.all([
      fetchPrivateRaw("videos.json",tok),
      fetchPrivateRaw("subscriptions.csv",tok).catch(()=>cachedCsvStr),
      fetchPrivateRaw("state.json",tok).catch(()=>null)
    ]);
    if(!vidRaw)throw new Error("Private repo me videos.json nahi mila — pehle workflow run karein.");
    try{localStorage.setItem(FEED_CACHE_KEY,vidRaw);}catch(_){}
    if(csvRaw)try{localStorage.setItem(CSV_CACHE_KEY,csvRaw);}catch(_){}

    const data=JSON.parse(vidRaw);
    const remoteState=stateRaw?JSON.parse(stateRaw):null;
    applyParsedFeed(data,csvRaw||"",remoteState,false);

    if(pendingSync)syncAll(true);
    if(!silent&&isTvModeActive())setTimeout(()=>document.querySelector(".tv-tile")?.focus({preventScroll:true}),120);
  }catch(err){
    if(cachedVidStr){
      try{applyParsedFeed(JSON.parse(cachedVidStr),cachedCsvStr,null,true);return;}catch(_){}
    }
    document.getElementById("metaText").textContent="Connection Error";
    renderPrivateConnectPrompt(err.message||"Private repo se data load nahi ho paya.");
  }
}

loadFeedData();
