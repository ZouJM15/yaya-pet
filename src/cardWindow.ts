import { HOLIDAY_CARDS, type HolidayCardId } from './wardrobe';
import { showCardChoice, showHolidayCardModal } from './holidayCard';

const params = new URLSearchParams(window.location.search);
const rawCard = params.get('card') as HolidayCardId | null;
const cardId: HolidayCardId = rawCard && HOLIDAY_CARDS.includes(rawCard) ? rawCard : 'midnight';
const replayOnly = params.get('replay') === '1';

async function requestGift<T>(event: string, reply: string, data: object, read: (payload: T) => boolean | HolidayCardId) {
  const { emit, listen } = await import('@tauri-apps/api/event');
  const request = crypto.randomUUID();
  let resolve!: (result: boolean | HolidayCardId) => void;
  const result = new Promise<boolean | HolidayCardId>(done => { resolve = done; });
  const unlisten = await listen<T & { request: string }>(reply, ({ payload }) => {
    if (payload.request === request) resolve(read(payload));
  });
  const timeout = window.setTimeout(() => resolve(false), 5000);
  try {
    await emit(event, { request, ...data, season: Number(params.get('season')) });
    return await result;
  } finally {
    clearTimeout(timeout);
    unlisten();
  }
}

async function closeWindow() {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('close_holiday_card_window');
    return;
  } catch { /* Fallback below */ }
  try {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    await getCurrentWebviewWindow().destroy();
  } catch { /* Non-Tauri preview */ }
}

const native = '__TAURI_INTERNALS__' in window;
function reveal(card: HolidayCardId) {
  showHolidayCardModal(card, {
    replayOnly,
    onClaim: async () => !native || (await requestGift<{ok: boolean}>(
      'holiday-card-claim', 'holiday-card-result', { card }, payload => payload.ok)) === true,
    onClose: closeWindow,
  });
}
if (params.get('card') === 'choose') {
  showCardChoice(async index => {
    if (!native) return HOLIDAY_CARDS[index];
    const card = await requestGift<{card?: HolidayCardId}>(
      'holiday-card-select', 'holiday-card-selected', { index }, payload => payload.card ?? false);
    return typeof card === 'string' && HOLIDAY_CARDS.includes(card) ? card : undefined;
  }, reveal, closeWindow);
} else reveal(cardId);
