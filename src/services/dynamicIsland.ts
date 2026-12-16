import { GOJIRA_CONFIG } from '../config/machConfig';
import type { DynamicIslandPayload, GojiraUser } from '../types/gojira';
import { isMachApkRuntime, requestOverlayPermission } from './machBridge';

function escAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildOverlaySpecForMessage(
  msg: DynamicIslandPayload,
  currentUser: GojiraUser | null
) {
  const safeName = escAttr(msg.peerName);
  const safeText = escAttr(msg.text);
  const safeInitial = escAttr((msg.peerName || 'G').charAt(0).toUpperCase());
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(msg.avatarColor) ? msg.avatarColor : '#8f4a43';

  const configJson = JSON.stringify({
    threadId: msg.threadId,
    peerId: msg.peerId,
    peerName: msg.peerName,
    myId: currentUser?.userId || 'me',
    myName: currentUser?.name || 'You',
    myPhone: currentUser?.phoneE164 || '',
    accountId: GOJIRA_CONFIG.accountId,
    projectSlug: GOJIRA_CONFIG.projectSlug,
    browserKey: GOJIRA_CONFIG.notifyBrowserKey,
  }).replace(/</g, '\\u003c');

  const code = `
<div class="di-card" id="diRoot">
  <div class="di-compact" id="diCompact">
    <div class="di-left">
      <div class="di-av" style="background:${safeColor}">${safeInitial}</div>
      <div class="di-meta">
        <div class="di-title"><span class="di-dot"></span><span>${safeName}</span></div>
        <div class="di-preview">${safeText}</div>
      </div>
    </div>
    <button type="button" class="di-pill-btn" id="btnExpand">Reply</button>
  </div>
  <div class="di-expanded" id="diExpanded" style="display:none">
    <div class="di-exp-head">
      <div class="di-left">
        <div class="di-av sm" style="background:${safeColor}">${safeInitial}</div>
        <div>
          <div class="di-name">${safeName}</div>
          <div class="di-sub">${safeText}</div>
        </div>
      </div>
      <div class="di-head-actions">
        <button type="button" class="di-icon-btn" id="btnOpenChat" title="Open">↗</button>
        <button type="button" class="di-icon-btn" id="btnDismiss">✕</button>
      </div>
    </div>
    <div class="di-chips">
      <button type="button" class="di-chip" data-quick="Got it 👍">Got it 👍</button>
      <button type="button" class="di-chip" data-quick="On my way!">On my way!</button>
      <button type="button" class="di-chip" data-quick="Call you shortly">Call shortly</button>
    </div>
    <form class="di-form" id="diForm">
      <input type="text" id="diInput" class="di-input" placeholder="Reply to ${safeName}..." autocomplete="off" />
      <button type="submit" id="diSend" class="di-send-btn">Send</button>
    </form>
  </div>
</div>
  `.trim();

  const css = `
*{box-sizing:border-box;margin:0;padding:0;font-family:-apple-system,"Outfit",system-ui,sans-serif;-webkit-tap-highlight-color:transparent;}
body{background:transparent;overflow:hidden;}
.di-card{width:100%;height:100%;background:linear-gradient(165deg,rgba(26,20,19,0.96),rgba(14,10,10,0.98));border:1px solid rgba(250,218,214,0.22);border-radius:26px;color:#fffaf9;padding:8px 12px;box-shadow:0 18px 44px rgba(15,8,7,0.68);transition:all 0.34s cubic-bezier(0.34,1.35,0.64,1);overflow:hidden;}
.di-compact{display:flex;align-items:center;justify-content:space-between;gap:10px;height:100%;}
.di-left{display:flex;align-items:center;gap:9px;min-width:0;flex:1;}
.di-av{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;color:#fff;flex-shrink:0;box-shadow:0 2px 8px rgba(0,0,0,0.3);}
.di-av.sm{width:34px;height:34px;font-size:14px;}
.di-meta{min-width:0;flex:1;}
.di-title{display:flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;color:#fffaf9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.di-dot{width:7px;height:7px;border-radius:50%;background:#32d74b;box-shadow:0 0 8px #32d74b;animation:diPulse 1.8s infinite ease-in-out;flex-shrink:0;}
.di-preview{font-size:11px;color:#d6c4c2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px;}
.di-pill-btn{border:none;background:#fadad6;color:#2c1513;font-size:11.5px;font-weight:700;border-radius:999px;padding:6px 12px;cursor:pointer;flex-shrink:0;}
.di-pill-btn:active{transform:scale(0.92);}
.di-expanded{display:flex;flex-direction:column;gap:8px;padding:4px 2px;animation:diFadeIn 0.28s cubic-bezier(0.22,1.15,0.36,1) both;}
.di-exp-head{display:flex;align-items:center;justify-content:space-between;gap:8px;}
.di-name{font-size:14px;font-weight:700;color:#fffaf9;}
.di-sub{font-size:11.5px;color:#d6c4c2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:210px;}
.di-head-actions{display:flex;gap:5px;flex-shrink:0;}
.di-icon-btn{width:26px;height:26px;border-radius:50%;border:none;background:rgba(255,255,255,0.12);color:#fffaf9;font-size:12px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;}
.di-chips{display:flex;gap:6px;overflow-x:auto;}
.di-chip{border:none;background:rgba(250,218,214,0.14);color:#fadad6;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;}
.di-chip:active{transform:scale(0.94);}
.di-form{display:flex;align-items:center;gap:6px;}
.di-input{flex:1;min-width:0;border:1px solid rgba(255,255,255,0.16);background:rgba(255,255,255,0.08);color:#fffaf9;border-radius:999px;padding:8px 12px;font-size:12.5px;outline:none;}
.di-input::placeholder{color:#b7a2a0;}
.di-send-btn{border:none;background:#fadad6;color:#2c1513;border-radius:999px;padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;flex-shrink:0;}
.di-send-btn.sent{background:#32d74b;color:#052611;}
@keyframes diPulse{0%,100%{transform:scale(1);opacity:0.85;}50%{transform:scale(1.3);opacity:1;}}
@keyframes diFadeIn{from{opacity:0;transform:translateY(6px) scale(0.96);}to{opacity:1;transform:none;}}
  `.trim();

  const js = `
(function(){
  var CFG = ${configJson};
  var compactEl = document.getElementById('diCompact');
  var expandedEl = document.getElementById('diExpanded');
  var btnExpand = document.getElementById('btnExpand');
  var btnDismiss = document.getElementById('btnDismiss');
  var btnOpenChat = document.getElementById('btnOpenChat');
  var diForm = document.getElementById('diForm');
  var diInput = document.getElementById('diInput');
  var diSend = document.getElementById('diSend');
  var isExpanded = false;

  function expandIsland(){
    if(isExpanded) return;
    isExpanded = true;
    compactEl.style.display = 'none';
    expandedEl.style.display = 'flex';
    if(window.Mach && window.Mach.haptics){ try{ window.Mach.haptics.impact('light'); }catch(e){} }
    if(window.Mach && window.Mach.overlay && window.Mach.overlay.resize){
      window.Mach.overlay.resize(356, 174);
    }
    setTimeout(function(){ try{ diInput && diInput.focus(); }catch(e){} }, 120);
  }

  function submitReply(text){
    var clean = String(text || '').trim();
    if(!clean) return;
    diSend.textContent = 'Sent ✓';
    diSend.classList.add('sent');
    if(window.Mach && window.Mach.haptics){ try{ window.Mach.haptics.impact('medium'); }catch(e){} }
    try{
      if(window.Mach && window.Mach.overlay && window.Mach.overlay.postMessage){
        window.Mach.overlay.postMessage({
          type: 'gojira_island_reply',
          threadId: CFG.threadId,
          peerId: CFG.peerId,
          peerName: CFG.peerName,
          text: clean
        });
      }
      if(window.Mach && window.Mach.notify && window.Mach.notify.send){
        window.Mach.notify.send({
          userId: CFG.peerId,
          title: CFG.myName,
          body: clean,
          route: '?thread=' + encodeURIComponent(CFG.threadId),
          customLayout: 'card',
          accentColor: '#8f4a43',
          data: {
            type: 'gojira_msg',
            threadId: CFG.threadId,
            msgId: 'm-di-' + Date.now(),
            senderId: CFG.myId,
            senderName: CFG.myName,
            senderPhone: CFG.myPhone,
            text: clean,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }
        });
      }
    }catch(e){}
    setTimeout(function(){
      try{ window.Mach && window.Mach.overlay && window.Mach.overlay.dismiss && window.Mach.overlay.dismiss(); }catch(e){}
    }, 900);
  }

  if(compactEl) compactEl.onclick = expandIsland;
  if(btnExpand) btnExpand.onclick = function(e){ e.stopPropagation(); expandIsland(); };
  if(btnDismiss) btnDismiss.onclick = function(e){
    e.stopPropagation();
    try{ window.Mach && window.Mach.overlay && window.Mach.overlay.dismiss(); }catch(err){}
  };
  if(btnOpenChat) btnOpenChat.onclick = function(e){
    e.stopPropagation();
    try{ window.Mach && window.Mach.overlay && window.Mach.overlay.openApp('?thread=' + encodeURIComponent(CFG.threadId)); }catch(err){}
  };
  var chips = document.querySelectorAll('.di-chip');
  for(var i=0;i<chips.length;i++){
    chips[i].onclick = function(){ submitReply(this.getAttribute('data-quick')); };
  }
  if(diForm) diForm.onsubmit = function(e){
    e.preventDefault();
    submitReply(diInput ? diInput.value : '');
  };
})();
  `.trim();

  return {
    code,
    css,
    js,
    widthDp: 272,
    heightDp: 54,
    persistAcrossReload: true,
    interactive: true,
  };
}

export async function showNativeReplyDynamicIsland(
  msg: DynamicIslandPayload,
  currentUser: GojiraUser | null,
  promptIfMissing = false
): Promise<{ shown: boolean; reason?: string }> {
  if (!isMachApkRuntime() || !window.Mach?.overlay?.show) {
    return { shown: false, reason: 'web-runtime' };
  }
  try {
    let perm = await window.Mach.overlay.hasPermission?.();
    let granted = Boolean(perm?.granted ?? perm);
    if (!granted && promptIfMissing) {
      granted = await requestOverlayPermission();
    }
    if (!granted) {
      return { shown: false, reason: 'overlay-permission-required' };
    }
    const spec = buildOverlaySpecForMessage(msg, currentUser);
    await window.Mach.overlay.show(spec);
    return { shown: true };
  } catch (err: any) {
    return { shown: false, reason: err?.message || 'overlay-failed' };
  }
}

export async function dismissNativeDynamicIsland(): Promise<void> {
  if (!isMachApkRuntime()) return;
  try {
    await window.Mach.overlay?.dismiss?.();
  } catch {
    // ignore
  }
}
