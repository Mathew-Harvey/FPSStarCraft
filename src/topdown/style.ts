// The belt's and round map's styles, added to the page from code once, so style.css (which other branches edit) is not touched.
// Sizes are in HUD pixels: the HUD is laid out 900 tall and scaled to the window.

const CSS = `
.hud .td-belt{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);width:max-content;display:flex;align-items:center;gap:12px;height:88px;padding:0 14px 0 8px;
  background:linear-gradient(#211c27,#141119);border:3px solid var(--ink);border-radius:8px;box-shadow:inset 0 0 0 2px #3b3140,inset 0 3px 0 2px #4b3f4c,4px 4px 0 var(--ink);pointer-events:none;white-space:nowrap}
.td-belt[hidden]{display:none}
.td-hit{position:absolute;inset:-3px;z-index:-1}
.td-sep{width:0;height:58px;border-left:2px dashed #45394a}
/* picked */
.td-pick{position:relative;flex:none;width:270px;height:72px;overflow:hidden;font-family:var(--cond)}
.td-face{position:absolute;left:0;top:0;width:72px;height:72px;border:3px solid var(--ink);border-radius:6px;background:#2b2740;overflow:hidden;box-shadow:inset 0 0 0 2px #514564}
.td-face img{width:100%;height:100%;object-fit:cover;display:block;transform:scale(1.7);transform-origin:50% 16%}.td-pick.bld .td-face img{transform:none;object-fit:contain}
.td-info{position:absolute;left:82px;right:0;top:0}
.td-nm{display:block;font-family:var(--display);font-weight:400;font-size:21px;line-height:1;text-transform:uppercase;color:var(--paper);overflow:hidden;text-overflow:ellipsis;-webkit-text-stroke:.14em var(--ink);paint-order:stroke fill}
.td-hp{position:relative;height:15px;margin-top:6px;background:#2a1a18;border:2px solid var(--ink);border-radius:3px;overflow:hidden}
.td-hp i{position:absolute;left:0;top:0;bottom:0;background:var(--grn)}
.td-hp i.lo{background:var(--red)}
.td-hp span{position:absolute;inset:0;text-align:center;font-size:12px;font-weight:700;line-height:11px;color:var(--paper);-webkit-text-stroke:.25em var(--ink);paint-order:stroke fill;letter-spacing:.04em}
.td-en{height:7px;margin-top:3px;background:#1d1626;border:2px solid var(--ink);border-radius:3px;overflow:hidden}.td-en i{display:block;height:100%;background:#c58bff}
.td-st{display:block;margin-top:3px;font-style:normal;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.td-st.bad{color:#ff8a7a}.td-st.good{color:var(--teal)}
.td-many{display:grid;grid-template-columns:repeat(6,40px);grid-auto-rows:36px;gap:0 4px}
.td-pp{position:relative;width:40px;height:34px;border:2px solid var(--ink);border-radius:4px;background:#2b2740;overflow:hidden}
.td-pp img{width:100%;height:30px;object-fit:cover;object-position:50% 18%;display:block;transform:scale(1.45);transform-origin:50% 22%}
.td-pp i{position:absolute;left:0;right:0;bottom:0;height:4px;background:#140d0c}.td-pp i b{display:block;height:100%;background:var(--grn)}.td-pp i b.lo{background:var(--red)}
.td-more{display:flex;align-items:center;justify-content:center;font-family:var(--display);font-size:17px;color:var(--paper);border:2px dashed #5a4b5e;border-radius:4px;height:34px}
.td-pick .queue{position:absolute;left:66px;bottom:0;display:flex;gap:4px}
.td-pick .qs{position:relative;width:36px;height:36px;border:2px solid var(--ink);border-radius:4px;background:#2a1a18;overflow:hidden}
.td-pick .qs.none{background:rgba(42,26,24,.35);border:2px dashed #5a4b4e}
.td-pick .qs img{width:100%;height:100%;object-fit:cover;display:block;transform:scale(1.9);transform-origin:50% 16%}
.td-pick .qs span{display:none}
.td-pick .qs em{position:absolute;inset:0;border-radius:2px;background:conic-gradient(transparent var(--p,0deg),rgba(14,13,20,.6) 0)}
.td-pick.bld .td-face{width:60px;height:60px}.td-pick.bld .td-info{left:66px}.td-pick.bld .td-hp{margin-top:3px;height:12px}.td-pick.bld .td-hp span{font-size:11px;line-height:8px}
.td-pick.bld .td-nm{font-size:18px}
.td-none{display:flex;flex-direction:column;justify-content:center;height:72px;gap:2px;font-size:15px;font-weight:700;letter-spacing:.04em}
.td-none .td-nm{font-size:18px;margin-bottom:2px}
/* the slots */
.td-card{display:flex;align-items:center;gap:12px;flex:none}
.td-grp{display:flex;align-items:center;gap:6px;flex-wrap:wrap;max-width:660px}
.td-card .cb{position:relative;width:56px;height:56px;border:3px solid var(--ink);border-radius:6px;background:radial-gradient(circle at 42% 36%,#3d3443,#1d1923 78%);box-shadow:inset 0 0 0 2px #4d4050,2px 3px 0 var(--ink);pointer-events:none}
.td-card .cb>img{position:absolute;left:4px;top:4px;width:42px;height:42px;object-fit:contain}
.td-card .td-a{width:62px;height:62px}.td-card .td-a>img{left:3px;top:3px;width:50px;height:50px}
.td-card .td-a>img.pt,.td-card .td-m>img.pt{left:0;top:0;width:100%;height:100%;object-fit:cover;object-position:50% 10%;border-radius:3px}
.td-card .td-a>img.mk{left:auto;top:auto;right:-6px;bottom:-6px;width:24px;height:24px}
.td-card .td-m{width:58px;height:58px}
.td-card .cb .k{position:absolute;left:-5px;top:-7px;z-index:2;font-family:var(--display);font-size:13px;line-height:16px;min-width:19px;padding:0 4px;text-align:center;background:var(--yel);color:var(--ink);border:2px solid var(--ink);border-radius:3px;box-shadow:1px 1px 0 var(--ink)}
.td-card .cb.on{border-color:var(--cyan);box-shadow:inset 0 0 0 2px var(--cyan),0 0 10px rgba(126,240,255,.55),2px 3px 0 var(--ink)}
.td-card .cb.pf{outline:3px solid var(--yel);outline-offset:2px}
.td-card .cb.off>img{opacity:.32;filter:grayscale(1)}.td-card .cb.off .k{background:var(--muted)}
.td-card .cb .cd{position:absolute;inset:0;border-radius:3px;background:conic-gradient(rgba(10,9,14,.8) var(--p,360deg),rgba(10,9,14,0) 0)}
.td-card .cb .cdn{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-decoration:none;font-family:var(--display);font-size:24px;color:var(--paper);-webkit-text-stroke:.16em var(--ink);paint-order:stroke fill}
.td-card .cb .n{position:absolute;right:-5px;top:-7px;font-style:normal;font-size:11px;font-weight:700;line-height:14px;padding:0 3px;background:var(--paper);color:var(--ink);border:2px solid var(--ink);border-radius:3px}
.td-card .cb .c{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:center;gap:5px;font-style:normal;font-size:12px;font-weight:700;line-height:13px;background:rgba(14,13,20,.82);border-radius:0 0 3px 3px}
.td-card .cb .c b{color:var(--ore)}.td-card .cb .c b::before{content:'◆';font-size:8px;margin-right:1px;vertical-align:1px}
.td-card .cb .c i{font-style:normal;color:#c58bff}.td-card .cb .c i::before{content:'●';font-size:8px;margin-right:1px;vertical-align:1px}
.td-card .cb.off .c b,.td-card .cb.off .c i{color:#ff8a7a}
.td-card .cb .nm{display:none;position:absolute;left:50%;bottom:100%;transform:translate(-50%,-8px);font-style:normal;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;padding:0 4px;background:var(--ink);color:var(--paper);white-space:nowrap}
.td-alt .td-card .cb .nm{display:block}
.td-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.td-card .cb.blink{animation:tdBlink .45s ease-out}
@keyframes tdBlink{0%{box-shadow:inset 0 0 0 30px rgba(255,255,255,.85),0 0 16px #fff}100%{box-shadow:inset 0 0 0 2px #4d4050,2px 3px 0 var(--ink)}}
/* the round button */
.td-jumpw{display:flex;flex-direction:column;align-items:center;width:150px;margin:-36px 0 0 2px;gap:2px}
.td-card .cb.td-jump{width:96px;height:96px;border-radius:50%;border:4px solid var(--ink);background:radial-gradient(circle at 40% 32%,#3f3546,#1a1620 70%);box-shadow:inset 0 0 0 3px #7a6650,inset 0 0 0 7px #241e29,3px 4px 0 var(--ink);display:flex;align-items:center;justify-content:center}
.td-jump b{font-family:var(--display);font-weight:400;font-size:22px;line-height:.92;text-align:center;text-transform:uppercase;color:var(--paper);-webkit-text-stroke:.14em var(--ink);paint-order:stroke fill}
.td-card .td-jump .k{left:50%;top:-11px;transform:translateX(-50%)}
.td-card .cb.td-jump.fight{box-shadow:inset 0 0 0 3px var(--yel),inset 0 0 0 7px #3a2a10,0 0 0 3px rgba(255,194,26,.35),3px 4px 0 var(--ink);animation:tdGlow 1s ease-in-out infinite alternate}
@keyframes tdGlow{to{box-shadow:inset 0 0 0 3px #fff1b0,inset 0 0 0 7px #4a3510,0 0 18px 4px rgba(255,194,26,.7),3px 4px 0 var(--ink)}}
.td-lead{margin:0;font-size:13px;font-weight:700;letter-spacing:.03em;color:var(--yel);-webkit-text-stroke:.25em var(--ink);paint-order:stroke fill}
/* the key hint chip, the hover card, the hints, the aim line */
.td-help{position:absolute;right:-12px;top:-14px;width:26px;height:26px;border-radius:50%;background:var(--paper);color:var(--ink);border:3px solid var(--ink);font-family:var(--display);font-size:17px;line-height:20px;text-align:center;box-shadow:2px 2px 0 var(--ink)}
.td-tip{position:absolute;bottom:100%;margin-bottom:14px;width:280px;padding:8px 12px 10px;background:rgba(14,13,20,.94);border:3px solid var(--ink);border-radius:6px;box-shadow:inset 0 0 0 2px #4b3f4c,4px 4px 0 var(--ink);white-space:normal;font-family:var(--cond)}
.td-tip[hidden]{display:none}
.td-tip h5{margin:0;font-family:var(--display);font-weight:400;font-size:20px;line-height:1.05;text-transform:uppercase;color:var(--paper)}
.td-tip h5 .k{font-size:13px;padding:0 5px;margin-left:6px;vertical-align:3px;border-width:2px;box-shadow:none}
.td-tip p{margin:4px 0 0;font-size:15px;font-weight:600;line-height:1.2;color:#d8d0de}
.td-tip p.cost{color:var(--ore);font-weight:700}.td-tip p.why{color:#ff8a7a;font-weight:700}
.td-keys{position:absolute;left:50%;bottom:100%;margin-bottom:14px;transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;gap:6px 16px;width:760px;padding:8px 14px;background:rgba(14,13,20,.9);border:3px solid var(--ink);border-radius:6px;font-size:14px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.td-keys .k{font-size:14px;padding:0 6px;border-width:2px;box-shadow:none;margin-right:4px}
.td-keys[hidden]{display:none}
.td-aim{position:absolute;left:50%;bottom:100%;margin-bottom:14px;transform:translateX(-50%);font-size:15px;white-space:nowrap;background:rgba(14,13,20,.88);padding:4px 12px 6px;border:3px solid var(--ink);border-radius:5px;color:var(--yel)}
.td-aim b{color:var(--paper)}
.td-aim[hidden]{display:none}
/* groups */
.td-groups{position:absolute;left:6px;bottom:100%;margin-bottom:8px;display:flex;gap:6px}
.td-gc{position:relative;display:flex;align-items:center;gap:3px;height:34px;padding:0 6px 0 2px;background:rgba(14,13,20,.9);border:2px solid var(--ink);border-radius:5px;box-shadow:inset 0 0 0 2px #3b3140,2px 2px 0 var(--ink);font-family:var(--display);color:var(--paper)}
.td-gc>b{font-weight:400;font-size:15px;min-width:16px;text-align:center;color:var(--yel)}
.td-gc img{width:26px;height:26px;object-fit:cover;border:2px solid var(--ink);border-radius:3px;background:#2b2740}
.td-gc>span{font-size:16px;line-height:1}
.td-gc i{position:absolute;left:4px;right:4px;bottom:2px;height:3px;background:#140d0c}.td-gc i em{display:block;height:100%;background:var(--grn)}
.td-gc.on{box-shadow:inset 0 0 0 2px var(--cyan),2px 2px 0 var(--ink)}
.td-gc.hurt{animation:tdHurt .5s ease-out infinite}
@keyframes tdHurt{0%{background:rgba(160,30,26,.95)}100%{background:rgba(14,13,20,.9)}}
/* the feed sits above the picked block while the belt is up, two lines a box at most */
.hud.cmdv.td-slim .feed{top:auto;bottom:150px;left:28px;width:400px;gap:6px}
.hud.cmdv.td-slim .feed div{font-size:17px;max-height:58px;overflow:hidden;padding:3px 12px 4px 9px}
.hud.cmdv.td-slim .feed b{font-size:12px}
/* from above the first-person hurt haze is off; the round button's rim pulses red while the body left behind is being hurt */
.hud.cmdv.td-top #hurt,.hud.cmdv.td-top #hurtDir{display:none!important}
.td-belt.td-hurt .td-card .cb.td-jump{animation:tdRim 1.2s ease-in-out infinite}
@keyframes tdRim{0%,100%{box-shadow:inset 0 0 0 3px var(--red),inset 0 0 0 7px #3a1414,3px 4px 0 var(--ink)}50%{box-shadow:inset 0 0 0 4px #ff8a7a,inset 0 0 0 8px #5a1a16,0 0 16px 4px rgba(255,75,58,.75),3px 4px 0 var(--ink)}}
/* the squad's question box from above: a small card at the left above the belt (320 x 96), the feed above it, the goal list away */
.hud.cmdv.td-slim .callout{left:28px;top:auto;bottom:146px;width:320px;height:96px;margin-left:0;overflow:hidden}
.hud.cmdv.td-slim .callout .frame{width:46px;height:46px;border-width:3px;box-shadow:3px 3px 0 var(--mag)}
.hud.cmdv.td-slim .callout .bub{left:56px;width:264px;height:96px;box-sizing:border-box;padding:3px 9px 0;font-size:13px;line-height:1.1;border-width:3px;box-shadow:none;overflow:hidden}
.hud.cmdv.td-slim .callout .bub::before{left:-14px;top:14px;border-width:7px}
.hud.cmdv.td-slim .callout .bub h5{font-size:10px;margin:0}
.hud.cmdv.td-slim .callout #callText{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden}
.hud.cmdv.td-slim .callout .ckeys{gap:8px;margin-top:3px;font-size:11px;letter-spacing:.04em}
.hud.cmdv.td-slim .callout .ckeys b{font-size:12px;padding:0 5px;border-width:2px;box-shadow:none;margin-right:3px}
.hud.cmdv.td-slim .callout .tm{height:3px}
.hud.cmdv.td-slim:has(#callout:not([hidden])) .feed{bottom:256px}
.hud.cmdv.td-slim:has(#callout:not([hidden])) .objs{display:none}
/* the round map */
.hud.cmdv.td-round .mini{display:none}
.td-mini{display:none;left:26px;top:20px;width:214px;height:214px;border-radius:50%;border:4px solid var(--ink);background:#0b0a0f;overflow:hidden;box-shadow:inset 0 0 0 2px var(--paper),4px 5px 0 var(--ink)}
.td-round .td-mini{display:block}
.td-mini canvas{display:block;width:100%;height:100%;border-radius:50%}
.td-mnote{display:none;left:26px;top:240px;width:214px;text-align:center;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--yel);-webkit-text-stroke:.25em var(--ink);paint-order:stroke fill}
.td-round .td-mnote.on{display:block}
`;
let done = false;
export function addStyle() { if (done || typeof document === 'undefined') return; done = true; const s = document.createElement('style'); s.id = 'tdStyle'; s.textContent = CSS; document.head.appendChild(s); }
