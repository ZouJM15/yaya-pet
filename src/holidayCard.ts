import { HOLIDAY_CARDS, WINTER_GIFT_RUBIES, type HolidayCardId } from './wardrobe';
import './holidayCard.css';

export interface HolidayCardSpec {
  id: HolidayCardId;
  zhTitle: string;
  salutation: string;
  body: string;
  closing: string;
  imageUrl: string;
}

const CARD_IMAGES: Record<HolidayCardId, string> = {
  midnight: new URL('./assets/cards/card-midnight.jpg', import.meta.url).href,
  emerald: new URL('./assets/cards/card-emerald.jpg', import.meta.url).href,
  ivory: new URL('./assets/cards/card-ivory.jpg', import.meta.url).href,
};

const SYLUS_SIGNATURE_URL = new URL('./assets/cards/sylus-signature.png', import.meta.url).href;
const LETTER_IMAGES: Record<HolidayCardId, string> = {
  midnight: new URL('./assets/cards/letter-midnight.png', import.meta.url).href,
  emerald: new URL('./assets/cards/letter-emerald.png', import.meta.url).href,
  ivory: new URL('./assets/cards/letter-ivory.png', import.meta.url).href,
};

export const HOLIDAY_CARD_SPECS: Record<HolidayCardId, HolidayCardSpec> = {
  midnight: {
    id: 'midnight',
    zhTitle: '雪夜黑胶',
    salutation: '亲爱的小狸花：',
    body: [
      '人类总喜欢给寻常日子按上各种名目，好让自己有理由许愿。',
      '俗套归俗套，但如果是陪你一起，倒也不赖。',
      '窗外的雪下得挺大，留声机里的曲子还剩半面。',
      '别把自己绷得太紧，把胆子放大点，想做什么尽管往前走，',
      '至于风雪和退路，有我在，你只管往前看。',
    ].join('\n'),
    closing: '冬安。',
    imageUrl: CARD_IMAGES.midnight,
  },
  emerald: {
    id: 'emerald',
    zhTitle: '冬日庄园',
    salutation: '亲爱的小狸花：',
    body: [
      '听说冬夜里许的愿，要够炽热才不会被风雪吹散。',
      '那就祝我面前的你，新的一年依然活得恣意、明朗、毫无顾忌。',
      '想要什么就去摘，想去哪里就尽管去。',
      '哪怕前路是深渊还是风雪，只要你回头，',
      '我的地盘和炉火，永远为你亮着。',
    ].join('\n'),
    closing: '愿你永远热烈自由。',
    imageUrl: CARD_IMAGES.emerald,
  },
  ivory: {
    id: 'ivory',
    zhTitle: '暗点礼匣',
    salutation: '亲爱的小狸花：',
    body: [
      '树上挂满亮晶晶的玩意儿，倒确实挺像你会喜欢的东西。',
      '过去这一年，你比自己想象的要耀眼得多。',
      '别总惦记着那些还没走完的路，今晚就当是给自己放个假。',
      '毕竟哪怕只有二十一克灵魂，也该被好好偏爱。',
      '剩下的日子还长，我的规矩没变：往前走，别回头。',
    ].join('\n'),
    closing: '岁末顺遂。',
    imageUrl: CARD_IMAGES.ivory,
  },
};

function leftCrestSvg(id: HolidayCardId): string {
  if (id === 'midnight') {
    return `<svg class="holiday-left-crest" viewBox="0 0 160 160" aria-hidden="true">
      <defs>
        <linearGradient id="gramGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#faecc0"/>
          <stop offset="55%" stop-color="#d4a74e"/>
          <stop offset="100%" stop-color="#9e7428"/>
        </linearGradient>
      </defs>
      <path d="M98 30 C118 28 134 45 128 66 C122 84 103 87 95 94 L112 96 L116 126 H44 L48 96 L64 94 C64 76 74 52 98 30 Z" fill="#fbf9f5" stroke="#dbe5ee" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M62 88 C68 72 82 54 100 35 C115 36 127 50 122 66 C108 74 90 80 74 90 Z" fill="url(#gramGold)"/>
      <ellipse cx="111" cy="50.5" rx="11.5" ry="18.5" transform="rotate(-34 111 50.5)" fill="#876124" opacity="0.52"/>
      <ellipse cx="111" cy="50.5" rx="8" ry="13.5" transform="rotate(-34 111 50.5)" fill="#5a3f15" opacity="0.58"/>
      <path d="M64 96 C55 96 54 84 62 84 L74 87" fill="none" stroke="url(#gramGold)" stroke-width="3.6" stroke-linecap="round"/>
      <ellipse cx="81" cy="96" rx="25" ry="5.5" fill="#2c3a4c"/>
      <ellipse cx="81" cy="96" rx="9" ry="2.2" fill="#c7524a"/>
      <circle cx="81" cy="96" r="1.5" fill="#faecc0"/>
      <path d="M48 100 H112 L116 124 H44 Z" fill="#7c9db8" stroke="#dbe5ee" stroke-width="1.2"/>
      <rect x="52" y="104" width="56" height="16" rx="2" fill="#fbf9f5" opacity="0.88"/>
      <rect x="70" y="108.5" width="20" height="7" rx="1.5" fill="url(#gramGold)"/>
      <rect x="40" y="123" width="80" height="5" rx="2.5" fill="#5e7f9c"/>
      <path d="M52 44 L54 51 L61 53 L54 55 L52 62 L50 55 L43 53 L50 51 Z" fill="url(#gramGold)"/>
      <circle cx="42" cy="68" r="2" fill="#7c9db8" opacity="0.7"/>
      <circle cx="122" cy="84" r="2" fill="#d4a74e" opacity="0.75"/>
    </svg>`;
  }
  if (id === 'emerald') {
    return `<svg class="holiday-left-crest" viewBox="0 0 160 160" aria-hidden="true">
      <defs>
        <linearGradient id="treeGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#faecc0"/>
          <stop offset="55%" stop-color="#d4a74e"/>
          <stop offset="100%" stop-color="#9e7428"/>
        </linearGradient>
      </defs>
      <path d="M80 34 L102 68 L94 68 L113 94 L103 94 L124 121 H36 L57 94 L47 94 L66 68 L58 68 Z" fill="#fbf9f5" stroke="#d9e5de" stroke-width="2" stroke-linejoin="round"/>
      <path d="M80 41 L97 66 Q88 63 80 66 Q72 63 63 66 Z" fill="#32634c"/>
      <path d="M80 57 L107 91 Q94 87 80 91 Q66 87 53 91 Z" fill="#25513c"/>
      <path d="M80 76 L117 117 Q98 112 80 117 Q62 112 43 117 Z" fill="#1b402f"/>
      <path d="M65 66 Q72.5 69 80 66 Q87.5 69 95 66 M56 91 Q68 94.5 80 91 Q92 94.5 104 91 M46 117 Q63 121 80 117 Q97 121 114 117" fill="none" stroke="#fbf9f5" stroke-width="2.6" stroke-linecap="round"/>
      <rect x="75" y="119" width="10" height="14" rx="2" fill="#8b694a"/>
      <circle cx="73" cy="76" r="2.8" fill="#b32638"/><circle cx="90" cy="80" r="2.6" fill="#b32638"/>
      <circle cx="65" cy="103" r="3" fill="#b32638"/><circle cx="84" cy="98" r="2.7" fill="#b32638"/><circle cx="99" cy="105" r="2.8" fill="#b32638"/>
      <circle cx="82" cy="58" r="2" fill="url(#treeGold)"/><circle cx="73" cy="96" r="2" fill="url(#treeGold)"/><circle cx="92" cy="110" r="2" fill="url(#treeGold)"/>
      <path d="M80 18 L83 29.5 L94.5 32.5 L83 35.5 L80 47 L77 35.5 L65.5 32.5 L77 29.5 Z" fill="url(#treeGold)"/>
      <path d="M80 24 L81.8 30.8 L88.5 32.5 L81.8 34.2 L80 41 L78.2 34.2 L71.5 32.5 L78.2 30.8 Z" fill="#fff6da" opacity="0.7"/>
    </svg>`;
  }
  const petals = [0, 60, 120, 180, 240, 300]
    .map(
      deg => `<g transform="rotate(${deg} 80 80)">
        <path d="M80 14 L88 46 L80 62 L72 46 Z" fill="#fbf9f5" stroke="#edd9dc" stroke-width="1.2"/>
        <path d="M80 28 L93 40 L86 46 L80 40 L74 46 L67 40 Z" fill="#f1dcdf"/>
        <path d="M80 42 L86 57 L80 69 L74 57 Z" fill="#9c1f35" opacity="0.9"/>
        <circle cx="80" cy="23" r="2.2" fill="#9c1f35" opacity="0.72"/>
      </g>`,
    )
    .join('');
  return `<svg class="holiday-left-crest" viewBox="0 0 160 160" aria-hidden="true">
    <defs>
      <linearGradient id="crestGold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#f7e3a8"/>
        <stop offset="50%" stop-color="#d4aa58"/>
        <stop offset="100%" stop-color="#a87d32"/>
      </linearGradient>
    </defs>
    ${petals}
    <path d="M80 56 L84.5 73.5 L102 80 L84.5 86.5 L80 104 L75.5 86.5 L58 80 L75.5 73.5 Z" fill="url(#crestGold)"/>
    <path d="M80 64 L82.5 76.5 L95 80 L82.5 83.5 L80 96 L77.5 83.5 L65 80 L77.5 76.5 Z" fill="#fff5d6" opacity="0.65"/>
  </svg>`;
}

const GOLD_STAR_SVG = `<svg class="holiday-star-emblem" viewBox="0 0 40 40" aria-hidden="true">
  <defs>
    <linearGradient id="starGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#faecc0"/>
      <stop offset="55%" stop-color="#d4a74e"/>
      <stop offset="100%" stop-color="#9e7428"/>
    </linearGradient>
  </defs>
  <path d="M20 2 L23 16.5 L37 20 L23 23.5 L20 38 L17 23.5 L3 20 L17 16.5 Z" fill="url(#starGold)"/>
  <path d="M20 9 L21.8 18.2 L31 20 L21.8 21.8 L20 31 L18.2 21.8 L9 20 L18.2 18.2 Z" fill="#fff7dc" opacity="0.7"/>
</svg>`;

export function pickRandomHolidayCard(): HolidayCardId {
  return HOLIDAY_CARDS[Math.floor(Math.random() * HOLIDAY_CARDS.length)];
}

export interface HolidayCardOptions {
  replayOnly?: boolean;
  onClaim?: () => boolean | Promise<boolean>;
  onClose?: () => void;
}

let dismissActiveCard: (() => void) | undefined;

// Separate IDs keep the three metallic highlights independent.
function cardBack(index: number) {
  const id = 'plume-' + index;
  const rays = Array.from({length: 36}, (_, n) =>
    '<path d="M0 -10V-58" transform="rotate(' + n * 10 + ')"/>').join('');
  return `<svg viewBox="0 0 200 300" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${id}-gold" x2=".82" y2="1">
        <stop stop-color="#b47240"/><stop offset=".28" stop-color="#ffdf93"/>
        <stop offset=".49" stop-color="#c98b50"/><stop offset=".72" stop-color="#ffe6a5"/>
        <stop offset="1" stop-color="#b6753c"/>
      </linearGradient>
      <linearGradient id="${id}-shine" x2="0" y2="1">
        <stop stop-color="#fff9d2" stop-opacity="0"/><stop offset=".5" stop-color="#fff9d2"/>
        <stop offset="1" stop-color="#fff9d2" stop-opacity="0"/>
      </linearGradient>
      <path id="${id}-star" d="M0-11 Q1.7-1.8 11 0 Q1.7 1.8 0 11 Q-1.7 1.8-11 0 Q-1.7-1.8 0-11Z"/>
      <path id="${id}-vane" d="M5-46 C-7-38-15-23-15-11 L-10-15 L-15-7 Q-16 3-12 10 L-8 6 L-11 13 Q-9 21-3 27 L-4 20 L0 28 Q8 25 11 14 L6 17 Q14 10 14-2 L9 2 Q15-6 12-19 L9-14 C12-25 6-33 5-46Z"/>
      <clipPath id="${id}-clip"><use href="#${id}-vane"/></clipPath>
    </defs>
    <g fill="none" stroke="url(#${id}-gold)">
      <rect x=".9" y=".9" width="198.2" height="298.2" rx="12" stroke-width="1.6" opacity=".84"/>
      <rect x="6.5" y="6.5" width="187" height="287" rx="7" opacity=".85"/>
      <g stroke="#ffe9ab" stroke-width="1.3">
        <use href="#${id}-star" x="100" y="40"/>
        <use href="#${id}-star" x="100" y="264"/>
      </g>
      <g transform="translate(100 150)">
        <g stroke="#ffd781" stroke-width=".7" opacity=".27">${rays}</g>
        <circle class="plume-ring" r="59" stroke-width="1.4"/>
        <circle r="57.2" stroke-width=".55" opacity=".65"/>
      </g>
    </g>
    <g transform="translate(100 150) rotate(32)">
      <use class="plume-vane" href="#${id}-vane" fill="url(#${id}-gold)"/>
      <g clip-path="url(#${id}-clip)">
        <path fill="#ffdf88" opacity=".64" d="M5-46 Q-6-16 0 30H-20V-46Z"/>
        <path fill="none" stroke="#702035" stroke-width=".85" opacity=".84"
          d="M-11-40 Q-7-31 0-25 L9-41 M-15-34 Q-10-25-1-19 L12-36 M-16-27 Q-11-18-2-13 L14-31
             M-17-20 Q-12-11-2-7 L15-24 M-17-13 Q-11-4-2-1 L16-17 M-17-6 Q-12 2-2 5 L16-10
             M-17 1 Q-11 8-2 11 L16-3 M-16 8 Q-10 15-1 17 L16 4 M-14 15 Q-9 21 0 23 L14 12"/>
        <rect class="plume-glint" x="-19" y="-13" width="38" height="26" fill="url(#${id}-shine)"/>
      </g>
      <path d="M5-43 Q-5-14 1 43 Q0 47-1 44 Q-7-13 5-43Z" fill="#fff0b5" stroke="#8a4925" stroke-width=".5"/>
    </g>
  </svg>`;
}

export function showCardChoice(
  choose: (index: number) => HolidayCardId | undefined | Promise<HolidayCardId | undefined>,
  reveal: (card: HolidayCardId) => void,
  onClose?: () => void,
) {
  dismissActiveCard?.();
  const layer = document.createElement('div');
  layer.className = 'holiday-backdrop';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', '选择冬日来信');
  layer.innerHTML = `<div class="winter-choice">
    <button type="button" class="holiday-close" aria-label="关闭选卡">×</button>
    <h2>有一封冬日来信，等你拆开</h2>
    <div class="winter-hand">${HOLIDAY_CARDS.map((_, i) =>
      `<button type="button" class="winter-back" style="--i:${i - 1}" aria-label="第${i + 1}张贺卡">
        ${cardBack(i)}</button>`).join('')}</div>
    <p role="status">选一张喜欢的贺卡 · 选定后无法更换</p>
  </div>`;
  const buttons = [...layer.querySelectorAll<HTMLButtonElement>('.winter-back')];
  const status = layer.querySelector('p')!;
  const close = layer.querySelector<HTMLButtonElement>('.holiday-close')!;
  const cleanup = () => {
    window.removeEventListener('keydown', escape);
    layer.remove();
    dismissActiveCard = undefined;
  };
  const dismiss = () => { cleanup(); onClose?.(); };
  const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') dismiss(); };
  close.onclick = dismiss;
  buttons.forEach((button, index) => {
    button.onclick = async () => {
      if (button.disabled) return;
      buttons.forEach(b => b.disabled = true);
      status.textContent = '正在拆信…';
      const card = await Promise.resolve().then(() => choose(index)).catch(() => undefined);
      if (!layer.isConnected) return;
      if (!card) {
        status.textContent = '未能确认来信，请重试或关闭后重新打开';
        buttons.forEach(b => b.disabled = false);
        return;
      }
      button.classList.add('chosen');
      layer.classList.add('revealing');
      window.setTimeout(() => {
        if (!layer.isConnected) return;
        cleanup();
        reveal(card);
      }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 760);
    };
  });
  dismissActiveCard = dismiss;
  window.addEventListener('keydown', escape);
  document.body.append(layer);
  layer.tabIndex = -1;
  layer.focus({ preventScroll: true });
}

export function showHolidayCardModal(cardId: HolidayCardId, options: HolidayCardOptions = {}): () => void {
  const { replayOnly = false, onClaim, onClose } = options;
  const spec = HOLIDAY_CARD_SPECS[cardId];
  dismissActiveCard?.();

  let claimed = replayOnly;
  let opened = false;
  let pendingClaim: Promise<boolean> | undefined;

  const backdrop = document.createElement('div');
  backdrop.className = 'holiday-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.innerHTML = `
    <div class="holiday-shell">
      <button type="button" class="holiday-close" aria-label="关闭贺卡">×</button>
      <div class="holiday-stage">
        <div class="holiday-book">
          <div class="holiday-tilt">
            <div class="holiday-right-page holiday-paper">
              <div class="holiday-letter-sheet">
                <img class="holiday-handwriting" src="${LETTER_IMAGES[cardId]}" draggable="false"
                  alt="${spec.salutation}&#10;${spec.body}&#10;${spec.closing}" />
                <div class="holiday-sign-row">
                  <img class="holiday-signature-img" src="${SYLUS_SIGNATURE_URL}" alt="秦彻" />
                </div>
                ${GOLD_STAR_SVG}
              </div>
            </div>

            <div class="holiday-gift-bookmark" inert>
              <button type="button" class="holiday-gift-tab" aria-expanded="false" aria-label="随信附赠">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="8" width="14" height="9" rx="1.5"/>
                  <path d="M2 8h16M10 8v9M10 8C8.5 8 6.5 6.8 6.5 5.2A1.7 1.7 0 0 1 10 4.8M10 8c1.5 0 3.5-1.2 3.5-2.8A1.7 1.7 0 0 0 10 4.8"/>
                </svg>
              </button>
              <div class="holiday-gift-drawer" inert>
                <h4>随信附赠</h4>
                <ul>
                  <li>♦ <b>${WINTER_GIFT_RUBIES} 颗红宝石</b></li>
                  <li>🎄 <b>星光圣诞树 × 1</b></li>
                </ul>
                <button type="button" class="holiday-gift-status ${claimed ? 'is-claimed' : ''}">
                  ${claimed ? '已收录至衣柜' : '签收这份礼赠'}
                </button>
              </div>
            </div>

            <div class="holiday-cover-leaf" aria-hidden="true">
              <div class="holiday-cover-face holiday-cover-front" aria-label="点击翻开冬日贺卡">
                <img src="${spec.imageUrl}" alt="${spec.zhTitle}" />
              </div>
              <div class="holiday-cover-face holiday-cover-inside holiday-paper" aria-label="点击合上贺卡">
                ${leftCrestSvg(spec.id)}
              </div>
            </div>
          </div>
        </div>
        <button type="button" class="holiday-flip" aria-label="翻开冬日贺卡" aria-expanded="false"></button>
      </div>
    </div>
  `;

  const stage = backdrop.querySelector<HTMLElement>('.holiday-stage')!;
  const shell = backdrop.querySelector<HTMLElement>('.holiday-shell')!;
  const book = backdrop.querySelector<HTMLElement>('.holiday-book')!;
  const tilt = backdrop.querySelector<HTMLElement>('.holiday-tilt')!;
  const flip = backdrop.querySelector<HTMLButtonElement>('.holiday-flip')!;
  const drawer = backdrop.querySelector<HTMLElement>('.holiday-gift-drawer')!;
  const front = backdrop.querySelector<HTMLElement>('.holiday-cover-front')!;
  const bookmark = backdrop.querySelector<HTMLElement>('.holiday-gift-bookmark')!;
  const giftTab = backdrop.querySelector<HTMLButtonElement>('.holiday-gift-tab')!;
  const giftStatus = backdrop.querySelector<HTMLButtonElement>('.holiday-gift-status')!;
  const closeBtn = backdrop.querySelector<HTMLButtonElement>('.holiday-close')!;

  giftStatus.disabled = claimed;
  const doClaim = () => {
    if (claimed) return Promise.resolve(true);
    if (pendingClaim) return pendingClaim;
    giftStatus.disabled = true;
    giftStatus.textContent = '正在签收…';
    pendingClaim = Promise.resolve().then(() => onClaim?.() ?? true).catch(() => false).then(ok => {
      claimed = ok;
      giftStatus.disabled = ok;
      giftStatus.classList.toggle('is-claimed', ok);
      giftStatus.textContent = ok ? '已收录至衣柜' : '签收失败，点击重试';
      pendingClaim = undefined;
      return ok;
    });
    return pendingClaim;
  };

  const setOpen = (open: boolean) => {
    opened ||= open;
    flip.setAttribute('aria-expanded', String(open));
    flip.setAttribute('aria-label', open ? '合上贺卡' : '翻开冬日贺卡');
    bookmark.inert = !open;
    drawer.inert = true;
    book.classList.toggle('is-open', open);
    shell.classList.toggle('is-open', open);
    if (!open) {
      bookmark.classList.remove('is-expanded');
      giftTab.setAttribute('aria-expanded', 'false');
    } else {
      tilt.style.transform = 'rotateX(0deg) rotateY(0deg)';
    }
  };

  // Listen on the static outer `.holiday-stage` with rAF throttling so the 3D tilt NEVER jitters.
  let tiltRaf = 0;
  let lastX = 0, lastY = 0;
  stage.addEventListener('pointermove', e => {
    if (book.classList.contains('is-open')) return;
    lastX = e.clientX;
    lastY = e.clientY;
    if (tiltRaf) return;
    tiltRaf = requestAnimationFrame(() => {
      tiltRaf = 0;
      if (book.classList.contains('is-open')) return;
      const rect = stage.getBoundingClientRect();
      const nx = Math.max(-0.5, Math.min(0.5, (lastX - rect.left) / rect.width - 0.5));
      const ny = Math.max(-0.5, Math.min(0.5, (lastY - rect.top) / rect.height - 0.5));
      tilt.style.transform = `rotateX(${(-ny * 5).toFixed(2)}deg) rotateY(${(nx * 6).toFixed(2)}deg)`;
      front.style.setProperty('--gx', `${((nx + 0.5) * 100).toFixed(1)}%`);
      front.style.setProperty('--gy', `${((ny + 0.5) * 100).toFixed(1)}%`);
    });
  });
  stage.addEventListener('pointerleave', () => {
    if (tiltRaf) {
      cancelAnimationFrame(tiltRaf);
      tiltRaf = 0;
    }
    tilt.style.transform = 'rotateX(0deg) rotateY(0deg)';
  });

  // Keep hit testing independent of the moving 3D faces.
  flip.addEventListener('click', () => setOpen(!book.classList.contains('is-open')));

  giftTab.addEventListener('click', e => {
    e.stopPropagation();
    const expanded = bookmark.classList.toggle('is-expanded');
    drawer.inert = !expanded;
    giftTab.setAttribute('aria-expanded', String(expanded));
  });

  giftStatus.addEventListener('click', e => {
    e.stopPropagation();
    doClaim();
  });

  const close = () => {
    if (dismissActiveCard !== close) return;
    dismissActiveCard = undefined;
    window.removeEventListener('keydown', onKeyDown);
    cancelAnimationFrame(tiltRaf);
    const result = opened ? doClaim() : undefined;
    backdrop.remove();
    if (result) void result.then(() => onClose?.());
    else onClose?.();
  };

  closeBtn.addEventListener('click', close);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target === backdrop && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (!e.repeat) flip.click();
    } else if (e.key === 'Escape') {
      close();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  dismissActiveCard = close;
  document.body.appendChild(backdrop);
  // Focus the dialog itself on entry. Tab still highlights the interactive controls.
  backdrop.tabIndex = -1;
  backdrop.setAttribute('aria-label', spec.zhTitle);
  backdrop.focus({ preventScroll: true });
  return close;
}
