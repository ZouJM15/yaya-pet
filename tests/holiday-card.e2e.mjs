import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { launchBrowser } from './chrome.mjs';

const origin = 'http://127.0.0.1:14204';
const server = await createServer({ server: { host: '127.0.0.1', port: 14204 } });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let b;
try {
  await server.listen();
  b = await launchBrowser({ prefix: 'holiday', url: origin + '/card.html' });
  const resize = (width, height) => b.send('Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 1, mobile: false });
  const navigate = async (path, selector) => {
    await b.send('Page.navigate', {url:origin + path});
    for (let attempt = 0; attempt < 200; attempt++) {
      if (await b.evalJs(`location.href === '${origin + path}' && !!document.querySelector('${selector}')`)) {
        await wait(550);
        return;
      }
      await wait(150);
    }
    assert.fail('Page did not load: ' + path);
  };
  const hover = async selector => {
    const point = await b.evalJs(`(() => {
      const r = document.querySelector('${selector}').getBoundingClientRect();
      const x = r.left + r.width/2, y = r.top + r.height/2;
      return {x,y, hit:document.elementFromPoint(x,y)?.closest('${selector}') != null};
    })()`);
    assert.ok(point?.hit, selector + JSON.stringify(point));
    const { x, y } = point;
    await b.send('Input.dispatchMouseEvent', {type:'mouseMoved',x,y});
    return {x,y};
  };
  const click = async selector => {
    const {x,y} = await hover(selector);
    for (const type of ['mousePressed','mouseReleased']) {
      await b.send('Input.dispatchMouseEvent', {type,x,y,button:'left',clickCount:1});
    }
  };
  for (const [id,w,h] of [['midnight',1280,720],['ivory',800,540],['emerald',360,350]]) {
    await resize(w,h);
    await navigate('/card.html?card='+id, '.holiday-flip');
    assert.equal(await b.evalJs("getComputedStyle(document.querySelector('.holiday-flip')).outlineStyle"),'none');
    await click('.holiday-flip');
    await wait(900);
    assert.equal(await b.evalJs("!!document.querySelector('.holiday-book.is-open')"),true);
    for (const selector of ['.holiday-close', '.holiday-gift-tab']) {
      await hover(selector);
      await wait(200);
      assert.deepEqual(await b.evalJs(`(() => {
        const control = document.querySelector('${selector}');
        const backdrop = getComputedStyle(document.querySelector('.holiday-backdrop'));
        const style = getComputedStyle(control);
        return [control.matches(':hover'), backdrop.backdropFilter, style.filter, style.transform];
      })()`), [true, 'none', 'none', 'none'], id + selector);
    }
    await click('.holiday-gift-tab');
    await wait(300);
    await click('.holiday-gift-status');
    assert.equal(await b.evalJs("!!document.querySelector('.holiday-gift-status.is-claimed')"),true);
    await click('.holiday-flip');
    await wait(900);
    assert.equal(await b.evalJs("!!document.querySelector('.holiday-book.is-open')"),false);
    await click('.holiday-close');
    assert.equal(await b.evalJs("!!document.querySelector('.holiday-backdrop')"),false);
    console.log(id,w,h,'OK');
  }
  await resize(880,610);
  for (let i=1;i<=3;i++) {
    await navigate('/card.html?card=choose&attempt='+i, '.winter-hand');
    await wait(350);
    await click('.winter-back:nth-child('+i+')');
    await wait(1250);
    assert.equal(await b.evalJs("document.querySelector('.holiday-cover-front img')?.alt"),
      ['雪夜黑胶','冬日庄园','暗点礼匣'][i-1]);
    await click('.holiday-close');
  }
  const claims = await b.evalJs(`(async()=>{
    const {showHolidayCardModal} = await import('/src/holidayCard.ts');
    let signed = 0;
    const open = () => showHolidayCardModal('ivory', {onClaim:()=>{signed++;return true}});
    const close = open();
    close();
    await new Promise(r=>setTimeout(r,10));
    const unopened = signed;
    const closeAgain = open();
    document.querySelector('.holiday-flip').click();
    document.querySelector('.holiday-flip').click();
    closeAgain();
    await new Promise(r=>setTimeout(r,10));
    return [unopened,signed];
  })()`);
  assert.deepEqual(claims,[0,1]);
  await resize(306,460);
  await navigate('/menu.html', '.wardrobe');
  for (const pane of ['appearance','wardrobe','interact','system']) {
    const overflow = await b.evalJs(`(()=>{
      document.querySelectorAll('[data-tab]').forEach(tab=>tab.classList.toggle('active',tab.dataset.tab==='${pane}'));
      document.querySelectorAll('[data-pane]').forEach(p=>p.classList.toggle('hidden',p.dataset.pane!=='${pane}'));
      const body=document.querySelector('.kuro-body');
      return body.scrollWidth-body.clientWidth;
    })()`);
    assert.equal(overflow,0,pane);
    if (pane === 'wardrobe') {
      const layout = await b.evalJs(`(async()=>{
        const {bindWardrobe} = await import('/src/wardrobe.ts');
        const root = document.querySelector('.wardrobe');
        window.RealClock = Date;
        window.Date = class extends RealClock { constructor(){ super(2026,11,23); } };
        window.lettersOpened = [];
        const ui = bindWardrobe(root,true,()=>{}, {onLetter: letter => window.lettersOpened.push(letter.season)});
        window.ui = ui;
        ui.show(true);
        await document.fonts.ready;
        const rect = selector => root.querySelector(selector).getBoundingClientRect();
        const sw = rect('.wardrobe-swatches');
        const art = rect('[data-card=scarf] i');
        const label = rect('[data-card=scarf] .wardrobe-name');
        return [sw.bottom < label.top, Math.abs(sw.y + sw.height/2 - art.y - art.height/2)<1,
          root.querySelectorAll('[data-cat] svg').length,
          [...root.querySelectorAll('.wardrobe-cat-icon')].every(el=>el.offsetWidth===12),
          root.querySelector('.wardrobe-replay').hidden];
      })()`);
      assert.deepEqual(layout,[true,true,4,true,true]);
      if (process.env.WARDROBE_SHOTS) {
        const { writeFile } = await import('node:fs/promises');
        const { data } = await b.send('Page.captureScreenshot',{format:'png'});
        await writeFile(process.env.WARDROBE_SHOTS, Buffer.from(data,'base64'));
      }
      await b.evalJs(`(()=>{
        window.atDay = (y,m,d) => {
          window.Date = class extends RealClock { constructor(){ super(y,m-1,d); } };
          ui.refreshSeason();
        };
        atDay(2026,12,23);
        document.querySelector('[data-piece=treeDesk]').scrollIntoView({block:'center'});
      })()`);
      await click('[data-piece=treeDesk]');
      const reminder = () => b.evalJs("document.querySelector('.tree-prompt:not([hidden])')?.dataset.reminder");
      assert.equal(await reminder(),'soon');
      if (process.env.TREE_SHOT) {
        const {writeFile} = await import('node:fs/promises');
        const {data} = await b.send('Page.captureScreenshot',{format:'png'});
        await writeFile(process.env.TREE_SHOT,Buffer.from(data,'base64'));
      }
      await click('[data-tree-action=hide]');
      assert.equal(await b.evalJs('ui.getOutfit().desk'),undefined);
      assert.equal(await b.evalJs('atDay(2026,12,24);ui.getOutfit().desk'),'treeDesk');
      await click('[data-piece=treeDesk]');
      assert.equal(await reminder(),'gift');
      await click('[data-tree-action=keep]');
      await b.evalJs("ui.drawLetter(()=>'ivory');");
      await click('[data-piece=treeDesk]');
      assert.equal(await reminder(),'letter');
      await click('[data-tree-action=hide]');
      assert.equal(await b.evalJs('atDay(2027,1,3);ui.getOutfit().desk'),undefined);
      assert.equal(await b.evalJs(`(()=>{
        atDay(2026,12,23);
        const envelope=document.querySelector('.wardrobe-replay');
        envelope.click();
        return envelope.hidden && envelope.disabled && envelope.offsetWidth===0 && !lettersOpened.length;
      })()`),true);
      await b.evalJs('window.Date=RealClock;atDay(2026,12,24);window.Date=RealClock;');
      const archive = await b.evalJs(`(()=>{
        const RealDate = Date;
        const draw = year => {
          window.Date = class extends RealDate { constructor(){ super(year,11,25); } };
          ui.drawLetter(()=>'ivory');
        };
        try {
          const envelope = document.querySelector('.wardrobe-replay');
          draw(2026);
          if (envelope.hidden) return [];
          envelope.click();
          draw(2027);
          envelope.click();
          document.querySelector('[data-season="2026"]').click();
          envelope.click();
          document.querySelector('[data-season="2027"]').click();
          return lettersOpened;
        } finally { window.Date = RealDate; }
      })()`);
      assert.deepEqual(archive,[2026,2026,2027]);
    }
    console.log(pane,'OK');
  }
} finally {
  b?.close();
  await server.close();
}
