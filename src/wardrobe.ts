export const pieces = {
  santa: { name: '歪歪圣诞帽', slot: 'head', cost: 0 },
  antlers: { name: '圣诞小鹿帽', slot: 'head', cost: 20 },
  scarf: { name: '羊绒围巾', slot: 'neck', cost: 20 },
  bell: { name: '金铃铛', slot: 'neck', cost: 10 },
  bow: { name: '绅士领结', slot: 'neck', cost: 15 },
  crown: { name: '绯红王冠', slot: 'head', cost: 40 },
  scarfStripe: { name: '羊绒围巾', slot: 'neck', cost: 20 },
  treeDesk: { name: '星光圣诞树', slot: 'desk', cost: 0 },
} as const;
export type Piece = keyof typeof pieces;
export type Slot = 'head' | 'neck' | 'desk';
export type Category = 'all' | Slot;
export type Outfit = Partial<Record<Slot, Piece>>;
export type HolidayCardId = 'midnight' | 'emerald' | 'ivory';
export const HOLIDAY_CARDS: readonly HolidayCardId[] = ['midnight', 'emerald', 'ivory'];
export const WINTER_GIFT_RUBIES = 30;

const ids = Object.keys(pieces) as Piece[];
const SCARF_VARIANTS: readonly Piece[] = ['scarf', 'scarfStripe'];
const interval = 500;
const reward = 2;
const key = 'yaya.wardrobe.v1';

export type WinterGiftRecord = { season: number; card: HolidayCardId; claimedAt?: number };
type Save = { total: number; rubies: number; owned: Piece[]; outfit: Outfit; letters: WinterGiftRecord[]; winterGift?: WinterGiftRecord;
  deal?: { season: number; order: HolidayCardId[] };
  treeVisible?: boolean; autoTreeSeason?: number;
};

/** Winter holiday gift window: Dec 24 through Jan 15 of the following year. */
export function getWinterSeason(date: Date = new Date()): number | null {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const y = date.getFullYear();
  if (m === 12 && d >= 24) return y;
  if (m === 1 && d <= 15) return y - 1;
  return null;
}

/** Apply mutual-exclusion rules: `antlers` (full-wrap hood with chin bow) conflicts with all `neck` pieces. */
export function applyPiece(base: Outfit, id: Piece, toggle = true): Outfit {
  const next: Outfit = { ...base };
  const { slot } = pieces[id];
  if (toggle && next[slot] === id) {
    delete next[slot];
    return next;
  }
  next[slot] = id;
  if (id === 'antlers') delete next.neck;
  else if (slot === 'neck' && next.head === 'antlers') delete next.head;
  return next;
}

/** Return the currently equipped piece that would be replaced by equipping `id`, if any. */
export function getConflict(outfit: Outfit, id: Piece): Piece | undefined {
  const { slot } = pieces[id];
  const sameSlot = outfit[slot];
  if (sameSlot && sameSlot !== id) {
    // Switching color variants inside the merged cashmere scarf card is not a conflict.
    if (!(SCARF_VARIANTS.includes(id) && SCARF_VARIANTS.includes(sameSlot))) return sameSlot;
  }
  if (id === 'antlers' && outfit.neck) return outfit.neck;
  if (slot === 'neck' && outfit.head === 'antlers') return 'antlers';
  return undefined;
}

function defaultSave(): Save {
  return { letters: [], total: 0, rubies: 0, owned: ['santa'], outfit: { head: 'santa' } };
}

function normalizeOwned(owned: Piece[]): Piece[] {
  const set = new Set<Piece>(owned);
  set.add('santa');
  // Buying either cashmere scarf color grants both variants.
  if (set.has('scarf') || set.has('scarfStripe')) {
    set.add('scarf');
    set.add('scarfStripe');
  }
  return [...set];
}

function restore(storage?: Storage): Save {
  if (storage) for (const path of [key, key + '.backup']) {
    try {
      const s = JSON.parse(storage.getItem(path) ?? 'null') as Save;
      if (!s || !Number.isSafeInteger(s.total) || s.total < 0 ||
          !Number.isSafeInteger(s.rubies) || s.rubies < 0 || !Array.isArray(s.owned) ||
          !s.owned.every(id => ids.includes(id)) || !s.outfit ||
          !Object.entries(s.outfit).every(([slot, id]) => s.owned.includes(id) && pieces[id].slot === slot)) continue;
      // Migrate the previous single claimed letter on the next save.
      s.letters = (Array.isArray(s.letters) ? s.letters : s.winterGift ? [s.winterGift] : [])
        .filter(item => item && Number.isInteger(item.season) && HOLIDAY_CARDS.includes(item.card));
      delete s.winterGift;
      s.owned = normalizeOwned(s.owned);
      // Old unlocked trees used outfit.desk. Before unlocking, the tree was always on.
      if (typeof s.treeVisible !== 'boolean') {
        s.treeVisible = !s.owned.includes('treeDesk') || s.outfit.desk === 'treeDesk';
      }
      delete s.outfit.desk;
      const pending = Number(storage.getItem(key + '.count'));
      if (Number.isSafeInteger(pending) && pending > s.total &&
          Math.floor(pending / interval) === Math.floor(s.total / interval)) s.total = pending;
      return s;
    } catch { /* Try the other copy. */ }
  }
  return defaultSave();
}

export class Collection {
  private storage?: Storage;
  state: Save;
  preview?: Piece;
  failed = false;

  constructor(storage?: Storage) {
    this.storage = storage;
    this.state = restore(storage);
    if (!storage) {
      // Web preview starts with free Santa hat + sparkling Christmas tree on stage.
      this.state.outfit = { head: 'santa', desk: 'treeDesk' };
    } else if (!storage.getItem(key)) {
      this.save(this.state);
    }
  }

  private save(next: Save): boolean {
    if (!this.storage) return false;
    try {
      const data = JSON.stringify(next);
      this.storage.setItem(key, data);
      this.state = next;
      this.failed = false;
      try { this.storage.setItem(key + '.backup', data); } catch { /* Primary committed. */ }
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }

  stroke(): boolean {
    if (!this.storage) return false;
    const s = this.state;
    s.total++;
    if (s.total % interval === 0) {
      s.rubies += reward;
      this.save(s);
      return true;
    }
    if (this.failed) this.save(s);
    else try { this.storage.setItem(key + '.count', String(s.total)); }
    catch { this.failed = true; }
    return false;
  }

  isOwned(id: Piece): boolean {
    if (SCARF_VARIANTS.includes(id)) {
      return this.state.owned.includes('scarf') || this.state.owned.includes('scarfStripe');
    }
    return this.state.owned.includes(id);
  }

  get outfit(): Outfit {
    const base = this.preview ? applyPiece(this.state.outfit, this.preview, false) : { ...this.state.outfit };
    if (this.storage && this.state.treeVisible !== false) base.desk = 'treeDesk';
    return base;
  }

  // A season starts in December; earned letters remain readable after January.
  availableLetters(now = new Date()) {
    const latest = now.getFullYear() - (now.getMonth() === 11 && now.getDate() >= 24 ? 0 : 1);
    return this.state.letters.filter(item => item.season <= latest);
  }

  refreshTree(now = new Date()): boolean {
    const season = getWinterSeason(now);
    if (!this.storage || season === null || this.state.autoTreeSeason === season) return false;
    // An existing letter means an upgraded installation already saw this season.
    const treeVisible = this.currentLetter(now) ? this.state.treeVisible !== false : true;
    return this.save({ ...this.state, treeVisible, autoTreeSeason: season });
  }

  treeReminder(now = new Date()) {
    if (!this.storage || !this.outfit.desk) return;
    if (this.canReceiveWinterGift(now) && !this.currentLetter(now)) return 'gift';
    if (this.availableLetters(now).some(item => item.claimedAt === undefined)) return 'letter';
    if (now.getMonth() === 11 && now.getDate() < 24) return 'soon';
  }

  /** Whether `treeDesk` has been gifted and unlocked into the user's wardrobe. */
  isTreeUnlocked(): boolean {
    return !this.storage || this.state.letters.some(item => item.claimedAt !== undefined) || this.state.owned.includes('treeDesk');
  }

  currentLetter(now = new Date()) {
    const season = getWinterSeason(now);
    return this.state.letters.find(item => item.season === season);
  }

  canReceiveWinterGift(now = new Date()): boolean {
    return !!this.storage && getWinterSeason(now) !== null && this.currentLetter(now)?.claimedAt === undefined;
  }

  prepareDeal(now = new Date()): number | undefined {
    const season = getWinterSeason(now);
    if (!this.storage || season === null || this.currentLetter(now)) return;
    const deal = this.state.deal;
    if (deal?.season === season && Array.isArray(deal.order) && deal.order.length === HOLIDAY_CARDS.length &&
        HOLIDAY_CARDS.every(id => deal.order.includes(id))) return season;
    const order = [...HOLIDAY_CARDS];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (this.save({ ...this.state, deal: { season, order } })) return season;
  }

  chooseLetter(season: number, index: number, now = new Date()): HolidayCardId | undefined {
    const deal = this.state.deal;
    if (season !== getWinterSeason(now) || !deal || deal.season !== season ||
        !Number.isInteger(index) || index < 0 || index >= HOLIDAY_CARDS.length) return;
    const card = deal.order[index];
    if (!HOLIDAY_CARDS.includes(card)) return;
    return this.drawLetter(() => card, now)?.card;
  }

  drawLetter(pick: () => HolidayCardId, now = new Date()): WinterGiftRecord | undefined {
    const season = getWinterSeason(now);
    if (!this.storage || season === null) return;
    const existing = this.currentLetter(now);
    if (existing) return existing;
    const letter = { season, card: pick() };
    if (this.save({ ...this.state, letters: [letter, ...this.state.letters] })) return letter;
  }

  claimWinterGift(season: number, card: HolidayCardId, now = new Date()): boolean {
    const s = this.state;
    const letter = this.availableLetters(now).find(item => item.season === season);
    if (!this.storage || !letter || letter.card !== card || letter.claimedAt !== undefined) return false;
    return this.save({
      ...s,
      rubies: s.rubies + WINTER_GIFT_RUBIES,
      owned: s.owned.includes('treeDesk') ? s.owned : [...s.owned, 'treeDesk'],
      letters: s.letters.map(item => item === letter ? { ...item, claimedAt: now.getTime() } : item),
    });
  }

  /** Click a piece card: wear/toggle if owned (or web), otherwise live free try-on. */
  select(id: Piece): void {
    const s = this.state;
    if (!this.storage) {
      s.outfit = applyPiece(s.outfit, id, true);
    } else if (id === 'treeDesk') {
      this.save({ ...s, treeVisible: s.treeVisible === false });
    } else if (!this.isOwned(id)) {
      this.preview = this.preview === id ? undefined : id;
    } else {
      this.preview = undefined;
      this.save({ ...s, outfit: applyPiece(s.outfit, id, true) });
    }
  }

  /** Directly purchase and equip an unowned piece (used by hover-to-buy button). */
  buy(id: Piece): boolean {
    const s = this.state;
    if (!this.storage || id === 'treeDesk' || this.isOwned(id) || s.rubies < pieces[id].cost) return false;
    const unlocked: Piece[] = SCARF_VARIANTS.includes(id) ? ['scarf', 'scarfStripe'] : [id];
    const owned = normalizeOwned([...s.owned, ...unlocked]);
    const outfit = applyPiece(s.outfit, id, false);
    const ok = this.save({ ...s, rubies: s.rubies - pieces[id].cost, owned, outfit });
    if (ok) this.preview = undefined;
    return ok;
  }

  confirm(): void {
    if (this.preview) this.buy(this.preview);
  }

  /** Reset ONLY yaya's worn head/neck accessories (restores original collar & tuft), leaving desk props untouched. */
  reset(): void {
    this.preview = undefined;
    const next: Outfit = {};
    if (this.state.outfit.desk) next.desk = this.state.outfit.desk;
    if (this.storage) this.save({ ...this.state, outfit: next });
    else this.state.outfit = next;
  }
}

interface WardrobeCardDef {
  key: string;
  slot: Slot;
  variants: readonly Piece[];
  label: string;
  catIcon: 'head' | 'headNeck' | 'neck' | 'desk';
}

const CARDS: readonly WardrobeCardDef[] = [
  { key: 'santa', slot: 'head', variants: ['santa'], label: '歪歪圣诞帽', catIcon: 'head' },
  { key: 'antlers', slot: 'head', variants: ['antlers'], label: '圣诞小鹿帽', catIcon: 'headNeck' },
  { key: 'crown', slot: 'head', variants: ['crown'], label: '绯红王冠', catIcon: 'head' },
  { key: 'scarf', slot: 'neck', variants: ['scarf', 'scarfStripe'], label: '羊绒围巾', catIcon: 'neck' },
  { key: 'bell', slot: 'neck', variants: ['bell'], label: '金铃铛', catIcon: 'neck' },
  { key: 'bow', slot: 'neck', variants: ['bow'], label: '绅士领结', catIcon: 'neck' },
  { key: 'treeDesk', slot: 'desk', variants: ['treeDesk'], label: '星光圣诞树', catIcon: 'desk' },
];

function categoryIconSvg(kind: Category | 'headNeck'): string {
  const shapes = {
    all: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    head: '<path d="M4.8 16 3 6l5.3 4L12 4l3.7 6L21 6l-1.8 10zM6 20h12"/>',
    headNeck: '<path d="M4.8 16 3 6l5.3 4L12 4l3.7 6L21 6l-1.8 10zM6 20h12"/><circle cx="12" cy="12.5" r="1" fill="currentColor"/>',
    neck: '<path d="M10 10C5 5 2 5 2 9v6c0 4 3 4 8-1m4-4c5-5 8-5 8-1v6c0 4-3 4-8-1"/><rect x="10" y="9" width="4" height="6" rx="1.5"/>',
    desk: '<path d="M12 2 5 11h3l-5 7h18l-5-7h3zM12 18v4"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[kind]}</svg>`;
}

function iconBgPos(id: Piece): string {
  const i = ids.indexOf(id);
  return `${(i * 100) / (ids.length - 1)}% 50%`;
}

const treeReminders = {
  soon: ['鸦鸦正在悄悄准备圣诞惊喜。平安夜，圣诞树会带着礼物回来，记得点点它哦。', '先留着'],
  gift: ['等等，树下还有一份属于你的礼物！点点桌面上的圣诞树，拆开看看吧。', '去拆礼物'],
  letter: ['还有一份礼物等你签收。收起圣诞树后，也可以从衣柜里的信封领取哦。', '去签收'],
} as const;

export function wardrobeMarkup(): string {
  const tabs: [Category, string][] = [
    ['all', '全部'],
    ['head', '头饰'],
    ['neck', '颈饰'],
    ['desk', '场景'],
  ];
  return `<div class="deck-pane kuro-pane hidden" data-pane="wardrobe">
    <section class="kuro-card wardrobe" data-web-card="wardrobe">
      <div class="wardrobe-balance">
        <b>红宝石</b>
        <button type="button" class="wardrobe-help" aria-label="红宝石获取与购买说明" aria-describedby="ruby-rules">?</button>
        <div role="tooltip" id="ruby-rules">键鼠操作 ${interval} 次，获得 ${reward} 颗红宝石。<br>悬停未拥有的装扮即可购买。</div>
        <span>收藏</span>
      </div>
      <div class="wardrobe-count"><progress aria-label="下一次红宝石奖励进度" max="500" value="0"></progress><span>次</span></div>
      <div class="wardrobe-tabs" role="tablist">${tabs.map(([cat, name], idx) =>
        `<button type="button" role="tab" data-cat="${cat}" aria-selected="${idx === 0}">${categoryIconSvg(cat)}${name}</button>`
      ).join('')}</div>
      <div class="wardrobe-grid">${CARDS.map(card => {
        const primary = card.variants[0];
        const swatches = card.variants.length > 1
          ? `<div class="wardrobe-swatches">${card.variants.map((vid, vi) =>
              `<button type="button" class="swatch swatch-${vid}" data-variant="${vid}" aria-pressed="${vi === 0}" title="${vid === 'scarf' ? '奶霜白' : '红金条纹'}"></button>`
            ).join('')}</div>`
          : '';
        const replay = card.key === 'treeDesk'
          ? `<button type="button" hidden class="wardrobe-replay" data-replay-card="true" title="冬日来信">✉</button>`
          : '';
        const catTitle = card.catIcon === 'head' ? '头饰' : card.catIcon === 'headNeck' ? '头饰 + 颈饰' : card.catIcon === 'neck' ? '颈饰' : '场景';
        return `<div class="wardrobe-item" data-card="${card.key}" data-slot="${card.slot}">
          ${swatches}
          <span class="wardrobe-cat-icon ${card.catIcon === 'headNeck' ? 'is-combo' : ''}" title="${catTitle}">${categoryIconSvg(card.catIcon)}</span>
          ${replay}
          <span class="wardrobe-conflict" hidden>互斥</span>
          <button type="button" class="wardrobe-card-btn" data-piece="${primary}" aria-pressed="false">
            <i style="background-position:${iconBgPos(primary)}"></i>
            <span class="wardrobe-name">${card.label}</span>
            <small>试穿</small>
          </button>
          <button type="button" class="wardrobe-buy" data-buy="${primary}" hidden>♦ 购买</button>
        </div>`;
      }).join('')}</div>
      <div class="tree-prompt" hidden>
        <div role="alertdialog" aria-modal="true" aria-labelledby="tree-title" aria-describedby="tree-message">
          <strong id="tree-title">要收起圣诞树吗？</strong>
          <p id="tree-message">${treeReminders.soon[0]}</p>
          <div>
            <button type="button" data-tree-action="hide">收起</button>
            <button type="button" data-tree-action="keep">先留着</button>
          </div>
        </div>
      </div>
      <div id="winter-letters" hidden></div>
      <div id="wardrobe-note" class="wardrobe-note" role="status"></div>
      <div class="wardrobe-actions">
        <button type="button" data-choice="reset">↺ 恢复默认装扮</button>
      </div>
    </section>
  </div>`;
}

export interface WardrobeBindOptions {
  onVisitTree?: () => void;
  onLetter?: (letter: WinterGiftRecord) => void;
}

export function bindWardrobe(
  root: HTMLElement,
  desktop: boolean,
  wear: (outfit: Outfit) => void,
  options: WardrobeBindOptions = {},
) {
  const collection = new Collection(desktop ? localStorage : undefined);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const count = find('.wardrobe-count');
  const note = find('.wardrobe-note');
  const archive = find('#winter-letters');
  const prompt = find('.tree-prompt');
  collection.refreshTree();
  let lastSeason = getWinterSeason();
  let lastDay = new Date().toDateString();

  function refreshSeason() {
    const now = new Date();
    const season = getWinterSeason(now);
    const day = now.toDateString();
    const changed = collection.refreshTree(now);
    if (!changed && season === lastSeason && day === lastDay) return;
    if (season !== lastSeason || day !== lastDay) {
      prompt.hidden = true;
      archive.hidden = true;
      lastSeason = season;
      lastDay = day;
    }
    render();
  }
  let open = false;
  let timer = 0;
  let activeCat: Category = 'all';
  let scarfVariant: Piece = collection.state.outfit.neck === 'scarfStripe' ? 'scarfStripe' : 'scarf';
  let hoverHint = '';

  function visibleCards(): WardrobeCardDef[] {
    return [...CARDS];
  }

  function activePieceFor(card: WardrobeCardDef): Piece {
    return card.key === 'scarf' ? scarfVariant : card.variants[0];
  }

  function progress() {
    const s = collection.state;
    const shown = visibleCards();
    const ownedCount = shown.filter(c => collection.isOwned(c.variants[0])).length;
    find('.wardrobe-balance b').textContent = desktop ? `♦ ${s.rubies} 红宝石` : '圣诞试衣间';
    find('.wardrobe-balance span').textContent = desktop ? `已收集 ${ownedCount} / ${shown.length}` : '网页试穿';
    count.hidden = !desktop;
    find('.wardrobe-help').hidden = !desktop;
    if (desktop) {
      find('progress').setAttribute('value', String(s.total % interval));
      find('.wardrobe-count span').textContent = `${s.total % interval} / ${interval} 次`;
    }
  }

  function render() {
    const preview = collection.preview;
    const outfit = collection.outfit;
    wear(outfit);
    progress();

    for (const tabBtn of root.querySelectorAll<HTMLButtonElement>('[data-cat]')) {
      const cat = tabBtn.dataset.cat as Category;
      tabBtn.setAttribute('aria-selected', String(cat === activeCat));
      tabBtn.hidden = false;
    }

    for (const card of CARDS) {
      const itemEl = find(`[data-card="${card.key}"]`);
      const hiddenByCat = activeCat !== 'all' && card.slot !== activeCat;
      itemEl.hidden = hiddenByCat;

      const pieceId = activePieceFor(card);
      const cardBtn = itemEl.querySelector<HTMLButtonElement>('.wardrobe-card-btn')!;
      cardBtn.dataset.piece = pieceId;
      cardBtn.querySelector('i')!.style.backgroundPosition = iconBgPos(pieceId);

      const owned = card.key === 'treeDesk' ? collection.isTreeUnlocked() : collection.isOwned(pieceId);
      const active = outfit[card.slot] === pieceId;
      const conflict = !active ? getConflict(outfit, pieceId) : undefined;
      cardBtn.setAttribute('aria-pressed', String(active));
      itemEl.dataset.active = String(active);
      itemEl.dataset.conflict = String(!!conflict);

      const conflictBadge = itemEl.querySelector<HTMLElement>('.wardrobe-conflict')!;
      conflictBadge.hidden = !conflict;

      const { cost } = pieces[pieceId];
      cardBtn.querySelector('small')!.textContent = active
        ? (!desktop || preview === pieceId ? '试穿中' : card.slot === 'desk' ? '摆放中' : '穿戴中')
        : !desktop ? '试穿' : owned ? '已拥有' : cost ? `♦ ${cost}` : '免费';

      // Hover-to-buy button for unowned desktop items (never for treeDesk gift item)
      const buyBtn = itemEl.querySelector<HTMLButtonElement>('.wardrobe-buy')!;
      if (desktop && !owned && card.key !== 'treeDesk') {
        const missing = cost - collection.state.rubies;
        buyBtn.dataset.buy = pieceId;
        buyBtn.hidden = false;
        buyBtn.disabled = missing > 0;
        buyBtn.textContent = missing > 0 ? `差 ${missing} ♦` : `♦ ${cost} 购买`;
      } else {
        buyBtn.hidden = true;
      }

      if (card.key === 'scarf') {
        for (const sw of itemEl.querySelectorAll<HTMLButtonElement>('.swatch')) {
          sw.setAttribute('aria-pressed', String(sw.dataset.variant === scarfVariant));
        }
      }

      if (card.key === 'treeDesk') {
        const replayBtn = itemEl.querySelector<HTMLButtonElement>('.wardrobe-replay')!;
        replayBtn.hidden = !desktop || !collection.availableLetters().length;
        replayBtn.disabled = replayBtn.hidden;
        if (desktop && !active) cardBtn.querySelector('small')!.textContent = '点击摆放';
        replayBtn.title = '查看冬日来信';
        replayBtn.setAttribute('aria-label', replayBtn.title);
      }
    }

    if (collection.failed) {
      note.textContent = '保存失败，请检查本地存储空间';
    } else {
      updateNote();
    }
  }

  function updateNote() {
    const preview = collection.preview;
    if (hoverHint) note.textContent = hoverHint;
    else if (preview) {
      const missing = pieces[preview].cost - collection.state.rubies;
      note.textContent = missing > 0 ? `还差 ${missing} 颗红宝石` : '悬停卡片即可购买';
    } else note.textContent = '';
  }

  root.addEventListener('pointerover', event => {
    const item = (event.target as Element).closest<HTMLElement>('.wardrobe-item');
    if (!item) return;
    const cardBtn = item.querySelector<HTMLButtonElement>('.wardrobe-card-btn');
    const id = cardBtn?.dataset.piece as Piece | undefined;
    if (!id) return;
    const conflict = item.dataset.active === 'true' ? undefined : getConflict(collection.outfit, id);
    const nextHint = conflict ? `点击将替换「${pieces[conflict].name}」` : '';
    if (nextHint !== hoverHint) {
      hoverHint = nextHint;
      if (open && !collection.failed) updateNote();
    }
  });

  root.addEventListener('pointerleave', () => {
    if (hoverHint) {
      hoverHint = '';
      if (open) render();
    }
  });

  root.addEventListener('click', event => {
    const btn = (event.target as Element).closest('button');
    if (!open || !btn) return;
    if (desktop) refreshSeason();
    if (!prompt.hidden) {
      if (!btn.dataset.treeAction) return;
      prompt.hidden = true;
      if (btn.dataset.treeAction === 'hide') {
        collection.select('treeDesk');
        render();
      } else if (prompt.dataset.reminder === 'gift') {
        options.onVisitTree?.();
      } else if (prompt.dataset.reminder === 'letter') {
        const pending = collection.availableLetters().find(letter => letter.claimedAt === undefined);
        if (pending) options.onLetter?.(pending);
      }
      return;
    }
    if (btn.dataset.treeAction) return;
    hoverHint = '';
    if (btn.dataset.cat) {
      activeCat = btn.dataset.cat as Category;
      render();
      return;
    }
    if (btn.dataset.replayCard) {
      const letters = collection.availableLetters();
      if (letters.length === 1) options.onLetter?.(letters[0]);
      else if (letters.length) {
        archive.replaceChildren(...letters.map(letter => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.season = String(letter.season);
          button.textContent = letter.season + ' · ' + (letter.claimedAt === undefined ? '待签收' : '重温');
          return button;
        }));
        archive.hidden = !archive.hidden;
      }
      return;
    }
    if (btn.dataset.season) {
      const letter = collection.availableLetters().find(item => item.season === Number(btn.dataset.season));
      if (letter) options.onLetter?.(letter);
      archive.hidden = true;
      return;
    }
    if (btn.dataset.piece === 'treeDesk') {
      const reminder = collection.treeReminder();
      if (reminder) {
        const [message, label] = treeReminders[reminder];
        find('#tree-message').textContent = message;
        find('[data-tree-action=keep]').textContent = label;
        find('[data-tree-action=hide]').textContent = reminder === 'gift' ? '仍然收起' : '收起';
        prompt.dataset.reminder = reminder;
        prompt.hidden = false;
        return;
      }
    }
    if (btn.dataset.variant) {
      const nextVar = btn.dataset.variant as Piece;
      scarfVariant = nextVar;
      if (collection.outfit.neck !== nextVar) collection.select(nextVar);
      render();
      return;
    }
    if (btn.dataset.buy) {
      collection.buy(btn.dataset.buy as Piece);
      render();
      return;
    }
    if (btn.dataset.piece) {
      collection.select(btn.dataset.piece as Piece);
      render();
      return;
    }
    if (btn.dataset.choice === 'reset') {
      collection.reset();
      render();
    }
  });

  wear(collection.outfit);
  return {
    refreshSeason,
    show(value: boolean) {
      if (value && desktop) refreshSeason();
      if (open === value) return;
      open = value;
      root.classList.toggle('wardrobe-open', open);
      if (!open) {
        prompt.hidden = true;
        archive.hidden = true;
        collection.preview = undefined;
        hoverHint = '';
      }
      render();
    },
    stroke() {
      const earned = collection.stroke();
      if (open && (earned || collection.failed)) render();
      else if (open && !timer) timer = window.setTimeout(() => {
        timer = 0;
        if (open) progress();
      }, 250);
      return earned;
    },
    canReceiveWinterGift(now?: Date) {
      return collection.canReceiveWinterGift(now);
    },
    prepareDeal: () => collection.prepareDeal(),
    chooseLetter(season: number, index: number) {
      const card = collection.chooseLetter(season, index);
      if (card) render();
      return card;
    },
    drawLetter(pick: () => HolidayCardId) {
      const letter = collection.drawLetter(pick);
      render();
      return letter;
    },
    claimWinterGift(season: number, card: HolidayCardId) {
      const ok = collection.claimWinterGift(season, card);
      render();
      return ok || collection.availableLetters().some(item =>
        item.season === season && item.card === card && item.claimedAt !== undefined);
    },
    currentLetter() {
      return collection.currentLetter();
    },
    getOutfit() {
      return collection.outfit;
    },
  };
}
